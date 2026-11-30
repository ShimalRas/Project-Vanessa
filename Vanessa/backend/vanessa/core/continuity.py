"""Explicit user context only. Derived excerpts never authorize tools or become facts."""

import json
from contextlib import contextmanager
from contextvars import ContextVar
from dataclasses import dataclass
from datetime import UTC, datetime

from sqlalchemy import text as sql

from vanessa.core.errors import ConversationConflict
from vanessa.memory.models import timestamp

TTL_SECONDS = 1800


def fresh(row, revision, *, contiguous=True):
    if not row or not (
        row["revision"] == revision if contiguous else 0 <= revision - row["revision"] <= 20
    ):
        return False
    try:
        return (
            0
            <= (datetime.now(UTC) - datetime.fromisoformat(row["updated_at"])).total_seconds()
            <= TTL_SECONDS
        )
    except ValueError:
        return False


class ContinuityStore:
    def __init__(self, engine):
        self.engine = engine

    def get(self, table, conversation_id):
        assert table in {"conversation_context", "hub_workflows", "conversation_summaries"}
        with self.engine.connect() as c:
            row = (
                c.execute(
                    sql(f"SELECT * FROM {table} WHERE conversation_id=:id"), {"id": conversation_id}
                )
                .mappings()
                .first()
            )
        return {**dict(row), "data": json.loads(row["data"])} if row else None

    @staticmethod
    def put(connection, table, conversation_id, revision, data, *, identifier=None, status=None):
        assert table in {"conversation_context", "hub_workflows", "conversation_summaries"}
        columns = ",id,status" if table == "hub_workflows" else ""
        values = ",:identifier,:status" if columns else ""
        update = ",id=excluded.id,status=excluded.status" if columns else ""
        connection.execute(
            sql(
                f"INSERT INTO {table}(conversation_id,revision,data,updated_at{columns}) "
                f"VALUES(:cid,:revision,:data,:now{values}) "
                "ON CONFLICT(conversation_id) DO UPDATE SET "
                f"revision=excluded.revision,data=excluded.data,updated_at=excluded.updated_at{update}"
            ),
            {
                "cid": conversation_id,
                "revision": revision,
                "data": json.dumps(data),
                "now": timestamp(),
                "identifier": identifier,
                "status": status,
            },
        )

    def stage(self, cid, revision, identifier, data):
        with self.engine.begin() as c:
            if (
                c.scalar(sql("SELECT revision FROM conversations WHERE id=:id"), {"id": cid})
                != revision
            ):
                raise ConversationConflict("Conversation changed; no workflow was started.")
            old = c.execute(
                sql("SELECT status FROM hub_workflows WHERE conversation_id=:id"), {"id": cid}
            ).scalar()
            if old in {"executing", "unknown"}:
                raise ConversationConflict(
                    "Inspect the previous task outcome before starting another workflow."
                )
            self.put(
                c, "hub_workflows", cid, revision, data, identifier=identifier, status="collecting"
            )

    def claim(self, grant):
        with self.engine.begin() as c:
            current = c.scalar(
                sql("SELECT revision FROM conversations WHERE id=:id"),
                {"id": grant.conversation_id},
            )
            if current != grant.revision:
                raise ConversationConflict(
                    "Conversation changed before task execution; nothing was created."
                )
            result = c.execute(
                sql(
                    "UPDATE hub_workflows SET status='executing',updated_at=:now "
                    "WHERE conversation_id=:cid AND id=:id AND revision=:revision AND "
                    "status='collecting'"
                ),
                {
                    "cid": grant.conversation_id,
                    "id": grant.id,
                    "revision": grant.revision,
                    "now": timestamp(),
                },
            )
            if result.rowcount != 1:
                raise ConversationConflict(
                    "This workflow was already handled; inspect its task receipt."
                )

    def finish(self, grant, status, result):
        with self.engine.begin() as c:
            c.execute(
                sql(
                    "UPDATE hub_workflows SET status=:status,data=:data,updated_at=:now "
                    "WHERE conversation_id=:cid AND id=:id"
                ),
                {
                    "status": status,
                    "data": json.dumps({**grant.data, "result": result}),
                    "now": timestamp(),
                    "cid": grant.conversation_id,
                    "id": grant.id,
                },
            )

    def cancel(self, cid):
        with self.engine.begin() as c:
            c.execute(
                sql(
                    "UPDATE hub_workflows SET status='cancelled',updated_at=:now "
                    "WHERE conversation_id=:id AND status='collecting'"
                ),
                {"id": cid, "now": timestamp()},
            )

    def summary(self, cid, revision, retained_turns):
        # A bounded, extractive digest of older USER messages only. No inference call.
        from vanessa.memory.extraction import SENSITIVE

        with self.engine.begin() as c:
            if (
                c.scalar(sql("SELECT revision FROM conversations WHERE id=:id"), {"id": cid})
                != revision
            ):
                raise ConversationConflict("Conversation changed while selecting summary sources.")
            rows = (
                c.execute(
                    sql(
                        "SELECT id,content FROM messages WHERE conversation_id=:cid "
                        "AND role='user' ORDER BY id DESC LIMIT 12 OFFSET :offset"
                    ),
                    {"cid": cid, "offset": retained_turns},
                )
                .mappings()
                .all()
            )
            excerpts = [
                {
                    "message_id": r["id"],
                    "excerpt": r["content"][:180],
                    "truncated": len(r["content"]) > 180,
                }
                for r in reversed(rows)
                if not SENSITIVE.search(r["content"])
            ]
            data = {
                "method": "bounded_user_excerpts",
                "verified_facts": False,
                "retained_turns": retained_turns,
                "sources": excerpts,
            }
            self.put(c, "conversation_summaries", cid, revision, data)
        return data


@dataclass(frozen=True)
class WorkflowGrant:
    id: str
    conversation_id: str
    revision: int
    data: dict
    arguments: dict


_grant = ContextVar("vanessa_workflow_grant", default=None)


def workflow_grant():
    return _grant.get()


@contextmanager
def grant_scope(grant):
    token = _grant.set(grant)
    try:
        yield
    finally:
        _grant.reset(token)

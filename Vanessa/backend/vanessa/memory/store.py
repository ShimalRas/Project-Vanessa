from __future__ import annotations

from dataclasses import asdict, dataclass
from datetime import UTC, datetime
from pathlib import Path
from uuid import UUID, uuid4

from sqlalchemy import Engine, func, or_, select, text, update
from sqlalchemy.dialects.sqlite import insert
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from vanessa.core.errors import NotFoundError
from vanessa.memory.keywords import query_terms
from vanessa.memory.models import Conversation, Memory, Message, timestamp
from vanessa.memory.records import CATEGORIES, MemoryDraft, normalize


@dataclass(frozen=True)
class MemoryInfo:
    id: str
    category: str
    kind: str
    content: str
    verification: str
    importance: int
    source: str
    source_session_id: str | None
    source_message_id: int | None
    project_id: str | None
    created_at: str
    updated_at: str
    is_deleted: bool
    deleted_at: str | None


def info(row: Memory) -> MemoryInfo:
    return MemoryInfo(**{field: getattr(row, field) for field in MemoryInfo.__dataclass_fields__})


def validate_id(value: str) -> str:
    try:
        return str(UUID(value))
    except (ValueError, AttributeError) as exc:
        raise ValueError("Memory ID must be a UUID from the memory list.") from exc


class MemoryStore:
    """SQLite-only structured memories. No prompts, inference, or log content here."""

    def __init__(self, engine: Engine):
        self.engine = engine

    def _validate_source(self, session: Session, draft: MemoryDraft) -> MemoryDraft:
        if draft.source_session_id and session.get(Conversation, draft.source_session_id) is None:
            raise NotFoundError("Source conversation not found.")
        if draft.source_message_id:
            message = session.get(Message, draft.source_message_id)
            if message is None or message.role != "user":
                raise ValueError("A memory source must reference an existing user message.")
            if draft.source_session_id and message.conversation_id != draft.source_session_id:
                raise ValueError("Source message does not belong to the source conversation.")
            draft = draft.model_copy(update={"source_session_id": message.conversation_id})
        return draft

    def upsert_in_session(self, session: Session, draft: MemoryDraft) -> MemoryInfo:
        """Also used inside the atomic conversation-turn transaction."""
        draft = self._validate_source(session, draft)
        now = timestamp()
        values = {
            **draft.model_dump(),
            "id": str(uuid4()),
            "created_at": now,
            "updated_at": now,
            "fingerprint": draft.fingerprint,
            "is_deleted": False,
            "deleted_at": None,
            "search_text": normalize(f"{draft.content} {draft.category} {draft.project_id or ''}"),
        }
        changes = {"updated_at": now}
        if draft.verification == "user_confirmed":
            changes["importance"] = func.max(Memory.importance, draft.importance)
            changes.update(
                {
                    key: values[key]
                    for key in (
                        "content",
                        "search_text",
                        "verification",
                        "source",
                        "source_session_id",
                        "source_message_id",
                    )
                }
            )
        statement = (
            insert(Memory)
            .values(**values)
            .on_conflict_do_update(
                index_elements=["fingerprint"], index_where=text("is_deleted = 0"), set_=changes
            )
            .returning(Memory)
        )
        row = session.scalars(statement, execution_options={"populate_existing": True}).one()
        return info(row)

    def add(self, draft: MemoryDraft) -> MemoryInfo:
        with Session(self.engine) as session, session.begin():
            return self.upsert_in_session(session, draft)

    def get(self, memory_id: str, *, include_deleted: bool = False) -> MemoryInfo:
        with Session(self.engine) as session:
            row = session.get(Memory, validate_id(memory_id))
            if row is None or (row.is_deleted and not include_deleted):
                raise NotFoundError("Memory not found, or it has been deleted.")
            return info(row)

    def list(
        self,
        *,
        category: str | None = None,
        candidates: bool = False,
        limit: int = 100,
        offset: int = 0,
    ) -> list[MemoryInfo]:
        if category is not None and category not in CATEGORIES:
            raise ValueError("Unknown memory category.")
        if not 1 <= limit <= 500 or offset < 0:
            raise ValueError("Memory list limit must be 1 to 500 and offset nonnegative.")
        statement = select(Memory).where(Memory.is_deleted.is_(False))
        if category:
            statement = statement.where(Memory.category == category)
        if candidates:
            statement = statement.where(Memory.verification == "unverified")
        with Session(self.engine) as session:
            return [
                info(row)
                for row in session.scalars(
                    statement.order_by(Memory.updated_at.desc(), Memory.id)
                    .limit(limit)
                    .offset(offset)
                )
            ]

    def edit(self, memory_id: str, content: str, **changes) -> MemoryInfo:
        memory_id = validate_id(memory_id)
        allowed = {"category", "kind", "importance", "project_id"}
        if set(changes) - allowed:
            raise ValueError("Only category, kind, importance, and project ID may also be edited.")
        try:
            with Session(self.engine) as session, session.begin():
                row = session.get(Memory, memory_id)
                if row is None or row.is_deleted:
                    raise NotFoundError("Memory not found, or it has been deleted.")
                draft = MemoryDraft(
                    **{
                        "content": content,
                        "category": row.category,
                        "kind": row.kind,
                        "importance": row.importance,
                        "project_id": row.project_id,
                        "source_session_id": row.source_session_id,
                        "source_message_id": row.source_message_id,
                        **changes,
                    },
                    source="manual",
                )
                for key, value in draft.model_dump().items():
                    setattr(row, key, value)
                row.search_text = normalize(
                    f"{draft.content} {draft.category} {draft.project_id or ''}"
                )
                row.fingerprint = draft.fingerprint
                row.updated_at = timestamp()
                session.flush()
                return info(row)
        except IntegrityError as exc:
            raise ValueError(
                "This edit duplicates another active memory; inspect that record."
            ) from exc

    def confirm(self, memory_id: str) -> MemoryInfo:
        memory_id = validate_id(memory_id)
        with Session(self.engine) as session, session.begin():
            row = session.get(Memory, memory_id)
            if row is None or row.is_deleted:
                raise NotFoundError("Memory not found, or it has been deleted.")
            row.verification, row.updated_at = "user_confirmed", timestamp()
            session.flush()
            return info(row)

    def delete(self, memory_id: str) -> None:
        with Session(self.engine) as session, session.begin():
            now = timestamp()
            result = session.execute(
                update(Memory)
                .where(Memory.id == validate_id(memory_id), Memory.is_deleted.is_(False))
                .values(
                    is_deleted=True,
                    deleted_at=now,
                    updated_at=now,
                    content="",
                    search_text="",
                    fingerprint=uuid4().hex,
                    source="deleted",
                    source_session_id=None,
                    source_message_id=None,
                    project_id=None,
                    importance=0,
                    verification="unverified",
                )
            )
            if result.rowcount != 1:
                raise NotFoundError("Memory not found, or it has been deleted.")

    def search(
        self,
        query: str,
        *,
        limit: int = 20,
        confirmed_only: bool = False,
        include_fiction: bool = True,
        category: str | None = None,
    ) -> list[MemoryInfo]:
        if not 1 <= limit <= 100:
            raise ValueError("Memory search limit must be 1 to 100.")
        if category is not None and category not in CATEGORIES:
            raise ValueError("Unknown memory category.")
        original, expanded = query_terms(query)
        terms = original | expanded
        if not terms:
            return []
        # Bound query complexity; values are escaped and parameterized, not FTS syntax/SQL.
        if len(terms) > 40:
            raise ValueError("Use at most 40 distinct search terms.")
        conditions = []
        for term in sorted(terms):
            escaped = term.replace("\\", "\\\\").replace("%", "\\%").replace("_", "\\_")
            conditions.append(Memory.search_text.like(f"%{escaped}%", escape="\\"))
        statement = select(Memory).where(Memory.is_deleted.is_(False), or_(*conditions))
        if category:
            statement = statement.where(Memory.category == category)
        if confirmed_only:
            statement = statement.where(Memory.verification == "user_confirmed")
        if not include_fiction:
            statement = statement.where(Memory.kind == "factual")
        with Session(self.engine) as session:
            candidates = list(
                session.scalars(
                    statement.order_by(
                        Memory.importance.desc(), Memory.updated_at.desc(), Memory.id
                    ).limit(500)
                )
            )
            now = datetime.now(UTC)

            def score(row: Memory) -> float:
                lexical = sum(3 for term in original if term in row.search_text)
                lexical += sum(1 for term in expanded if term in row.search_text)
                age = max(0, (now - datetime.fromisoformat(row.updated_at)).total_seconds() / 86400)
                return lexical + row.importance / 200 + 0.25 / (1 + age / 30)

            ranked = sorted(candidates, key=lambda row: (-score(row), row.id))
            return [info(row) for row in ranked[:limit]]

    def stats(self) -> dict:
        with Session(self.engine) as session:
            rows = session.execute(
                select(Memory.is_deleted, Memory.verification, func.count()).group_by(
                    Memory.is_deleted, Memory.verification
                )
            ).all()
            active = sum(count for deleted, _, count in rows if not deleted)
            confirmed = sum(
                count
                for deleted, verification, count in rows
                if not deleted and verification == "user_confirmed"
            )
            categories = dict(
                session.execute(
                    select(Memory.category, func.count())
                    .where(Memory.is_deleted.is_(False))
                    .group_by(Memory.category)
                ).all()
            )
            return {
                "active": active,
                "confirmed": confirmed,
                "candidates": active - confirmed,
                "deleted": sum(count for deleted, _, count in rows if deleted),
                "by_category": categories,
            }

    def export_to(self, path: Path) -> None:
        import json

        with Session(self.engine) as session:
            rows = session.scalars(
                select(Memory)
                .where(Memory.is_deleted.is_(False))
                .order_by(Memory.created_at, Memory.id)
            )
            payload = {
                "format_version": 1,
                "exported_at": timestamp(),
                "memories": [asdict(info(row)) for row in rows],
            }
        with path.open("x", encoding="utf-8") as handle:
            json.dump(payload, handle, ensure_ascii=False, indent=2)

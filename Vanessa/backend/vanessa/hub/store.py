import json
from uuid import uuid4

from sqlalchemy import text

from vanessa.core.errors import NotFoundError
from vanessa.memory.models import timestamp

TABLES = {"projects": "hub_projects", "tasks": "hub_tasks"}
ACTIVITY = {
    "conversation_created",
    "conversation_renamed",
    "project_edit_applying",
    "project_edit_applied",
    "project_edit_undoing",
    "project_edit_undone",
    "project_edit_discarded",
    "project_created",
    "project_updated",
    "project_deleted",
    "task_created",
    "task_updated",
    "task_completed",
    "task_deleted",
    "knowledge_registered",
    "knowledge_indexed",
    "knowledge_removed",
    "memory_updated",
    "memory_deleted",
    "model_selected",
    "request_started",
    "request_completed",
    "request_failed",
    "request_cancelled",
    "memory_retrieved",
    "tool_started",
    "tool_completed",
    "tool_failed",
    "approval_required",
    "approval_resolved",
}


class HubStore:
    def __init__(self, engine):
        self.engine = engine

    @staticmethod
    def unpack(row, kind):
        value = json.loads(row["data"])
        value.update(id=row["id"], created_at=row["created_at"], updated_at=row["updated_at"])
        if kind == "tasks":
            value["project_id"] = row["project_id"]
        return value

    def list(
        self,
        kind,
        limit=200,
        offset=0,
        *,
        query="",
        status=None,
        priority=None,
        sort="updated",
    ):
        search_fields = {
            "projects": ("name", "description", "notes"),
            "tasks": ("title", "description"),
        }[kind]
        date_field = "deadline" if kind == "projects" else "due_date"
        name_field = "name" if kind == "projects" else "title"
        filters = []
        params = {"limit": limit, "offset": offset}
        query = query.strip()[:200]
        if query:
            escaped = query.replace("\\", "\\\\").replace("%", "\\%").replace("_", "\\_")
            filters.append(
                "("
                + " OR ".join(
                    f"COALESCE(json_extract(data, '$.{field}'), '') "
                    "LIKE :query ESCAPE '\\' COLLATE NOCASE"
                    for field in search_fields
                )
                + ")"
            )
            params["query"] = f"%{escaped}%"
        if status:
            filters.append("json_extract(data, '$.status') = :status")
            params["status"] = status
        if priority:
            filters.append("json_extract(data, '$.priority') = :priority")
            params["priority"] = priority

        order_by = {
            "updated": "updated_at DESC, id",
            "name": f"json_extract(data, '$.{name_field}') COLLATE NOCASE, updated_at DESC, id",
            "deadline": (
                f"CASE WHEN COALESCE(json_extract(data, '$.{date_field}'), '') = '' "
                f"THEN 1 ELSE 0 END, json_extract(data, '$.{date_field}'), updated_at DESC, id"
            ),
        }[sort]
        where = " WHERE " + " AND ".join(filters) if filters else ""
        with self.engine.connect() as c:
            rows = c.execute(
                text(
                    f"SELECT * FROM {TABLES[kind]}{where} ORDER BY {order_by} "
                    "LIMIT :limit OFFSET :offset"
                ),
                params,
            ).mappings()
            return [self.unpack(r, kind) for r in rows]

    def get(self, kind, id):
        with self.engine.connect() as c:
            row = (
                c.execute(text(f"SELECT * FROM {TABLES[kind]} WHERE id=:id"), {"id": id})
                .mappings()
                .first()
            )
        if not row:
            raise NotFoundError("Hub record not found.")
        return self.unpack(row, kind)

    def save(self, kind, payload, id=None, *, operation_id=None):
        creating = id is None
        id = id or str(uuid4())
        now = timestamp()
        with self.engine.begin() as c:
            if operation_id:
                if kind != "tasks" or not creating:
                    raise ValueError("Operation receipts are only supported for new tasks.")
                previous = c.scalar(
                    text("SELECT task_id FROM hub_task_operations WHERE operation_id=:id"),
                    {"id": operation_id},
                )
                if previous:
                    row = (
                        c.execute(text("SELECT * FROM hub_tasks WHERE id=:id"), {"id": previous})
                        .mappings()
                        .one()
                    )
                    return self.unpack(row, "tasks")
            if not creating and not c.scalar(
                text(f"SELECT id FROM {TABLES[kind]} WHERE id=:id"), {"id": id}
            ):
                raise NotFoundError("Hub record not found.")
            if (
                kind == "tasks"
                and payload.get("project_id")
                and not c.scalar(
                    text("SELECT id FROM hub_projects WHERE id=:id"), {"id": payload["project_id"]}
                )
            ):
                raise ValueError("Associated project does not exist.")
            params = {
                "id": id,
                "data": json.dumps(payload, ensure_ascii=False),
                "now": now,
                "project": payload.get("project_id"),
            }
            if creating:
                columns = ",project_id" if kind == "tasks" else ""
                values = ",:project" if kind == "tasks" else ""
                c.execute(
                    text(
                        f"INSERT INTO {TABLES[kind]}(id,data,created_at,updated_at{columns}) "
                        f"VALUES(:id,:data,:now,:now{values})"
                    ),
                    params,
                )
            else:
                association = ",project_id=:project" if kind == "tasks" else ""
                c.execute(
                    text(
                        f"UPDATE {TABLES[kind]} SET data=:data,updated_at=:now{association} "
                        "WHERE id=:id"
                    ),
                    params,
                )
            if operation_id:
                c.execute(
                    text(
                        "INSERT INTO hub_task_operations(operation_id,task_id,created_at) "
                        "VALUES(:operation,:task,:now)"
                    ),
                    {"operation": operation_id, "task": id, "now": now},
                )
            event = ("project_" if kind == "projects" else "task_") + (
                "created" if creating else "updated"
            )
            if kind == "tasks" and payload.get("status") == "done":
                event = "task_completed"
            self.event(event, id, connection=c)
        return self.get(kind, id)

    def delete(self, kind, id):
        with self.engine.begin() as c:
            if (
                c.execute(text(f"DELETE FROM {TABLES[kind]} WHERE id=:id"), {"id": id}).rowcount
                != 1
            ):
                raise NotFoundError("Hub record not found.")
            self.event(
                "project_deleted" if kind == "projects" else "task_deleted", id, connection=c
            )

    def event(self, kind, target_id=None, *, connection=None):
        if kind not in ACTIVITY:
            return

        def write(c):
            c.execute(
                text(
                    "INSERT INTO hub_activity(id,kind,target_id,created_at) "
                    "VALUES(:id,:kind,:target,:now)"
                ),
                {
                    "id": str(uuid4()),
                    "kind": kind,
                    "target": str(target_id)[:80] if target_id else None,
                    "now": timestamp(),
                },
            )
            c.execute(
                text(
                    "DELETE FROM hub_activity WHERE rowid NOT IN (SELECT rowid FROM "
                    "hub_activity ORDER BY created_at DESC LIMIT 2000)"
                )
            )

        if connection is not None:
            write(connection)
        else:
            with self.engine.begin() as c:
                write(c)

    def activity(self, limit=50):
        with self.engine.connect() as c:
            return [
                dict(r)
                for r in c.execute(
                    text("SELECT * FROM hub_activity ORDER BY created_at DESC,id LIMIT :limit"),
                    {"limit": limit},
                ).mappings()
            ]

    def record_inference(self, data):
        with self.engine.begin() as c:
            c.execute(
                text(
                    "INSERT INTO "
                    "hub_inference(id,model,input_tokens,output_tokens,duration_ms,generation_ms,created_at)"
                    " VALUES(:id,:model,:input,:output,:duration,:generation,:now)"
                ),
                {
                    "id": str(uuid4()),
                    "model": str(data.get("model", ""))[:200],
                    "input": max(0, int(data.get("input_tokens", 0))),
                    "output": max(0, int(data.get("output_tokens", 0))),
                    "duration": max(0, int(data.get("duration_ms", 0))),
                    "generation": data.get("generation_ms"),
                    "now": timestamp(),
                },
            )
            fields = [
                "ttft_ms",
                "wall_ms",
                "load_ms",
                "prompt_eval_ms",
                "context_length",
                "keep_alive_seconds",
                "profile",
                "context_budget",
            ]
            values = {
                key: json.dumps(data[key])
                if key == "context_budget" and data.get(key)
                else data.get(key)
                for key in fields
            }
            c.execute(
                text(
                    "UPDATE hub_inference SET "
                    + ",".join(key + "=:" + key for key in fields)
                    + " WHERE rowid=last_insert_rowid()"
                ),
                values,
            )
            c.execute(
                text(
                    "DELETE FROM hub_inference WHERE rowid NOT IN (SELECT rowid FROM "
                    "hub_inference ORDER BY created_at DESC LIMIT 100)"
                )
            )

    def inference(self):
        with self.engine.connect() as c:
            return [
                dict(r)
                for r in c.execute(
                    text("SELECT * FROM hub_inference ORDER BY created_at DESC LIMIT 20")
                ).mappings()
            ]

    def counts(self):
        with self.engine.connect() as c:
            result = {
                name: c.scalar(text("SELECT count(*) FROM " + table))
                for name, table in {
                    "projects": "hub_projects",
                    "tasks": "hub_tasks",
                    "documents": "hub_documents",
                    "conversations": "conversations",
                }.items()
            }
            result["outstanding_tasks"] = c.scalar(
                text("SELECT count(*) FROM hub_tasks WHERE json_extract(data,'$.status')!='done'")
            )
        return result

    def citations(self, conversation_id):
        with self.engine.connect() as c:
            return [
                {"message_id": r["message_id"], "sources": json.loads(r["sources"])}
                for r in c.execute(
                    text(
                        "SELECT * FROM hub_citations WHERE conversation_id=:id ORDER BY rowid "
                        "DESC LIMIT 100"
                    ),
                    {"id": conversation_id},
                ).mappings()
            ]

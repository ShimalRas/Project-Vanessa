import hashlib
import json
from uuid import uuid4

from sqlalchemy import Engine, select
from sqlalchemy.orm import Session

from vanessa.memory.models import ToolExecution, timestamp
from vanessa.tools.types import ToolResult


def redact_arguments(arguments: dict) -> dict:
    result = {}
    for key, value in arguments.items():
        if key in {"workspace", "application"} and isinstance(value, str):
            result[key] = value
        elif isinstance(value, (bool, int, float)) or value is None:
            result[key] = value
        else:
            result[key] = "[redacted]"
            if key == "path" and isinstance(value, str):
                result["path_sha256"] = hashlib.sha256(value.encode("utf-8")).hexdigest()
    return result


class AuditStore:
    def __init__(self, engine: Engine):
        self.engine = engine

    def start(
        self,
        tool: str,
        arguments: dict,
        tier: str,
        decision: str,
        request_id: str,
        conversation_id: str | None,
    ) -> str:
        audit_id = str(uuid4())
        with Session(self.engine) as session, session.begin():
            session.add(
                ToolExecution(
                    id=audit_id,
                    request_id=request_id,
                    conversation_id=conversation_id,
                    created_at=timestamp(),
                    finished_at=None,
                    tool=tool,
                    arguments_json=json.dumps(redact_arguments(arguments)),
                    permission_tier=tier,
                    permission_decision=decision,
                    status="running",
                    result_summary="{}",
                    duration_ms=0,
                )
            )
        return audit_id

    def finish(self, audit_id: str, result: ToolResult) -> None:
        # Never persist file text, file names, commit subjects/authors, model prose,
        # exception reprs, or arbitrary handler result data.
        summary = {"status": result.status}
        for key in ("count", "truncated", "characters", "launch_accepted"):
            if isinstance(result.data.get(key), (int, bool)):
                summary[key] = result.data[key]
        with Session(self.engine) as session, session.begin():
            row = session.get(ToolExecution, audit_id)
            row.finished_at, row.status = timestamp(), result.status
            row.duration_ms = result.duration_ms
            row.result_summary = json.dumps(summary)
            row.error_code = result.error_code
            # Messages are fixed executor/handler strings, not raw exceptions.
            row.error_message = (
                "Tool did not complete normally; inspect error_code." if result.error_code else None
            )

    def history(self, limit: int = 20, conversation_id: str | None = None) -> list[dict]:
        if not 1 <= limit <= 100:
            raise ValueError("Tool history limit must be 1 to 100.")
        statement = select(ToolExecution)
        if conversation_id:
            statement = statement.where(ToolExecution.conversation_id == conversation_id)
        with Session(self.engine) as session:
            rows = session.scalars(statement.order_by(ToolExecution.created_at.desc()).limit(limit))
            return [
                {
                    "id": row.id,
                    "request_id": row.request_id,
                    "conversation_id": row.conversation_id,
                    "timestamp": row.created_at,
                    "tool": row.tool,
                    "arguments": json.loads(row.arguments_json),
                    "permission": row.permission_tier,
                    "decision": row.permission_decision,
                    "status": row.status,
                    "duration_ms": row.duration_ms,
                    "summary": json.loads(row.result_summary),
                    "error_code": row.error_code,
                    "error": row.error_message,
                }
                for row in rows
            ]

import asyncio
import json
from typing import Annotated
from uuid import UUID

from fastapi import APIRouter, HTTPException, Query, Request
from fastapi.responses import StreamingResponse
from sqlalchemy import text

from vanessa.api.runs import TERMINAL, RunManager
from vanessa.api.schemas import (
    ApprovalDecision,
    AuditState,
    ConversationPreferences,
    MemoryCreate,
    MemoryEdit,
    PersonalityPreferences,
    Preferences,
    ReadyState,
    RunRequest,
    RunState,
    ToolCatalog,
    WorkspaceInfo,
    WorkspaceInspection,
    uuid_string,
)
from vanessa.core.preferences import PERSONALITY_KEYS, write_preferences
from vanessa.memory.records import Category, MemoryDraft
from vanessa.memory.store import MemoryInfo
from vanessa.tools.types import ToolResult


def desktop_routes(app) -> APIRouter:
    router = APIRouter()

    def runtime():
        return app.state.runtime

    def manager() -> RunManager:
        return app.state.runs

    @router.get("/conversations/{conversation_id}/context")
    def conversation_context(conversation_id: UUID):
        from vanessa.core.continuity import ContinuityStore, fresh

        cid = str(conversation_id)
        conversation = runtime().store.get(cid)
        store = ContinuityStore(runtime().engine)
        working = store.get("conversation_context", cid)
        workflow = store.get("hub_workflows", cid)
        summary = store.get("conversation_summaries", cid)
        if (
            workflow
            and workflow["status"] == "collecting"
            and not fresh(workflow, conversation.revision)
        ):
            workflow = {**workflow, "status": "expired"}
        return {
            "working": working["data"]
            if working and fresh(working, conversation.revision, contiguous=False)
            else None,
            "workflow": workflow,
            "summary": summary["data"] if summary else None,
        }

    @router.delete("/conversations/{conversation_id}/workflow")
    def cancel_workflow(conversation_id: UUID):
        from vanessa.core.continuity import ContinuityStore

        with manager().lock:
            manager().require_idle()
            runtime().store.get(str(conversation_id))
            ContinuityStore(runtime().engine).cancel(str(conversation_id))
        return {"cancelled": True, "task_created": False}

    @router.get("/ready", response_model=ReadyState)
    def ready():
        with runtime().engine.connect() as connection:
            connection.execute(text("SELECT 1"))
        runtime().router.check()
        return {"ready": True, **runtime().settings.provider_status()}

    @router.post("/conversations/{conversation_id}/runs", status_code=202, response_model=RunState)
    def start(conversation_id: UUID, body: RunRequest):
        return (
            manager()
            .submit(str(conversation_id), body.content, uuid_string(body.request_id))
            .snapshot()
        )

    @router.get("/runs", response_model=list[RunState])
    def runs():
        with manager().lock:
            return [run.snapshot() for run in manager().runs.values() if run.status not in TERMINAL]

    @router.get("/runs/{run_id}", response_model=RunState)
    def state(run_id: UUID):
        return manager().get(str(run_id)).snapshot()

    @router.delete("/runs/{run_id}", response_model=RunState)
    def cancel(run_id: UUID):
        return manager().cancel(str(run_id))

    @router.post("/runs/{run_id}/approvals/{approval_id}", response_model=RunState)
    def decide(run_id: UUID, approval_id: UUID, body: ApprovalDecision):
        return manager().decide(str(run_id), str(approval_id), body.approve)

    @router.get("/runs/{run_id}/events")
    async def events(run_id: UUID, request: Request, after: Annotated[int, Query(ge=0)] = 0):
        run = manager().get(str(run_id))
        if after > run.sequence:
            raise HTTPException(409, "Event cursor exceeds this run; reload run status.")

        async def stream():
            cursor = after
            heartbeat = 0
            while True:
                if await request.is_disconnected():
                    break  # Disconnect is not cancellation: clients can replay events.
                for event in run.batch(cursor):
                    cursor = event["id"]
                    payload = json.dumps(event["data"], ensure_ascii=False)
                    yield f"id: {cursor}\nevent: {event['event']}\ndata: {payload}\n\n"
                if run.status in TERMINAL and cursor >= run.sequence:
                    break
                heartbeat += 1
                if heartbeat % 100 == 0:
                    yield ": heartbeat\n\n"
                await asyncio.sleep(0.1)

        return StreamingResponse(
            stream(),
            media_type="text/event-stream",
            headers={
                "Cache-Control": "no-store",
                "X-Accel-Buffering": "no",
            },
        )

    @router.get("/memories", response_model=list[MemoryInfo])
    def memories(
        q: Annotated[str, Query(max_length=500)] = "",
        category: Category | None = None,
        limit: Annotated[int, Query(ge=1, le=100)] = 50,
        offset: Annotated[int, Query(ge=0)] = 0,
    ):
        if q.strip():
            matches = runtime().memories.search(q, limit=100, category=category)
            return matches[offset : offset + limit]
        return runtime().memories.list(category=category, limit=limit, offset=offset)

    @router.post("/memories", status_code=201, response_model=MemoryInfo)
    def add_memory(body: MemoryCreate):
        return runtime().memories.add(MemoryDraft(**body.model_dump(), source="manual"))

    @router.put("/memories/{memory_id}", response_model=MemoryInfo)
    def edit_memory(memory_id: UUID, body: MemoryEdit):
        result = runtime().memories.edit(str(memory_id), **body.model_dump())
        from vanessa.hub.store import HubStore

        HubStore(runtime().engine).event("memory_updated", str(memory_id))
        return result

    @router.delete("/memories/{memory_id}", status_code=204)
    def delete_memory(memory_id: UUID):
        runtime().memories.delete(str(memory_id))
        from vanessa.hub.store import HubStore

        HubStore(runtime().engine).event("memory_deleted", str(memory_id))

    @router.get("/workspaces", response_model=list[WorkspaceInfo])
    def workspaces():
        tools = runtime().tools
        return (
            [
                {"id": key, "path": path}
                for key, path in tools.executor.environment.workspaces.items()
            ]
            if tools
            else []
        )

    @router.get("/tools", response_model=ToolCatalog)
    def tools():
        tools = runtime().tools
        return {
            "enabled": bool(tools and runtime().settings.tools_enabled),
            "tools": [
                {
                    "name": definition.name,
                    "description": definition.description,
                    "permission": definition.permission,
                    "timeout_seconds": definition.timeout_seconds,
                    "input_schema": definition.input_model.model_json_schema(),
                }
                for definition in tools.registry.definitions()
            ]
            if tools
            else [],
            "applications": list(tools.executor.environment.applications) if tools else [],
            "capabilities": tools.capabilities() if tools else {},
            "desktop_confirmation": True,
        }

    @router.post("/workspaces/{workspace_id}/inspect", response_model=ToolResult)
    def inspect(workspace_id: str, body: WorkspaceInspection):
        with manager().lock:
            manager().require_idle()
            tools = runtime().tools
            if not tools:
                raise HTTPException(503, "Tool service unavailable.")
            # Only named READ handlers; no client-defined paths, executables or commands.
            return tools.executor.execute(
                body.tool, {"workspace": workspace_id}, allowed_names={body.tool}
            )

    @router.get("/audit", response_model=list[AuditState])
    def audit(limit: Annotated[int, Query(ge=1, le=100)] = 30, conversation_id: UUID | None = None):
        return (
            runtime().tools.executor.audit.history(
                limit, str(conversation_id) if conversation_id else None
            )
            if runtime().tools
            else []
        )

    def preferences():
        current = runtime()
        return {
            "personality": {
                key: getattr(current.orchestrator.persona, key) for key in PERSONALITY_KEYS
            },
            "conversation": {
                "history_turns": current.settings.history_turns,
                "temperature": current.settings.temperature,
                "tools_enabled": current.settings.tools_enabled,
            },
            "privacy": {
                **current.settings.provider_status(),
                "telemetry": False,
                "sync_notice": "SQLite is local; Windows/OneDrive sync is separate from Vanessa.",
                "workspace_editing": "Edit config/settings.yaml roots; restart the backend.",
                "credentials": "Token stays in window memory; reconnect after window restart.",
            },
        }

    @router.get("/preferences", response_model=Preferences)
    def get_preferences():
        return preferences()

    @router.put("/preferences/personality", response_model=Preferences)
    def update_personality(body: PersonalityPreferences):
        with manager().lock:
            manager().require_idle()
            current = runtime()
            values = body.model_dump()
            persona = current.orchestrator.persona.model_validate(
                {**current.orchestrator.persona.model_dump(), **values}
            )
            write_preferences(
                current.settings.home
                / current.settings.persona_path.parent
                / "persona-preferences.yaml",
                values,
            )
            current.orchestrator.persona = persona
            return preferences()

    @router.put("/preferences/conversation", response_model=Preferences)
    def update_conversation(body: ConversationPreferences):
        with manager().lock:
            manager().require_idle()
            current = runtime()
            values = body.model_dump()
            write_preferences(current.settings.home / "config/desktop-settings.yaml", values)
            for key, value in values.items():
                setattr(current.settings, key, value)
            if current.tools:
                current.tools.executor.enabled = body.tools_enabled
            return preferences()

    return router

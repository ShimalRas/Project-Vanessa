import time
from typing import Annotated, Literal
from uuid import UUID, uuid4

from fastapi import APIRouter, HTTPException, Query

from vanessa.core.errors import ProviderError
from vanessa.core.preferences import write_preferences
from vanessa.hub.coworker import ProjectCoworker, review
from vanessa.hub.knowledge import KnowledgeVault
from vanessa.hub.progress import public_evidence
from vanessa.hub.schemas import (
    EditDecision,
    EditSelection,
    FileInput,
    ModelInput,
    ProjectInput,
    RootInput,
    TaskInput,
)
from vanessa.hub.store import HubStore
from vanessa.hub.telemetry import Telemetry
from vanessa.memory.database import backup_database
from vanessa.tools.types import ToolEnvironment, ToolFault
from vanessa.tools.workspaces import workspace_path


def hub_routes(app):
    router = APIRouter(prefix="/hub")

    def runtime():
        return app.state.runtime

    def store():
        return HubStore(runtime().engine)

    def vault():
        return KnowledgeVault(
            runtime().engine,
            runtime().tools.executor.environment if runtime().tools else ToolEnvironment(),
        )

    def permitted(call):
        try:
            return call()
        except ToolFault as exc:
            raise HTTPException(403, exc.message) from exc

    def require_tools():
        if not runtime().tools or not runtime().settings.tools_enabled:
            raise HTTPException(403, "Scoped tools are disabled; file access is unavailable.")

    def project_links(body):
        if body.workspace_id:
            require_tools()
            permitted(
                lambda: workspace_path(
                    runtime().tools.executor.environment,
                    body.workspace_id,
                    body.repository_path or ".",
                )
            )
        elif body.repository_path:
            raise ValueError("Choose an approved workspace before associating a repository.")
        for id in body.conversation_ids:
            runtime().store.get(str(id))
        for id in body.memory_ids:
            runtime().memories.get(str(id))

    @router.get("/overview")
    def overview():
        return {
            **store().counts(),
            "memory": runtime().memories.stats(),
            "activity": store().activity(8),
        }

    @router.get("/activity")
    def activity(limit: Annotated[int, Query(ge=1, le=100)] = 50):
        return store().activity(limit)

    @router.get("/telemetry")
    def telemetry():
        if not hasattr(app.state, "telemetry"):
            app.state.telemetry = Telemetry(runtime().settings.home)
        return app.state.telemetry.sample()

    @router.get("/projects")
    def projects(
        limit: Annotated[int, Query(ge=1, le=200)] = 200,
        offset: Annotated[int, Query(ge=0)] = 0,
        q: Annotated[str, Query(max_length=200)] = "",
        status: Annotated[str | None, Query(max_length=32)] = None,
        priority: Annotated[str | None, Query(max_length=32)] = None,
        sort: Annotated[Literal["updated", "name", "deadline"], Query()] = "updated",
    ):
        return store().list(
            "projects", limit, offset, query=q, status=status, priority=priority, sort=sort
        )

    @router.get("/projects/{id}")
    def project(id: UUID):
        return store().get("projects", str(id))

    @router.post("/projects", status_code=201)
    def add_project(body: ProjectInput):
        project_links(body)
        return store().save("projects", body.model_dump(mode="json"))

    @router.put("/projects/{id}")
    def edit_project(id: UUID, body: ProjectInput):
        project_links(body)
        return store().save("projects", body.model_dump(mode="json"), str(id))

    @router.delete("/projects/{id}", status_code=204)
    def delete_project(id: UUID):
        store().delete("projects", str(id))

    def coworker():
        return ProjectCoworker(runtime().engine, runtime().tools)

    @router.get("/projects/{id}/focus")
    def focus(id: UUID):
        return permitted(lambda: coworker().focus(str(id)))

    @router.get("/projects/{id}/progress")
    def progress_report(
        id: UUID, path: Annotated[str, Query(min_length=1, max_length=1024)] = "README.md"
    ):
        return permitted(lambda: public_evidence(coworker().collect(str(id), path)[2]))

    @router.put("/projects/{id}/edits/{edit_id}/selection")
    def select_progress(id: UUID, edit_id: UUID, body: EditSelection):
        return permitted(
            lambda: coworker().select_items(str(id), str(edit_id), body.digest, body.keys)
        )

    @router.post("/projects/{id}/edits", status_code=201)
    def propose_edit(id: UUID, body: FileInput):
        return permitted(lambda: coworker().propose(str(id), body.path))

    @router.get("/projects/{id}/edits/{edit_id}")
    def project_edit(id: UUID, edit_id: UUID):
        return permitted(lambda: review(coworker().lookup(str(id), str(edit_id))[0]))

    @router.get("/projects/{id}/edits/{edit_id}/original")
    def original_document(id: UUID, edit_id: UUID):
        from fastapi.responses import Response

        row, _ = permitted(lambda: coworker().lookup(str(id), str(edit_id)))
        return Response(row["original"], media_type="application/octet-stream")

    @router.post("/projects/{id}/edits/{edit_id}/decision")
    def change_document(id: UUID, edit_id: UUID, body: EditDecision):
        with app.state.runs.lock:
            app.state.runs.require_idle()
            return permitted(
                lambda: coworker().change(str(id), str(edit_id), body.digest, body.action)
            )

    @router.get("/tasks")
    def tasks(
        limit: Annotated[int, Query(ge=1, le=200)] = 200,
        offset: Annotated[int, Query(ge=0)] = 0,
        q: Annotated[str, Query(max_length=200)] = "",
        status: Annotated[str | None, Query(max_length=32)] = None,
        priority: Annotated[str | None, Query(max_length=32)] = None,
        sort: Annotated[Literal["updated", "name", "deadline"], Query()] = "updated",
    ):
        return store().list(
            "tasks", limit, offset, query=q, status=status, priority=priority, sort=sort
        )

    @router.get("/tasks/{id}")
    def task(id: UUID):
        return store().get("tasks", str(id))

    @router.post("/tasks", status_code=201)
    def add_task(body: TaskInput):
        return store().save("tasks", body.model_dump(mode="json"))

    @router.put("/tasks/{id}")
    def edit_task(id: UUID, body: TaskInput):
        return store().save("tasks", body.model_dump(mode="json"), str(id))

    @router.delete("/tasks/{id}", status_code=204)
    def delete_task(id: UUID):
        store().delete("tasks", str(id))

    @router.get("/knowledge/roots")
    def roots():
        return vault().roots()

    @router.post("/knowledge/roots", status_code=201)
    def register(body: RootInput):
        require_tools()
        return permitted(lambda: vault().register(body.workspace_id, body.path, body.label))

    @router.post("/knowledge/roots/{id}/index")
    def index(id: UUID):
        require_tools()
        return permitted(lambda: vault().index(str(id)))

    @router.delete("/knowledge/roots/{id}", status_code=204)
    def remove_root(id: UUID):
        vault().remove(str(id))

    @router.get("/knowledge/search")
    def search(
        q: Annotated[str, Query(max_length=500)] = "",
        limit: Annotated[int, Query(ge=1, le=100)] = 50,
    ):
        require_tools()
        return permitted(lambda: vault().search(q, limit))

    @router.get("/knowledge/documents/{id}")
    def document(id: UUID):
        require_tools()
        return permitted(lambda: vault().preview(str(id)))

    @router.post("/workspaces/{id}/read")
    def read_file(id: str, body: FileInput):
        require_tools()
        with app.state.runs.lock:
            app.state.runs.require_idle()
            return runtime().tools.executor.execute(
                "read_workspace_file",
                {"workspace": id, "path": body.path},
                allowed_names={"read_workspace_file"},
            )

    @router.post("/workspaces/{id}/browse")
    def browse(id: str, body: FileInput):
        require_tools()
        with app.state.runs.lock:
            app.state.runs.require_idle()
            return runtime().tools.executor.execute(
                "list_workspace_files",
                {"workspace": id, "path": body.path, "depth": 1},
                allowed_names={"list_workspace_files"},
            )

    @router.get("/intelligence")
    def intelligence():
        current = runtime()
        provider = current.router.local
        error = None
        models = []
        try:
            if hasattr(provider, "installed_models"):
                models = provider.installed_models(timeout=5)
            else:
                models = [
                    {"name": name, "size": None, "local": name == current.settings.model}
                    for name in current.router.check()
                ]
            available = any(m["name"] == current.settings.model and m["local"] for m in models)
        except ProviderError as exc:
            available = False
            error = str(exc)
        runs = list(app.state.runs.runs.values())
        history = store().inference()
        last = history[0] if history else None
        speed = (
            round(last["output_tokens"] / (last["generation_ms"] / 1000), 2)
            if last and last["generation_ms"]
            else None
        )
        return {
            **current.settings.provider_status(),
            "available": available,
            "models": models,
            "error": error,
            "num_ctx": current.settings.num_ctx,
            "num_predict": current.settings.num_predict,
            "temperature": current.settings.temperature,
            "history_turns": current.settings.history_turns,
            "active_requests": sum(
                r.status not in {"completed", "cancelled", "failed"} for r in runs
            ),
            "last_inference": last,
            "generation_tokens_per_second": speed,
            "recent_errors": [r.error for r in runs if r.error][-5:],
            "last_request_ms": runs[-1].snapshot().get("elapsed_ms") if runs else None,
        }

    @router.put("/intelligence/model")
    def select_model(body: ModelInput):
        with app.state.runs.lock:
            app.state.runs.require_idle()
            current = runtime()
            if not hasattr(current.router.local, "installed_models"):
                raise HTTPException(503, "This provider cannot verify selectable local models.")
            models = current.router.local.installed_models(timeout=5)
            if not any(m["name"] == body.model and m["local"] for m in models):
                raise ValueError(
                    "Choose an installed, verified local model. Remote models and downloads"
                    " are not allowed."
                )
            write_preferences(
                current.settings.home / "config/intelligence-settings.yaml", {"model": body.model}
            )
            current.settings.model = body.model
            store().event("model_selected")
        return intelligence()

    @router.get("/memory/stats")
    def memory_stats():
        return runtime().memories.stats()

    @router.get("/memory/{id}")
    def memory(id: UUID):
        return runtime().memories.get(str(id))

    @router.get("/conversations/{id}/sources")
    def sources(id: UUID):
        runtime().store.get(str(id))
        return store().citations(str(id))

    @router.post("/backup", status_code=201)
    def backup():
        directory = runtime().settings.db_path.parent / "backups"
        directory.mkdir(exist_ok=True)
        destination = directory / (
            "hub-" + time.strftime("%Y%m%dT%H%M%S") + "-" + uuid4().hex[:8] + ".sqlite3"
        )
        backup_database(runtime().engine, destination)
        return {"created": True, "path": str(destination), "consistent_sqlite_backup": True}

    return router

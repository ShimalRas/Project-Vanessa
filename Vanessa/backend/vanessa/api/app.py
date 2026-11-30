import secrets
from contextlib import asynccontextmanager
from dataclasses import asdict
from typing import Annotated
from uuid import UUID

from fastapi import Depends, FastAPI, HTTPException, Query, Request
from fastapi.exceptions import RequestValidationError
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer
from pydantic import BaseModel, ConfigDict, Field
from sqlalchemy.exc import SQLAlchemyError
from starlette.middleware.trustedhost import TrustedHostMiddleware

from vanessa import __version__
from vanessa.api.desktop import desktop_routes
from vanessa.api.runs import RunManager
from vanessa.api.schemas import CompletionState, ConversationState, HealthState, ModelState
from vanessa.core.control import confirm_api_actions
from vanessa.core.errors import (
    ConfigurationError,
    ConversationConflict,
    MemoryUnavailableError,
    NotFoundError,
    ProviderError,
    ToolTurnError,
    VanessaError,
)
from vanessa.core.orchestrator import Runtime, build_runtime
from vanessa.core.settings import Settings, load_settings
from vanessa.hub.performance import performance_routes
from vanessa.hub.routes import hub_routes
from vanessa.hub.store import HubStore
from vanessa.hub.telemetry import Telemetry
from vanessa.memory.service import ConversationInfo


class NewConversation(BaseModel):
    model_config = ConfigDict(extra="forbid")
    title: str = Field(default="New conversation", min_length=1, max_length=200)


class ChatRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")
    content: str = Field(min_length=1, max_length=100000)


def create_app(
    settings: Settings | None = None, *, runtime: Runtime | None = None, frontend_port: int = 1420
) -> FastAPI:
    if not 1 <= frontend_port <= 65535:
        raise ValueError("Invalid frontend loopback port")
    settings = settings or load_settings()
    if settings.api_token is None or len(settings.api_token.get_secret_value()) < 24:
        raise ConfigurationError(
            "Set VANESSA_API_TOKEN to a random token of at least 24 characters."
        )

    @asynccontextmanager
    async def lifespan(app: FastAPI):
        app.state.runtime = runtime or build_runtime(settings)
        app.state.hub = HubStore(app.state.runtime.engine)
        app.state.telemetry = (
            app.state.runtime.tools.telemetry if app.state.runtime.tools else None
        ) or Telemetry(app.state.runtime.settings.home)
        app.state.runs = RunManager(app.state.runtime, activity=app.state.hub)
        try:
            yield
        finally:
            app.state.runs.close()
            if runtime is None:
                app.state.runtime.close()

    bearer = HTTPBearer(auto_error=False)

    def authorize(
        credentials: Annotated[HTTPAuthorizationCredentials | None, Depends(bearer)],
    ) -> None:
        if credentials is None or not secrets.compare_digest(
            credentials.credentials.encode(), settings.api_token.get_secret_value().encode()
        ):
            raise HTTPException(
                401, "Valid bearer token required.", headers={"WWW-Authenticate": "Bearer"}
            )

    app = FastAPI(
        title="Vanessa Local API",
        version=__version__,
        lifespan=lifespan,
        dependencies=[Depends(authorize)],
        docs_url=None,
        redoc_url=None,
        openapi_url=None,
    )
    origins = [
        f"http://127.0.0.1:{frontend_port}",
        f"http://localhost:{frontend_port}",
        "tauri://localhost",
        "http://tauri.localhost",
        "https://tauri.localhost",
    ]
    app.add_middleware(
        CORSMiddleware,
        allow_origins=origins,
        allow_methods=["GET", "POST", "PUT", "DELETE"],
        allow_headers=["Authorization", "Content-Type"],
        allow_credentials=False,
    )
    app.add_middleware(
        TrustedHostMiddleware,
        allowed_hosts=[
            "127.0.0.1",
            "localhost",
            "[::1]",
            *(["testserver"] if runtime else []),
        ],
    )

    @app.middleware("http")
    async def local_boundary(request: Request, call_next):
        origin = request.headers.get("origin")
        if origin and origin not in origins:
            return JSONResponse(
                {
                    "detail": "Origin is not approved.",
                    "error": {
                        "code": "origin_denied",
                        "message": "Origin is not approved.",
                        "retryable": False,
                    },
                },
                status_code=403,
            )
        response = await call_next(request)
        import os
        from uuid import UUID

        try:
            response.headers["X-Vanessa-Instance"] = str(UUID(os.environ["VANESSA_INSTANCE_ID"]))
        except (KeyError, ValueError):
            pass
        response.headers["Cache-Control"] = "no-store"
        response.headers["X-Content-Type-Options"] = "nosniff"
        response.headers["Referrer-Policy"] = "no-referrer"
        return response

    def error_response(message: str, status: int, code: str):
        return JSONResponse(
            {
                "detail": message,
                "error": {
                    "code": code,
                    "message": message,
                    "retryable": False,
                },
            },
            status_code=status,
        )

    @app.exception_handler(HTTPException)
    async def http_error(_request, exc: HTTPException):
        response = error_response(str(exc.detail), exc.status_code, f"http_{exc.status_code}")
        if exc.headers:
            response.headers.update(exc.headers)
        return response

    @app.exception_handler(RequestValidationError)
    async def validation_error(_request, _exc):
        # Never echo input bodies, tokens, private document text, or exception reprs.
        return error_response(
            "Request does not match the supported schema.", 422, "validation_error"
        )

    @app.exception_handler(VanessaError)
    async def known_error(_request, exc: VanessaError):
        code = (
            404
            if isinstance(exc, NotFoundError)
            else (
                409
                if isinstance(exc, ConversationConflict)
                else 503
                if isinstance(exc, (ProviderError, MemoryUnavailableError, ToolTurnError))
                else 400
            )
        )
        return error_response(str(exc), code, type(exc).__name__)

    @app.exception_handler(ValueError)
    async def invalid_value(_request, exc: ValueError):
        return error_response(str(exc), 422, "invalid_value")

    @app.exception_handler(SQLAlchemyError)
    async def storage_error(_request, _exc):
        return error_response("Local storage operation failed.", 503, "storage_unavailable")

    @app.exception_handler(OSError)
    async def filesystem_error(_request, _exc):
        return error_response("Local file operation failed.", 503, "filesystem_unavailable")

    @app.get("/health", response_model=HealthState)
    def health():
        return {"status": "ok", **settings.provider_status(), "cloud": False}

    @app.get("/model-status", response_model=ModelState)
    def model_status():
        status = {**settings.provider_status(), "selected": settings.model}
        try:
            models = app.state.runtime.router.check()
        except ProviderError as exc:
            return JSONResponse({**status, "available": False, "detail": str(exc)}, status_code=503)
        return {**status, "available": True, "models": models}

    @app.post("/conversations", status_code=201, response_model=ConversationInfo)
    def create(body: NewConversation):
        row = app.state.runtime.store.create(body.title, source="api")
        app.state.hub.event("conversation_created", row.id)
        return asdict(row)

    @app.put("/conversations/{conversation_id}", response_model=ConversationInfo)
    def rename_conversation(conversation_id: UUID, body: NewConversation):
        with app.state.runs.lock:
            app.state.runs.require_idle()
            row = app.state.runtime.store.rename(str(conversation_id), body.title)
            app.state.hub.event("conversation_renamed", str(conversation_id))
            return asdict(row)

    @app.get("/conversations", response_model=list[ConversationInfo])
    def conversations(
        limit: Annotated[int, Query(ge=1, le=100)] = 100,
        offset: Annotated[int, Query(ge=0)] = 0,
        q: Annotated[str, Query(max_length=200)] = "",
    ):
        return [asdict(row) for row in app.state.runtime.store.list(limit, offset, query=q)]

    @app.get("/conversations/{conversation_id}", response_model=ConversationState)
    def export(conversation_id: UUID):
        return app.state.runtime.store.export(str(conversation_id))

    @app.post("/conversations/{conversation_id}/messages", response_model=CompletionState)
    def message(conversation_id: UUID, body: ChatRequest):
        with app.state.runs.lock, confirm_api_actions():
            app.state.runs.require_idle()
            reply = app.state.runtime.orchestrator.chat(
                str(conversation_id), body.content, source="api"
            )
        return asdict(reply)

    @app.delete("/conversations/{conversation_id}", status_code=204)
    def delete(conversation_id: UUID):
        with app.state.runs.lock:
            app.state.runs.require_idle()
            app.state.runtime.store.delete(str(conversation_id))

    app.include_router(desktop_routes(app))
    app.include_router(hub_routes(app))
    app.include_router(performance_routes(app))
    return app

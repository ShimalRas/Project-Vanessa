"""Local residency controls and actual performance measurements."""

import json
import time
from threading import Lock
from typing import Literal

from fastapi import APIRouter, HTTPException
from pydantic import BaseModel, ConfigDict, Field

from vanessa.core.budget import PROFILES
from vanessa.core.errors import ProviderError
from vanessa.core.preferences import write_preferences
from vanessa.hub.store import HubStore


class PerformanceInput(BaseModel):
    model_config = ConfigDict(extra="forbid")
    profile: Literal["eco", "balanced", "advanced", "extended"]
    keep_alive_seconds: int = Field(ge=0, le=86400)


class PerformanceService:
    def __init__(self, runtime):
        self.runtime = runtime
        self.version = None
        self.checked = 0.0
        self.lock = Lock()

    def status(self, runs, telemetry):
        provider = self.runtime.router.local
        settings = self.runtime.settings
        error = None
        models = []
        try:
            with self.lock:
                if self.version is None or time.monotonic() - self.checked > 60:
                    self.version = provider._request("GET", "/api/version", timeout=3).get(
                        "version"
                    )
                    self.checked = time.monotonic()
            models = provider.residency()
        except (ProviderError, AttributeError) as exc:
            error = (
                str(exc) if isinstance(exc, ProviderError) else "Provider cannot report residency."
            )
        selected = next(
            (m for m in models if m.get("name", m.get("model")) == settings.model), None
        )
        residency = None
        if selected:
            size = selected.get("size")
            vram = selected.get("size_vram")
            valid = (
                isinstance(size, (int, float))
                and size > 0
                and isinstance(vram, (int, float))
                and 0 <= vram <= size
            )
            residency = {
                "name": settings.model,
                "footprint_bytes": size,
                "vram_bytes": vram,
                "cpu_allocation_percent": round((size - vram) / size * 100, 1) if valid else None,
                "gpu_allocation_percent": round(vram / size * 100, 1) if valid else None,
                "context_length": selected.get("context_length"),
                "expires_at": selected.get("expires_at"),
                "runner": selected.get("runner"),
            }
        with runs.lock:
            requests = list(runs.runs.values())
            operation = runs.model_operation
            active = runs.busy()
        history = HubStore(self.runtime.engine).inference()
        for row in history:
            if row.get("context_budget"):
                try:
                    row["context_budget"] = json.loads(row["context_budget"])
                except (ValueError, TypeError):
                    row["context_budget"] = None
            row["tokens_per_second"] = (
                round(row["output_tokens"] / (row["generation_ms"] / 1000), 2)
                if row["generation_ms"]
                else None
            )
        actual_profile = next(
            (name for name, context in PROFILES.items() if context == settings.num_ctx), "custom"
        )
        return {
            "model": settings.model,
            "ollama_version": self.version,
            "error": error,
            "profile": actual_profile,
            "preferred_profile": settings.performance_profile,
            "configured_context": settings.num_ctx,
            "keep_alive_seconds": settings.keep_alive_seconds,
            "profiles": PROFILES,
            "resident": residency,
            "loaded_model_count": len(models) if not error else None,
            "active_request": active,
            "model_operation": operation,
            "telemetry": telemetry.sample(),
            "recent_inference": history,
            "last_request_ms": requests[-1].snapshot()["elapsed_ms"] if requests else None,
            "last_request_status": requests[-1].status if requests else None,
            "application_concurrency": 1,
            "server_settings_source": (
                "Existing Ollama server flags are not exposed by its API. "
                "Launcher-owned servers enforce one parallel request and one loaded "
                "model; experimental KV settings are not enabled automatically."
            ),
            "local_only": True,
        }


def performance_routes(app):
    router = APIRouter(prefix="/hub/performance")

    def current():
        return app.state.runtime

    def service():
        if not hasattr(app.state, "performance"):
            app.state.performance = PerformanceService(current())
        return app.state.performance

    @router.get("")
    def status():
        return service().status(app.state.runs, app.state.telemetry)

    @router.put("/preferences")
    def preferences(body: PerformanceInput):
        with app.state.runs.lock:
            app.state.runs.require_idle()
            settings = current().settings
            write_preferences(
                settings.home / "config/performance-settings.yaml",
                {
                    "performance_profile": body.profile,
                    "keep_alive_seconds": body.keep_alive_seconds,
                },
            )
            settings.performance_profile = body.profile
            settings.num_ctx = PROFILES[body.profile]
            settings.keep_alive_seconds = body.keep_alive_seconds
        return {
            "profile": body.profile,
            "configured_context": settings.num_ctx,
            "keep_alive_seconds": settings.keep_alive_seconds,
            "applies": (
                "Next inference or explicit model load; currently resident context "
                "is reported separately."
            ),
        }

    def residency(loaded):
        runs = app.state.runs
        with runs.lock:
            runs.require_idle()
            runs.model_operation = "loading" if loaded else "unloading"
        try:
            provider = current().router.local
            if not hasattr(provider, "set_residency"):
                raise HTTPException(503, "Provider cannot control local residency.")
            provider.set_residency(loaded)
            return {"requested": "loaded" if loaded else "unloaded", "models": provider.residency()}
        finally:
            with runs.lock:
                runs.model_operation = None

    @router.post("/load")
    def load():
        return residency(True)

    @router.post("/unload")
    def unload():
        return residency(False)

    return router

import json
from uuid import uuid4

import httpx
import pytest
from fastapi.testclient import TestClient

from vanessa.api.app import create_app
from vanessa.api.runs import Run
from vanessa.core.budget import PROFILES, ContextBudget
from vanessa.core.control import request_scope
from vanessa.core.settings import Settings, load_settings
from vanessa.hub.store import HubStore
from vanessa.providers.base import ChatMessage
from vanessa.providers.ollama import LocalOllamaProvider


def client(runtime):
    result = TestClient(create_app(runtime.settings, runtime=runtime))
    result.headers["Authorization"] = "Bearer " + runtime.settings.api_token.get_secret_value()
    return result


def provider(runtime, remote=False):
    calls = []
    loaded = []

    def respond(request):
        if request.url.path == "/api/tags":
            return httpx.Response(
                200,
                json={
                    "models": [
                        {"name": runtime.settings.model, "size": 0 if remote else 4000000000}
                    ]
                },
            )
        if request.url.path == "/api/version":
            return httpx.Response(200, json={"version": "0.40.15"})
        if request.url.path == "/api/ps":
            return httpx.Response(200, json={"models": loaded})
        body = json.loads(request.content)
        calls.append(body)
        if request.url.path == "/api/generate":
            loaded[:] = (
                [
                    {
                        "name": runtime.settings.model,
                        "size": 4000000000,
                        "size_vram": 4000000000,
                        "context_length": body["options"]["num_ctx"],
                    }
                ]
                if body["keep_alive"]
                else []
            )
            return httpx.Response(200, json={"done": True})
        chunk = {
            "model": runtime.settings.model,
            "done": True,
            "message": {"role": "assistant", "content": "Hello"},
            "prompt_eval_count": 10,
            "eval_count": 2,
            "total_duration": 12000000,
            "eval_duration": 4000000,
            "load_duration": 1000000,
        }
        if body["stream"]:
            return httpx.Response(200, text=json.dumps(chunk) + "\n")
        return httpx.Response(200, json=chunk)

    instance = LocalOllamaProvider(runtime.settings, transport=httpx.MockTransport(respond))
    runtime.router.local = instance
    return calls


@pytest.mark.parametrize("profile,context", PROFILES.items())
def test_profiles_persist_and_reach_actual_ollama_payload(runtime, profile, context):
    calls = provider(runtime)
    with client(runtime) as api:
        saved = api.put(
            "/hub/performance/preferences", json={"profile": profile, "keep_alive_seconds": 60}
        )
        assert saved.is_success
        session = api.post("/conversations", json={}).json()["id"]
        assert api.post(
            "/conversations/" + session + "/messages", json={"content": "Hello Vanessa"}
        ).is_success
        assert calls[-1]["options"]["num_ctx"] == context and calls[-1]["keep_alive"] == 60
        assert calls[-1]["truncate"] is False and calls[-1]["shift"] is False
        reopened = load_settings(runtime.settings.home)
        assert reopened.num_ctx == context and reopened.keep_alive_seconds == 60


def test_model_residency_and_measurements_are_real_not_profile_assumptions(runtime):
    calls = provider(runtime)
    with client(runtime) as api:
        assert api.get("/hub/performance").json()["resident"] is None
        assert api.post("/hub/performance/load").is_success
        status = api.get("/hub/performance").json()
        assert (
            status["resident"]["context_length"] == 8192
            and status["resident"]["gpu_allocation_percent"] == 100
        )
        api.put("/hub/performance/preferences", json={"profile": "eco", "keep_alive_seconds": 0})
        status = api.get("/hub/performance").json()
        assert status["configured_context"] == 4096 and status["resident"]["context_length"] == 8192
        assert api.post("/hub/performance/unload").is_success
        assert api.get("/hub/performance").json()["resident"] is None
        assert calls[-1]["keep_alive"] == 0


def test_remote_models_cannot_be_loaded_and_mutations_require_idle(runtime):
    calls = provider(runtime, remote=True)
    with client(runtime) as api:
        assert api.post("/hub/performance/load").status_code == 503
        assert calls == []
        api.app.state.runs.model_operation = "loading"
        assert (
            api.put(
                "/hub/performance/preferences", json={"profile": "eco", "keep_alive_seconds": 300}
            ).status_code
            == 409
        )
        assert api.post("/hub/performance/unload").status_code == 409
        api.app.state.runs.model_operation = None
        assert (
            api.put(
                "/hub/performance/preferences",
                json={"profile": "invented", "keep_alive_seconds": -1},
            ).status_code
            == 422
        )
        assert (
            api.get("/hub/performance", headers={"Authorization": "Bearer wrong"}).status_code
            == 401
        )


def test_context_budget_prioritizes_current_request_and_recent_turns_without_mutating_history():
    settings = Settings(num_ctx=4096, num_predict=512, max_context_chars=2000)
    system = ChatMessage("system", "Vanessa identity stays whole")
    history = [
        ChatMessage("user", "old " + ("x " * 900)),
        ChatMessage("assistant", "old " + ("y " * 900)),
        ChatMessage("user", "recent question"),
        ChatMessage("assistant", "recent answer"),
    ]
    budget = ContextBudget(settings, system, "current request", [])
    selected = budget.history(history)
    assert selected == history[-2:] and len(history) == 4
    before = budget.used
    assert not budget.reference("private memory " * 10000)
    assert budget.used == before
    assert budget.used + budget.output <= settings.num_ctx
    with pytest.raises(ValueError):
        ContextBudget(settings, ChatMessage("system", "identity " * 10000), "current request", [])


def test_stream_ttft_context_and_duration_persist_without_private_text(runtime):
    provider(runtime)
    session = runtime.store.create("Metrics")
    run = Run(session.id, "private input", str(uuid4()), activity=HubStore(runtime.engine))
    with request_scope(run.control):
        runtime.orchestrator.chat(session.id, "Hello Vanessa")
    row = HubStore(runtime.engine).inference()[0]
    assert (
        row["context_length"] == 8192 and row["ttft_ms"] >= 0 and row["wall_ms"] >= row["ttft_ms"]
    )
    assert row["load_ms"] == 1 and row["generation_ms"] == 4
    assert "private input" not in json.dumps(row) and "Hello Vanessa" not in json.dumps(row)
    assert (
        json.loads(row["context_budget"])["reserved_output_tokens"] == runtime.settings.num_predict
    )


def test_default_balanced_and_environment_override_are_honest(tmp_path, monkeypatch):
    assert load_settings(tmp_path).num_ctx == 8192
    monkeypatch.setenv("VANESSA_NUM_CTX", "16384")
    assert load_settings(tmp_path).num_ctx == 16384


def test_profile_environment_controls_context_but_explicit_context_wins(tmp_path, monkeypatch):
    monkeypatch.setenv("VANESSA_PERFORMANCE_PROFILE", "eco")
    assert load_settings(tmp_path).num_ctx == 4096
    monkeypatch.setenv("VANESSA_NUM_CTX", "12288")
    assert load_settings(tmp_path).num_ctx == 12288
    monkeypatch.delenv("VANESSA_NUM_CTX")
    assert Settings(performance_profile="extended").num_ctx == 16384

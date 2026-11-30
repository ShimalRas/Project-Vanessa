"""Exercise the production stack while trapping every HTTP request and socket connect."""

import socket

import httpx
import pytest
from pydantic import ValidationError

from vanessa.core.errors import ConfigurationError, ProviderError
from vanessa.core.orchestrator import build_runtime
from vanessa.core.settings import Settings, load_settings
from vanessa.memory.records import MemoryDraft
from vanessa.providers.base import ChatMessage


@pytest.mark.parametrize(
    "scenario",
    [
        "success",
        "timeout",
        "connection-error",
        "server-error",
        "missing-model",
        "redirect",
        "ollama-cloud-alias",
        "zero-size-model",
    ],
)
def test_production_runtime_never_calls_cloud(tmp_path, monkeypatch, scenario):
    # Existing credentials and proxy settings must not enable or route inference.
    for variable in ("OPENAI_API_KEY", "ANTHROPIC_API_KEY", "GEMINI_API_KEY", "GOOGLE_API_KEY"):
        monkeypatch.setenv(variable, "synthetic-test-value")
    monkeypatch.setenv("HTTP_PROXY", "http://unreachable.invalid:9999")
    monkeypatch.setenv("HTTPS_PROXY", "http://unreachable.invalid:9999")
    monkeypatch.setenv("ALL_PROXY", "http://unreachable.invalid:9999")
    requests = []

    def forbidden_connection(*args, **kwargs):
        pytest.fail("Unexpected real socket connection during local-only test")

    def handle_request(transport, request):
        requests.append(request)
        assert request.url.scheme == "http"
        assert request.url.host in {"localhost", "127.0.0.1", "::1"}
        assert "authorization" not in request.headers
        if request.url.path == "/api/tags":
            entry = {"name": "qwen3:4b-instruct", "size": 2500000000}
            if scenario == "ollama-cloud-alias":
                # A local-looking tag can refer to a cloud model. Block before /chat.
                entry["remote_host"] = "https://ollama.com"
                entry["remote_model"] = "remote-model"
            if scenario == "zero-size-model":
                entry["size"] = 0
            return httpx.Response(
                200, json={"models": [] if scenario == "missing-model" else [entry]}
            )
        assert request.url.path == "/api/chat"
        assert b"private-memory-sentinel" in request.content
        if scenario == "timeout":
            raise httpx.ReadTimeout("test timeout")
        if scenario == "connection-error":
            raise httpx.ConnectError("test offline")
        if scenario == "server-error":
            return httpx.Response(500)
        if scenario == "redirect":
            return httpx.Response(307, headers={"Location": "https://api.openai.com/v1/responses"})
        return httpx.Response(
            200,
            json={
                "model": "qwen3:4b-instruct",
                "message": {"role": "assistant", "content": "Hello"},
                "done": True,
            },
        )

    monkeypatch.setattr(socket.socket, "connect", forbidden_connection)
    monkeypatch.setattr(httpx.HTTPTransport, "handle_request", handle_request)
    runtime = build_runtime(load_settings(tmp_path))
    try:
        runtime.memories.add(MemoryDraft(content="Private local fact: private-memory-sentinel."))
        session = runtime.store.create("Local privacy test")
        if scenario == "success":
            assert runtime.orchestrator.chat(session.id, "Private local fact").content == "Hello"
            assert len(runtime.store.export(session.id)["messages"]) == 2
        else:
            with pytest.raises(ProviderError):
                runtime.orchestrator.chat(session.id, "Private local fact")
            assert runtime.store.export(session.id)["messages"] == []
        paths = [request.url.path for request in requests]
        preflight_only = {"missing-model", "ollama-cloud-alias", "zero-size-model"}
        assert paths == (
            ["/api/tags"] if scenario in preflight_only else ["/api/tags", "/api/chat"]
        )
    finally:
        runtime.close()


@pytest.mark.parametrize("route", ["cloud", "openai", "anthropic", "gemini", "auto"])
def test_every_nonlocal_route_is_rejected_before_inference(runtime, route):
    with pytest.raises(ConfigurationError, match="LOCAL-ONLY"):
        runtime.router.complete([ChatMessage("user", "Private fact")], route=route)
    assert runtime.router.local.calls == []


@pytest.mark.parametrize(
    "values",
    [
        {"inference_mode": "hybrid"},
        {"provider": "openai"},
        {"provider": "anthropic"},
        {"provider": "gemini"},
        {"cloud_enabled": True},
    ],
)
def test_initial_release_rejects_cloud_configuration(values):
    with pytest.raises(ValidationError):
        Settings(**values)


def test_local_only_defaults_and_environment(tmp_path):
    (tmp_path / ".env").write_text(
        "VANESSA_INFERENCE_MODE=local-only\nVANESSA_PROVIDER=ollama\nVANESSA_CLOUD_ENABLED=false\n",
        encoding="utf-8",
    )
    status = load_settings(tmp_path).provider_status()
    assert status["mode"] == "local-only"
    assert status["provider"] == "ollama"
    assert status["model"] == "qwen3:4b-instruct"
    assert status["cloud_enabled"] is False
    assert status["automatic_fallback"] is False
    assert status["storage"] == "local-sqlite"


def test_invalid_runtime_configuration_cannot_bypass_local_only():
    settings = Settings()
    with pytest.raises(ValidationError):
        settings.cloud_enabled = True
    with pytest.raises(ValidationError):
        settings.ollama_url = "https://api.openai.com"
    assert settings.cloud_enabled is False
    assert settings.ollama_url == "http://127.0.0.1:11434"

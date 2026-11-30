import pytest
from fastapi.testclient import TestClient
from sqlalchemy.exc import SQLAlchemyError

from vanessa.api.app import create_app
from vanessa.core.errors import ConfigurationError, ConversationConflict, ProviderError


def client_for(runtime):
    return TestClient(create_app(runtime.settings, runtime=runtime))


def auth(runtime):
    return {"Authorization": f"Bearer {runtime.settings.api_token.get_secret_value()}"}


def test_api_requires_token(runtime):
    runtime.settings.api_token = None
    with pytest.raises(ConfigurationError):
        create_app(runtime.settings, runtime=runtime)


def test_unauthorized_requests_cannot_read_or_write(runtime):
    with client_for(runtime) as client:
        assert client.get("/conversations").status_code == 401
        assert client.post("/conversations", json={"title": "Private"}).status_code == 401
        assert client.get("/health", headers={"Authorization": "Bearer wrong"}).status_code == 401
        assert runtime.store.list() == []


def test_conversation_api_lifecycle(runtime):
    with client_for(runtime) as client:
        client.headers.update(auth(runtime))
        assert client.get("/health").json()["cloud"] is False
        assert client.get("/model-status").status_code == 200
        created = client.post("/conversations", json={"title": "My project"})
        assert created.status_code == 201
        session_id = created.json()["id"]
        path = f"/conversations/{session_id}"
        response = client.post(path + "/messages", json={"content": "Hello Vanessa"})
        assert response.status_code == 200
        assert response.json()["model"] == "test-model"
        assert len(client.get(path).json()["messages"]) == 2
        assert len(client.get("/conversations").json()) == 1
        assert client.delete(path).status_code == 204
        assert client.get(path).status_code == 404


def test_api_validation_and_failures(runtime):
    with client_for(runtime) as client:
        client.headers.update(auth(runtime))
        session_id = client.post("/conversations", json={}).json()["id"]
        path = f"/conversations/{session_id}/messages"
        assert client.post(path, json={"content": " "}).status_code == 422
        assert client.post(path, json={"content": "x" * 12001}).status_code == 422
        assert client.post(path, json={"content": "Hi", "route": "cloud"}).status_code == 422
        runtime.router.local.error = ProviderError("Ollama unavailable")
        assert client.post(path, json={"content": "Hi"}).status_code == 503
        runtime.router.local.error = ConversationConflict("Retry")
        assert client.post(path, json={"content": "Hi"}).status_code == 409
        assert runtime.store.export(session_id)["messages"] == []


def test_provider_status_exposes_policy_when_available_and_offline(runtime, monkeypatch):
    with client_for(runtime) as client:
        client.headers.update(auth(runtime))
        response = client.get("/model-status")
        assert response.status_code == 200
        status = response.json()
        assert status["mode"] == "local-only"
        assert status["provider"] == "ollama"
        assert status["cloud_enabled"] is False
        assert status["automatic_fallback"] is False
        assert status["available"] is True

        def offline():
            raise ProviderError("Ollama unavailable")

        monkeypatch.setattr(runtime.router, "check", offline)
        response = client.get("/model-status")
        assert response.status_code == 503
        assert response.json()["available"] is False
        assert response.json()["cloud_enabled"] is False
        assert response.json()["automatic_fallback"] is False
        assert client.get("/health").json()["mode"] == "local-only"


def test_api_chat_saves_memory_and_reports_lookup_failure_without_private_content(
    runtime, monkeypatch
):
    with client_for(runtime) as client:
        client.headers.update(auth(runtime))
        one = client.post("/conversations", json={}).json()["id"]
        response = client.post(
            f"/conversations/{one}/messages",
            json={"content": "Remember that I want Vanessa to have an animated desktop avatar."},
        )
        assert response.status_code == 200
        assert response.json()["model"] == "local-memory"
        assert runtime.memories.list()[0].source_session_id == one
        two = client.post("/conversations", json={}).json()["id"]
        assert (
            client.post(
                f"/conversations/{two}/messages",
                json={"content": "What did I tell you about your future interface?"},
            ).status_code
            == 200
        )

        def fail(*args, **kwargs):
            raise SQLAlchemyError("private-storage-error-sentinel")

        monkeypatch.setattr(runtime.orchestrator.retriever, "retrieve", fail)
        response = client.post(
            f"/conversations/{two}/messages", json={"content": "Recall interface"}
        )
        assert response.status_code == 503
        assert "private-storage-error-sentinel" not in response.text

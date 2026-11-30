import json
import time
from threading import Event
from uuid import uuid4

import httpx
import pytest
from fastapi.testclient import TestClient

from vanessa.api.app import create_app
from vanessa.core.control import current_control, emit_event
from vanessa.core.persona import load_persona
from vanessa.core.settings import load_settings
from vanessa.providers.base import Completion, ToolCall
from vanessa.providers.ollama import LocalOllamaProvider
from vanessa.tools.runtime import build_tool_runtime
from vanessa.tools.types import ToolResult


@pytest.fixture
def desktop(runtime):
    app = create_app(runtime.settings, runtime=runtime)
    with TestClient(app) as client:
        client.headers["Authorization"] = "Bearer " + runtime.settings.api_token.get_secret_value()
        yield client, app


def conversation(client):
    return client.post("/conversations", json={"title": "Desktop fixture"}).json()["id"]


def start(client, session, text="Hello Vanessa", request_id=None):
    return client.post(
        f"/conversations/{session}/runs",
        json={
            "content": text,
            "request_id": request_id or str(uuid4()),
        },
    )


def until(client, run_id, statuses=("completed", "failed", "cancelled")):
    deadline = time.monotonic() + 8
    while time.monotonic() < deadline:
        response = client.get("/runs/" + run_id).json()
        if response["status"] in statuses:
            return response
        time.sleep(0.01)
    raise AssertionError("Run did not reach expected state")


def test_authenticated_stream_replay_persistence_and_idempotency(desktop, runtime):
    client, _ = desktop
    session = conversation(client)
    request_id = str(uuid4())
    first = start(client, session, request_id=request_id)
    assert first.status_code == 202
    run_id = first.json()["id"]
    assert until(client, run_id)["status"] == "completed"
    assert start(client, session, request_id=request_id).json()["id"] == run_id
    assert len(runtime.store.export(session)["messages"]) == 2
    assert start(client, session, "Different content", request_id).status_code == 409
    stream = client.get(f"/runs/{run_id}/events")
    assert stream.headers["content-type"].startswith("text/event-stream")
    assert "event: started" in stream.text and "event: completed" in stream.text
    last = client.get("/runs/" + run_id).json()["last_event_id"]
    assert client.get(f"/runs/{run_id}/events?after={last}").text == ""
    assert client.get(f"/runs/{run_id}/events?after={last + 1}").status_code == 409
    assert client.get("/runs/" + str(uuid4())).status_code == 404
    assert len(runtime.store.list(query="Hello Vanessa")) == 1
    client.headers.pop("Authorization")
    assert client.get(f"/runs/{run_id}/events").status_code == 401


def test_cancellation_discards_exchange_and_blocks_concurrent_requests(desktop, runtime):
    client, _ = desktop
    session = conversation(client)
    entered = Event()

    def waiting():
        entered.set()
        emit_event("delta", {"text": "provisional"})
        assert current_control().cancelled.wait(5)

    runtime.router.local.on_complete = waiting
    run_id = start(client, session).json()["id"]
    assert entered.wait(2)
    assert start(client, session).status_code == 409
    assert (
        client.put(
            "/preferences/conversation",
            json={"history_turns": 5, "temperature": 0.5, "tools_enabled": True},
        ).status_code
        == 409
    )
    assert client.delete("/runs/" + run_id).status_code == 200
    assert until(client, run_id)["status"] == "cancelled"
    assert runtime.store.export(session)["messages"] == []
    assert "event: delta" in client.get(f"/runs/{run_id}/events").text


def test_memory_crud_filters_and_preferences_persist(desktop, runtime):
    client, _ = desktop
    created = client.post(
        "/memories", json={"content": "My desktop project is Vanessa.", "category": "project"}
    )
    assert created.status_code == 201
    memory_id = created.json()["id"]
    assert client.get("/memories?q=desktop&category=project").json()[0]["id"] == memory_id
    assert client.get("/memories?category=knowledge").json() == []
    assert (
        client.put(
            "/memories/" + memory_id,
            json={"content": "My interface is lavender.", "category": "project"},
        ).status_code
        == 200
    )
    assert "lavender" in runtime.memories.get(memory_id).content
    assert client.delete("/memories/" + memory_id).status_code == 204
    assert client.get("/memories").json() == []
    preferences = client.get("/preferences").json()
    personality = preferences["personality"]
    personality["playfulness"] = 1
    assert client.put("/preferences/personality", json=personality).status_code == 200
    assert load_persona(runtime.settings.home / runtime.settings.persona_path).playfulness == 1
    assert (
        client.put(
            "/preferences/conversation",
            json={"history_turns": 7, "temperature": 0.4, "tools_enabled": False},
        ).status_code
        == 200
    )
    reloaded = load_settings(runtime.settings.home)
    assert reloaded.history_turns == 7 and reloaded.tools_enabled is False
    assert preferences["privacy"]["cloud_enabled"] is False
    assert not (runtime.settings.home / "config/persona.yaml").exists()


def test_boundaries_and_validation_do_not_echo_private_input(desktop):
    client, _ = desktop
    assert client.get("/health", headers={"Origin": "https://evil.example"}).status_code == 403
    assert client.get("/health", headers={"Host": "evil.example"}).status_code == 400
    allowed = client.options(
        "/memories",
        headers={
            "Origin": "http://127.0.0.1:1420",
            "Access-Control-Request-Method": "POST",
            "Access-Control-Request-Headers": "authorization,content-type",
        },
    )
    assert allowed.status_code == 200
    assert allowed.headers["access-control-allow-origin"] == "http://127.0.0.1:1420"
    bad = client.post(
        "/memories", json={"content": "private-sentinel", "shell": "private-sentinel"}
    )
    assert bad.status_code == 422 and "private-sentinel" not in bad.text
    assert bad.json()["error"]["code"] == "validation_error"
    assert client.put("/preferences/personality", json={"name": "override"}).status_code == 422


class DesktopToolProvider:
    def __init__(self):
        self.calls = 0

    def complete(self, messages, **kwargs):
        self.calls += 1
        if self.calls == 1:
            return Completion(
                "",
                "test-model",
                tool_calls=(ToolCall("open_application", {"application": "vscode"}),),
            )
        return Completion("Opened everything.", "test-model")

    def close(self):
        pass


class LaunchRecorder:
    def __init__(self):
        self.calls = []

    def run(self, definition, arguments, environment, deadline):
        self.calls.append(arguments.model_dump())
        return ToolResult(
            tool=definition.name,
            status="success",
            message="Launch accepted.",
            data={"application": "vscode", "launch_accepted": True},
        )


def launch_fixture(runtime, tmp_path):
    executable = tmp_path / "Code.exe"
    executable.touch()
    runtime.settings.application_allowlist = {"vscode": executable}
    runtime.orchestrator.tools = build_tool_runtime(runtime.settings, runtime.engine)
    recorder = LaunchRecorder()
    runtime.tools.executor.runner = recorder
    runtime.router.local = DesktopToolProvider()
    return recorder


def test_legacy_api_cannot_bypass_desktop_launch_confirmation(desktop, runtime, tmp_path):
    client, _ = desktop
    recorder = launch_fixture(runtime, tmp_path)
    session = conversation(client)
    result = client.post(f"/conversations/{session}/messages", json={"content": "Open VS Code."})
    assert result.status_code == 200
    assert "needs_confirmation" in result.json()["content"].lower()
    assert recorder.calls == []


def test_cancel_pending_approval_never_executes_or_commits_chat(desktop, runtime, tmp_path):
    client, _ = desktop
    recorder = launch_fixture(runtime, tmp_path)
    session = conversation(client)
    run_id = start(client, session, "Open VS Code.").json()["id"]
    pending = until(client, run_id, ("awaiting_approval",))["pending_approval"]
    assert client.delete("/runs/" + run_id).status_code == 200
    assert until(client, run_id)["status"] == "cancelled"
    assert (
        client.post(f"/runs/{run_id}/approvals/{pending['id']}", json={"approve": True}).status_code
        == 409
    )
    assert recorder.calls == []
    assert runtime.store.export(session)["messages"] == []
    assert client.get("/audit").json()[0]["decision"] == "denied"


def test_expired_approval_fails_closed(desktop, runtime, tmp_path):
    client, app = desktop
    recorder = launch_fixture(runtime, tmp_path)
    run_id = start(client, conversation(client), "Open VS Code.").json()["id"]
    pending = until(client, run_id, ("awaiting_approval",))["pending_approval"]
    app.state.runs.get(run_id).approval_deadline = time.monotonic() - 1
    assert (
        client.post(f"/runs/{run_id}/approvals/{pending['id']}", json={"approve": True}).status_code
        == 409
    )
    client.delete("/runs/" + run_id)
    assert until(client, run_id)["status"] == "cancelled"
    assert recorder.calls == []


def test_run_errors_redact_internal_storage_details(desktop, runtime, monkeypatch):
    from sqlalchemy.exc import SQLAlchemyError

    client, _ = desktop

    def failure(*args, **kwargs):
        raise SQLAlchemyError("private-document-or-key-sentinel")

    monkeypatch.setattr(runtime.orchestrator, "chat", failure)
    run_id = start(client, conversation(client)).json()["id"]
    state = until(client, run_id)
    assert state["status"] == "failed"
    assert "private-document-or-key-sentinel" not in json.dumps(state)
    assert "private-document-or-key-sentinel" not in client.get(f"/runs/{run_id}/events").text


def test_event_buffer_reconnects_via_snapshot_after_overflow(desktop, runtime):
    client, app = desktop
    run_id = start(client, conversation(client)).json()["id"]
    until(client, run_id)
    run = app.state.runs.get(run_id)
    for _ in range(2050):
        run.emit("delta", {"text": "."})
    stream = client.get(f"/runs/{run_id}/events?after=1").text
    assert "event: snapshot" in stream
    assert stream.count("event:") == 1


@pytest.mark.parametrize("approved", [True, False])
def test_desktop_requires_backend_approval_even_for_explicit_launch(
    desktop, runtime, tmp_path, approved
):
    client, _ = desktop
    executable = tmp_path / "Code.exe"
    executable.touch()
    runtime.settings.application_allowlist = {"vscode": executable}
    runtime.orchestrator.tools = build_tool_runtime(runtime.settings, runtime.engine)
    runner = LaunchRecorder()
    runtime.tools.executor.runner = runner
    runtime.router.local = DesktopToolProvider()
    run_id = start(client, conversation(client), "Open VS Code.").json()["id"]
    waiting = until(client, run_id, ("awaiting_approval",))
    approval = waiting["pending_approval"]
    assert not runner.calls and approval["permission"] == "CONFIRM"
    assert approval["target"] == str(executable)
    assert (
        client.post(f"/runs/{run_id}/approvals/{uuid4()}", json={"approve": True}).status_code
        == 409
    )
    route = f"/runs/{run_id}/approvals/{approval['id']}"
    assert client.post(route, json={"approve": approved, "arguments": {}}).status_code == 422
    assert client.post(route, json={"approve": approved}).status_code == 200
    assert until(client, run_id)["status"] == "completed"
    assert bool(runner.calls) is approved
    assert client.post(route, json={"approve": True}).status_code == 409
    event = client.get("/audit").json()[0]
    assert event["decision"] == ("approved" if approved else "denied")
    assert client.get("/tools").json()["desktop_confirmation"] is True


def test_real_protocol_stream_stays_local_and_streams_actual_chunks(runtime, monkeypatch):
    captured = []

    def transport(request):
        captured.append(str(request.url))
        assert request.url.host in {"localhost", "127.0.0.1"}
        if request.url.path == "/api/tags":
            return httpx.Response(
                200, json={"models": [{"name": runtime.settings.model, "size": 1234}]}
            )
        assert json.loads(request.content)["stream"] is True
        chunks = [
            {
                "model": runtime.settings.model,
                "message": {"role": "assistant", "content": "Hello, "},
                "done": False,
            },
            {
                "model": runtime.settings.model,
                "message": {"role": "assistant", "content": "darling."},
                "done": True,
                "eval_count": 3,
            },
        ]
        return httpx.Response(200, content="\n".join(json.dumps(row) for row in chunks))

    runtime.router.local = LocalOllamaProvider(
        runtime.settings, transport=httpx.MockTransport(transport)
    )
    with TestClient(create_app(runtime.settings, runtime=runtime)) as client:
        monkeypatch.setattr(
            "socket.socket.connect", lambda *args: pytest.fail("Unexpected network")
        )
        client.headers["Authorization"] = "Bearer " + runtime.settings.api_token.get_secret_value()
        run_id = start(client, conversation(client)).json()["id"]
        assert until(client, run_id)["result"]["content"] == "Hello, darling."
        stream = client.get(f"/runs/{run_id}/events").text
        assert stream.count("event: delta") == 2 and len(captured) == 2


def test_workspace_api_cannot_select_launch_or_external_paths(desktop, runtime, tmp_path):
    client, _ = desktop
    runtime.settings.workspaces = {"test": tmp_path}
    runtime.orchestrator.tools = build_tool_runtime(runtime.settings, runtime.engine)
    assert client.get("/workspaces").json()[0]["id"] == "test"
    assert (
        client.post("/workspaces/test/inspect", json={"tool": "open_application"}).status_code
        == 422
    )

    assert (
        client.post(
            "/workspaces/test/inspect", json={"tool": "list_workspace_files", "path": ".."}
        ).status_code
        == 422
    )
    assert (
        client.post("/workspaces/unapproved/inspect", json={"tool": "list_workspace_files"}).json()[
            "status"
        ]
        == "blocked"
    )


def test_memory_category_is_applied_before_ranking_and_limits(runtime):
    from vanessa.memory.records import MemoryDraft

    runtime.memories.add(
        MemoryDraft(
            content="My project desktop preference is useful.", category="project", importance=100
        )
    )
    personal = runtime.memories.add(
        MemoryDraft(
            content="My personal desktop preference is calm.", category="personal", importance=1
        )
    )
    matches = runtime.memories.search("desktop preference", category="personal", limit=1)
    assert [row.id for row in matches] == [personal.id]
    with pytest.raises(ValueError, match="category"):
        runtime.memories.search("desktop", category="unregistered")


@pytest.mark.parametrize("mode", ["cloud-metadata", "malformed-stream", "incomplete-stream"])
def test_desktop_stream_fails_closed_without_saving_private_prompts(runtime, monkeypatch, mode):
    captured = []

    def transport(request):
        assert request.url.host == "127.0.0.1"
        captured.append(request.url.path)
        if request.url.path == "/api/tags":
            model = {"name": runtime.settings.model, "size": 1234}
            if mode == "cloud-metadata":
                model["remote_host"] = "https://cloud.example.invalid"
            return httpx.Response(200, json={"models": [model]})
        if mode == "malformed-stream":
            return httpx.Response(200, content="not valid JSON\n")
        return httpx.Response(
            200,
            content=json.dumps(
                {
                    "model": runtime.settings.model,
                    "message": {"role": "assistant", "content": "provisional only"},
                    "done": False,
                }
            )
            + "\n",
        )

    runtime.router.local = LocalOllamaProvider(
        runtime.settings, transport=httpx.MockTransport(transport)
    )
    with TestClient(create_app(runtime.settings, runtime=runtime)) as client:
        monkeypatch.setattr(
            "socket.socket.connect", lambda *args: pytest.fail("Unexpected inference network")
        )
        client.headers["Authorization"] = "Bearer " + runtime.settings.api_token.get_secret_value()
        session = conversation(client)
        run_id = start(client, session, "private-prompt-sentinel").json()["id"]
        assert until(client, run_id)["status"] == "failed"
        assert runtime.store.export(session)["messages"] == []
        assert captured == (
            ["/api/tags"] if mode == "cloud-metadata" else ["/api/tags", "/api/chat"]
        )


def test_fast_direct_tool_receipts_survive_snapshot_and_reconnect(runtime):
    runtime.orchestrator.tools = build_tool_runtime(runtime.settings, runtime.engine)
    with TestClient(create_app(runtime.settings, runtime=runtime)) as client:
        client.headers["Authorization"] = "Bearer " + runtime.settings.api_token.get_secret_value()
        session = conversation(client)
        state = until(client, start(client, session, "What time is it?").json()["id"])
        [receipt] = state["tool_results"]
        assert receipt["tool"] == "get_current_datetime" and receipt["status"] == "success"
        assert receipt["permission"] == "READ" and receipt["decision"] == "read_allowed"
        assert state["tool_operation"]["tool"] == "get_current_datetime"
        assert client.get("/runs/" + state["id"]).json()["tool_results"] == state["tool_results"]
        assert client.app.state.telemetry is runtime.tools.telemetry

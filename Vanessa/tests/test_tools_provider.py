import json
import socket

import httpx

from vanessa.core.orchestrator import build_runtime
from vanessa.core.settings import Settings
from vanessa.providers.base import ChatMessage, ToolCall
from vanessa.providers.ollama import LocalOllamaProvider
from vanessa.tools.runtime import create_registry
from vanessa.tools.types import ToolEnvironment


def test_ollama_native_tool_call_and_tool_result_serialization():
    schemas = create_registry(5).schemas(
        {"get_current_datetime"},
        ToolEnvironment(),
    )

    def handler(request):
        if request.url.path == "/api/tags":
            return httpx.Response(
                200, json={"models": [{"name": "qwen3:4b-instruct", "size": 2500000000}]}
            )
        body = json.loads(request.content)
        assert body["tools"] == schemas
        assert body["messages"][-1]["role"] == "tool"
        assert body["messages"][-1]["tool_name"] == "get_current_datetime"
        assert body["messages"][-2]["tool_calls"][0]["function"]["arguments"] == {}
        return httpx.Response(
            200,
            json={
                "model": "qwen3:4b-instruct",
                "done": True,
                "message": {
                    "role": "assistant",
                    "content": "",
                    "tool_calls": [{"function": {"name": "get_current_datetime", "arguments": {}}}],
                },
            },
        )

    provider = LocalOllamaProvider(Settings(), transport=httpx.MockTransport(handler))
    try:
        completion = provider.complete(
            [
                ChatMessage("user", "What time is it?"),
                ChatMessage("assistant", "", (ToolCall("get_current_datetime", {}),)),
                ChatMessage("tool", '{"status":"success"}', tool_name="get_current_datetime"),
            ],
            tools=schemas,
        )
        assert completion.content == ""
        assert completion.tool_calls[0].name == "get_current_datetime"
    finally:
        provider.close()


def test_native_file_tool_loop_sends_private_results_only_to_loopback(tmp_path, monkeypatch):
    root = tmp_path / "approved"
    root.mkdir()
    (root / "note.txt").write_text("private-tool-result-sentinel", "utf-8")
    calls = []

    def no_socket(*args, **kwargs):
        raise AssertionError("Unexpected real socket connection")

    def handle(transport, request):
        assert request.url.host == "127.0.0.1" and request.url.scheme == "http"
        if request.url.path == "/api/tags":
            return httpx.Response(
                200, json={"models": [{"name": "qwen3:4b-instruct", "size": 2500000000}]}
            )
        body = json.loads(request.content)
        calls.append(body)
        if len(calls) == 1:
            return httpx.Response(
                200,
                json={
                    "model": "qwen3:4b-instruct",
                    "done": True,
                    "message": {
                        "role": "assistant",
                        "content": "",
                        "tool_calls": [
                            {
                                "function": {
                                    "name": "read_workspace_file",
                                    "arguments": {"workspace": "dev", "path": "note.txt"},
                                }
                            }
                        ],
                    },
                },
            )
        assert any(
            message["role"] == "tool" and "private-tool-result-sentinel" in message["content"]
            for message in body["messages"]
        )
        return httpx.Response(
            200,
            json={
                "model": "qwen3:4b-instruct",
                "done": True,
                "message": {"role": "assistant", "content": "Read the approved file."},
            },
        )

    monkeypatch.setattr(socket.socket, "connect", no_socket)
    monkeypatch.setattr(httpx.HTTPTransport, "handle_request", handle)
    monkeypatch.setenv("OPENAI_API_KEY", "unused-private-credential")
    monkeypatch.setenv("HTTPS_PROXY", "http://cloud.invalid")
    runtime = build_runtime(Settings(home=tmp_path, workspaces={"dev": root}))
    try:
        session = runtime.store.create()
        reply = runtime.orchestrator.chat(session.id, "Read note.txt in workspace dev.")
        assert "SUCCESS" in reply.content and "private-tool-result-sentinel" in reply.content
        assert len(calls) == 2
        history = json.dumps(runtime.tools.executor.audit.history())
        assert "private-tool-result-sentinel" not in history
        assert "unused-private-credential" not in history
        assert "note.txt" not in history
    finally:
        runtime.close()

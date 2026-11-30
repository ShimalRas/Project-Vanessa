import httpx
import pytest

from vanessa.core.errors import ConfigurationError, ProviderError
from vanessa.core.settings import Settings
from vanessa.providers.base import ChatMessage
from vanessa.providers.ollama import LocalOllamaProvider
from vanessa.providers.router import ModelRouter


def provider(handler):
    return LocalOllamaProvider(Settings(), transport=httpx.MockTransport(handler))


def test_ollama_request_and_usage():
    import json

    def handler(request):
        assert request.url.host == "127.0.0.1"
        if request.url.path == "/api/tags":
            return httpx.Response(
                200, json={"models": [{"name": "qwen3:4b-instruct", "size": 2500000000}]}
            )
        body = json.loads(request.content)
        assert body["model"] == "qwen3:4b-instruct"
        assert body["stream"] is False
        assert body["think"] is False
        assert body["messages"][0]["role"] == "system"
        return httpx.Response(
            200,
            json={
                "model": "qwen3:4b-instruct",
                "message": {"role": "assistant", "content": "Hello"},
                "done": True,
                "prompt_eval_count": 20,
                "eval_count": 3,
                "total_duration": 15000000,
            },
        )

    client = provider(handler)
    try:
        reply = client.complete([ChatMessage("system", "Be Vanessa")])
        assert reply.content == "Hello"
        assert reply.duration_ms == 15
        assert reply.input_tokens == 20
    finally:
        client.close()


@pytest.mark.parametrize(
    "response",
    [
        httpx.Response(200, text="not JSON"),
        httpx.Response(200, json={"error": "private server diagnostic"}),
        httpx.Response(
            200,
            json={
                "model": "m",
                "done": False,
                "message": {"role": "assistant", "content": "Partial"},
            },
        ),
        httpx.Response(
            200, json={"model": "m", "done": True, "message": {"role": "assistant", "content": " "}}
        ),
        httpx.Response(200, json=[]),
        httpx.Response(404, text="sensitive server body"),
        httpx.Response(500, text="sensitive server body"),
        httpx.Response(307, headers={"Location": "https://example.com"}),
    ],
)
def test_bad_responses_are_safe(response):
    def handler(request):
        if request.url.path == "/api/tags":
            return httpx.Response(
                200, json={"models": [{"name": "qwen3:4b-instruct", "size": 2500000000}]}
            )
        return response

    client = provider(handler)
    try:
        with pytest.raises(ProviderError) as caught:
            client.complete([ChatMessage("user", "Private input")])
        assert "sensitive" not in str(caught.value)
        assert "private server diagnostic" not in str(caught.value)
    finally:
        client.close()


@pytest.mark.parametrize("error", [httpx.ConnectError("private"), httpx.ReadTimeout("private")])
def test_connection_failure_and_timeout(error):
    def handler(request):
        raise error

    client = provider(handler)
    try:
        with pytest.raises(ProviderError):
            client.check()
    finally:
        client.close()


@pytest.mark.parametrize("models", [[], [{"name": "another-model"}], [{}], [None]])
def test_missing_or_malformed_models(models):
    client = provider(lambda request: httpx.Response(200, json={"models": models}))
    try:
        with pytest.raises(ProviderError):
            client.check()
    finally:
        client.close()


def test_cloud_route_is_rejected(runtime):
    router = ModelRouter(runtime.router.local)
    with pytest.raises(ConfigurationError):
        router.complete([ChatMessage("user", "Private content")], route="cloud")
    assert runtime.router.local.calls == []

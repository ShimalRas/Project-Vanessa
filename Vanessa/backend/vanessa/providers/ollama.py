import json
import time
from typing import Any

import httpx
from pydantic import BaseModel, ConfigDict, Field, ValidationError

from vanessa.core.budget import PROFILES
from vanessa.core.control import check_cancelled, current_control, emit_event
from vanessa.core.errors import ProviderError
from vanessa.core.settings import Settings
from vanessa.providers.base import ChatMessage, Completion, ToolCall


class _Function(BaseModel):
    name: str = Field(min_length=1, max_length=100)
    arguments: Any = Field(default_factory=dict)


class _ToolCall(BaseModel):
    function: _Function


class _ReplyMessage(BaseModel):
    role: str
    content: str = ""
    tool_calls: list[_ToolCall] = Field(default_factory=list, max_length=16)


class _Reply(BaseModel):
    model_config = ConfigDict(strict=True)
    model: str
    message: _ReplyMessage
    done: bool
    prompt_eval_count: int = Field(default=0, ge=0)
    eval_count: int = Field(default=0, ge=0)
    total_duration: int = Field(default=0, ge=0)
    eval_duration: int = Field(default=0, ge=0)


class _InstalledModel(BaseModel):
    model_config = ConfigDict(strict=True)
    name: str
    size: int = Field(ge=0)
    remote_model: str = ""
    remote_host: str = ""


class _ModelList(BaseModel):
    models: list[_InstalledModel]


class LocalOllamaProvider:
    """Loopback-only HTTP client; ignores proxies and never follows redirects."""

    def __init__(self, settings: Settings, transport: httpx.BaseTransport | None = None):
        self.settings = settings
        self.client = httpx.Client(
            base_url=settings.ollama_url,
            timeout=httpx.Timeout(settings.request_timeout, connect=5),
            trust_env=False,
            follow_redirects=False,
            transport=transport,
        )

    def _request(self, method: str, path: str, **kwargs) -> dict:
        try:
            response = self.client.request(method, path, **kwargs)
            if response.status_code == 404:
                raise ProviderError(
                    f"Ollama endpoint or model unavailable. Run 'ollama list' and check "
                    f"VANESSA_MODEL (currently {self.settings.model})."
                )
            if not response.is_success:
                raise ProviderError(f"Ollama returned HTTP {response.status_code}; check its logs.")
            payload = response.json()
            if not isinstance(payload, dict) or "error" in payload:
                raise ProviderError("Ollama returned an invalid response; check its logs.")
            return payload
        except httpx.TimeoutException as exc:
            raise ProviderError(
                "Ollama timed out. Retry or increase VANESSA_REQUEST_TIMEOUT. Turn was not saved."
            ) from exc
        except httpx.RequestError as exc:
            raise ProviderError(
                "Cannot reach local Ollama. Start Ollama and check VANESSA_OLLAMA_URL."
            ) from exc
        except ValueError as exc:
            raise ProviderError("Ollama returned malformed JSON.") from exc

    def installed_models(self, *, timeout: float | None = None) -> list[dict]:
        options = {"timeout": httpx.Timeout(timeout, connect=min(5, timeout))} if timeout else {}
        payload = self._request("GET", "/api/tags", **options)
        try:
            entries = _ModelList.model_validate(payload).models
        except ValidationError as exc:
            raise ProviderError("Ollama returned an invalid model list.") from exc
        return [
            {
                "name": entry.name,
                "size": entry.size,
                "local": not (
                    entry.remote_model
                    or entry.remote_host
                    or entry.size == 0
                    or entry.name.lower().endswith(("-cloud", ":cloud"))
                    or entry.name.lower().rsplit(":", 1)[0].endswith("-cloud")
                ),
            }
            for entry in entries
        ]

    def check(self, *, timeout: float | None = None) -> list[str]:
        entries = self.installed_models(timeout=timeout if timeout is not None else 5)
        models = [entry["name"] for entry in entries]
        if self.settings.model not in models:
            raise ProviderError(
                f"Configured model '{self.settings.model}' is not installed. "
                "Run 'ollama list' and set VANESSA_MODEL to an installed name."
            )
        if not next(entry for entry in entries if entry["name"] == self.settings.model)["local"]:
            raise ProviderError(
                "LOCAL-ONLY mode: cloud-backed Ollama models are blocked. Choose an "
                "installed local model such as qwen3:4b-instruct."
            )
        return models

    def complete(
        self,
        messages: list[ChatMessage],
        *,
        tools: list[dict] | None = None,
        timeout: float | None = None,
    ) -> Completion:
        check_cancelled()
        # Check for missing/remote model metadata before transmitting any prompt.
        # Recheck each turn so changing a model tag cannot bypass a startup check.
        started = time.perf_counter()
        self.check(timeout=timeout)
        if timeout is not None:
            timeout -= time.perf_counter() - started
            if timeout <= 0:
                raise ProviderError("The local model request exhausted its time budget.")
        body = {
            "model": self.settings.model,
            "messages": [message.ollama_message() for message in messages],
            "stream": current_control() is not None,
            "think": False,
            "truncate": False,
            "shift": False,
            "keep_alive": self.settings.keep_alive_seconds,
            "options": {
                "temperature": self.settings.temperature,
                "num_ctx": self.settings.num_ctx,
                "num_predict": self.settings.num_predict,
            },
        }
        if tools:
            body["tools"] = tools
        request_options = (
            {"timeout": httpx.Timeout(timeout, connect=min(5, timeout))} if timeout else {}
        )
        check_cancelled()
        emit_event("inference_started", {})
        if current_control():
            payload = self._stream(body, request_options, publish=not tools, started=started)
        else:
            payload = self._request("POST", "/api/chat", json=body, **request_options)
        check_cancelled()
        try:
            reply = _Reply.model_validate(payload)
            if (
                not reply.done
                or reply.message.role != "assistant"
                or (not reply.message.content.strip() and not reply.message.tool_calls)
            ):
                raise ValueError
        except (ValidationError, ValueError) as exc:
            raise ProviderError(
                "Ollama returned an incomplete or invalid assistant response."
            ) from exc
        emit_event(
            "inference_metrics",
            {
                "model": reply.model,
                "wall_ms": round((time.perf_counter() - started) * 1000, 2),
                "ttft_ms": payload.get("_ttft_ms"),
                "load_ms": payload["load_duration"] / 1_000_000
                if isinstance(payload.get("load_duration"), (int, float))
                else None,
                "prompt_eval_ms": payload["prompt_eval_duration"] / 1_000_000
                if isinstance(payload.get("prompt_eval_duration"), (int, float))
                else None,
                "context_length": self.settings.num_ctx,
                "keep_alive_seconds": self.settings.keep_alive_seconds,
                "profile": next(
                    (
                        name
                        for name, context in PROFILES.items()
                        if context == self.settings.num_ctx
                    ),
                    "custom",
                ),
                "context_budget": getattr(current_control(), "context_budget", None),
                "input_tokens": reply.prompt_eval_count,
                "output_tokens": reply.eval_count,
                "duration_ms": reply.total_duration // 1_000_000,
                "generation_ms": reply.eval_duration // 1_000_000 if reply.eval_duration else None,
            },
        )
        return Completion(
            content=reply.message.content.strip(),
            model=reply.model,
            input_tokens=reply.prompt_eval_count,
            output_tokens=reply.eval_count,
            duration_ms=reply.total_duration // 1_000_000,
            tool_calls=tuple(
                ToolCall(call.function.name, call.function.arguments)
                for call in reply.message.tool_calls
            ),
        )

    def _stream(
        self, body: dict, options: dict, *, publish: bool, started: float | None = None
    ) -> dict:
        control = current_control()
        started = started if started is not None else time.perf_counter()
        first_token = None
        transport_timeout = options.get("timeout")
        deadline = time.monotonic() + (
            transport_timeout.read if transport_timeout else self.settings.request_timeout
        )
        content, calls, final = [], [], None
        size = 0
        try:
            with self.client.stream("POST", "/api/chat", json=body, **options) as response:
                if not response.is_success:
                    raise ProviderError(f"Ollama returned HTTP {response.status_code}.")
                with control.lock:
                    control.abort = response.close
                    control.check()
                try:
                    for line in response.iter_lines():
                        control.check()
                        if time.monotonic() >= deadline:
                            raise ProviderError(
                                "Local model stream exceeded its request time budget."
                            )
                        if not line:
                            continue
                        if len(line) > 262144:
                            raise ValueError
                        chunk = json.loads(line)
                        if not isinstance(chunk, dict) or "error" in chunk:
                            raise ValueError
                        message = _ReplyMessage.model_validate(chunk.get("message", {}))
                        if message.role != "assistant":
                            raise ValueError
                        size += len(message.content)
                        if size > 262144:
                            raise ValueError
                        if first_token is None and (message.content or message.tool_calls):
                            first_token = round((time.perf_counter() - started) * 1000, 2)
                        content.append(message.content)
                        calls.extend(call.model_dump() for call in message.tool_calls)
                        if len(calls) > 16:
                            raise ValueError
                        if publish and message.content:
                            emit_event("delta", {"text": message.content})
                        if chunk.get("done") is True:
                            final = chunk
                            break
                finally:
                    with control.lock:
                        control.abort = None
            if final is None:
                raise ValueError
            final["_ttft_ms"] = first_token
            final["message"] = {
                "role": "assistant",
                "content": "".join(content),
                "tool_calls": calls,
            }
            return final
        except (httpx.HTTPError, OSError, ValueError) as exc:
            check_cancelled()
            raise ProviderError(
                "Local Ollama stream interrupted or invalid; turn was not saved."
            ) from exc

    def residency(self):
        payload = self._request("GET", "/api/ps", timeout=5)
        if not isinstance(payload.get("models"), list):
            raise ProviderError("Ollama returned an invalid residency response.")
        return payload["models"]

    def set_residency(self, loaded: bool):
        self.check(timeout=5)
        return self._request(
            "POST",
            "/api/generate",
            json={
                "model": self.settings.model,
                "prompt": "",
                "stream": False,
                "keep_alive": self.settings.keep_alive_seconds if loaded else 0,
                "options": {"num_ctx": self.settings.num_ctx},
            },
            timeout=self.settings.request_timeout,
        )

    def close(self) -> None:
        self.client.close()

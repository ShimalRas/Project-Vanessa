from dataclasses import dataclass
from typing import Any, Literal, Protocol


@dataclass(frozen=True)
class ToolCall:
    name: str
    arguments: Any


@dataclass(frozen=True)
class ChatMessage:
    role: Literal["system", "user", "assistant", "tool"]
    content: str
    tool_calls: tuple[ToolCall, ...] = ()
    tool_name: str | None = None

    def ollama_message(self) -> dict:
        message = {"role": self.role, "content": self.content}
        if self.tool_calls:
            message["tool_calls"] = [
                {"type": "function", "function": {"name": call.name, "arguments": call.arguments}}
                for call in self.tool_calls
            ]
        if self.tool_name:
            message["tool_name"] = self.tool_name
        return message


@dataclass(frozen=True)
class Completion:
    content: str
    model: str
    input_tokens: int = 0
    output_tokens: int = 0
    duration_ms: int = 0
    tool_calls: tuple[ToolCall, ...] = ()


class ModelProvider(Protocol):
    def check(self) -> list[str]: ...
    def complete(
        self,
        messages: list[ChatMessage],
        *,
        tools: list[dict] | None = None,
        timeout: float | None = None,
    ) -> Completion: ...
    def close(self) -> None: ...

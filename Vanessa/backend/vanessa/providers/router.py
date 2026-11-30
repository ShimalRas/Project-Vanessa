from vanessa.core.errors import ConfigurationError
from vanessa.providers.base import ChatMessage, Completion, ModelProvider


class ModelRouter:
    """Initial releases expose only local inference, with no fallback on failure."""

    def __init__(self, local: ModelProvider):
        self.local = local

    def complete(
        self,
        messages: list[ChatMessage],
        *,
        route: str = "local",
        tools: list[dict] | None = None,
        timeout: float | None = None,
    ) -> Completion:
        if route != "local":
            raise ConfigurationError("LOCAL-ONLY mode: cloud inference and fallback are disabled.")
        options = {}
        if tools:
            options["tools"] = tools
        if timeout is not None:
            options["timeout"] = timeout
        return self.local.complete(messages, **options)

    def check(self) -> list[str]:
        return self.local.check()

    def close(self) -> None:
        self.local.close()

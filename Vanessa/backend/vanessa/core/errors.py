"""Errors safe to display without leaking request contents or credentials."""


class VanessaError(Exception):
    pass


class ConfigurationError(VanessaError):
    pass


class ProviderError(VanessaError):
    pass


class NotFoundError(VanessaError):
    pass


class ConversationConflict(VanessaError):
    pass


class MemoryUnavailableError(VanessaError):
    pass


class ToolTurnError(VanessaError):
    pass

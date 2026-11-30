from __future__ import annotations

import json
from typing import TYPE_CHECKING

if TYPE_CHECKING:
    from collections.abc import Callable

    from vanessa.core.orchestrator import Runtime


def show_tool_command(
    runtime: Runtime, command: str, emit: Callable[[str], None], *, as_json=False
) -> bool:
    if command not in {"tools", "permissions", "tool-history", "workspaces"}:
        return False
    tools = runtime.tools
    if tools is None:
        emit("Tool runtime is unavailable.")
        return True
    environment = tools.executor.environment
    if command == "tools":
        if as_json:
            names = {definition.name for definition in tools.registry.definitions()}
            emit(json.dumps(tools.registry.schemas(names, environment), indent=2))
        else:
            for definition in tools.registry.definitions():
                emit(
                    f"{definition.name} [{definition.permission}] "
                    f"timeout={definition.timeout_seconds}s\n  {definition.description}"
                )
    elif command == "permissions":
        emit(
            f"Tools enabled: {runtime.settings.tools_enabled}\n"
            "READ: scoped date/file/Git inspection; no writes.\n"
            "CONFIRM: allowlisted applications; explicit launch request or one-call confirmation.\n"
            "BLOCKED: unknown tools, deletion, arbitrary shell/code, installation, scope escapes.\n"
            "Application IDs: "
            f"{', '.join(environment.applications) or '(none installed/configured)'}\n"
            f"Limits: {runtime.settings.tool_max_iterations} iterations, "
            f"{runtime.settings.tool_max_calls} calls, "
            f"{runtime.settings.tool_request_timeout_seconds}s request budget."
        )
    elif command == "workspaces":
        for name, root in environment.workspaces.items():
            emit(f"{name}: {root}")
        if not environment.workspaces:
            emit("No approved workspaces. Configure named roots in settings.yaml.")
        emit("Links, secrets, databases, and private/internal directories are excluded.")
    else:
        emit(json.dumps(tools.executor.audit.history(), ensure_ascii=False, indent=2))
    return True

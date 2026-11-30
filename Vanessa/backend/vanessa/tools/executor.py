import json
import subprocess
import sys
import time
from dataclasses import asdict
from uuid import uuid4

from pydantic import ValidationError
from sqlalchemy.exc import SQLAlchemyError

from vanessa.core.control import check_cancelled, current_control, emit_event
from vanessa.tools.audit import AuditStore
from vanessa.tools.builtin import clean_environment
from vanessa.tools.permissions import ApprovalCallback, permission_decision
from vanessa.tools.registry import ToolDefinition, ToolRegistry
from vanessa.tools.types import PermissionTier, ToolEnvironment, ToolFault, ToolResult
from vanessa.tools.workspaces import workspace_path


class ProcessRunner:
    def run(
        self, definition: ToolDefinition, arguments, environment: ToolEnvironment, deadline: float
    ) -> ToolResult:
        job = {
            "tool": definition.name,
            "input_module": definition.input_model.__module__,
            "input_name": definition.input_model.__name__,
            "handler_module": definition.handler.__module__,
            "handler_name": definition.handler.__name__,
            "arguments": arguments.model_dump(),
            "environment": asdict(environment),
            "deadline": deadline,
        }
        try:
            response = subprocess.run(
                [sys.executable, "-I", "-B", "-m", "vanessa.tools.worker"],
                input=json.dumps(job).encode("utf-8"),
                stdout=subprocess.PIPE,
                stderr=subprocess.DEVNULL,
                shell=False,
                env=clean_environment(),
                timeout=max(0.01, deadline - time.monotonic()),
                creationflags=getattr(subprocess, "CREATE_NO_WINDOW", 0),
            )
            if (
                response.returncode
                or len(response.stdout) > environment.max_output_chars * 4 + 1024
            ):
                raise ValueError
            result = ToolResult.model_validate_json(response.stdout)
            if result.tool != definition.name:
                raise ValueError
            return result
        except subprocess.TimeoutExpired:
            if definition.permission == PermissionTier.CONFIRM:
                return ToolResult(
                    tool=definition.name,
                    status="unknown",
                    error_code="launch_outcome_unknown",
                    message="Launch outcome is unknown after timeout; "
                    "inspect the application before retrying.",
                )
            return ToolResult(
                tool=definition.name,
                status="timed_out",
                error_code="timeout",
                message="Tool worker exceeded its time limit and was terminated.",
            )
        except (OSError, ValueError):
            if definition.permission == PermissionTier.CONFIRM:
                return ToolResult(
                    tool=definition.name,
                    status="unknown",
                    error_code="execution_outcome_unknown",
                    message="The worker outcome is unknown. "
                    "Inspect the application and audit before retrying.",
                )
            return ToolResult(
                tool=definition.name,
                status="failed",
                error_code="execution_error",
                message="The isolated tool worker failed.",
            )


def _arguments(value) -> dict:
    if isinstance(value, str):

        def unique(pairs):
            result = {}
            for key, item in pairs:
                if key in result:
                    raise ValueError
                result[key] = item
            return result

        value = json.loads(value, object_pairs_hook=unique)
    if not isinstance(value, dict) or len(json.dumps(value)) > 16384:
        raise ValueError
    return value


class ToolExecutor:
    def __init__(
        self,
        registry: ToolRegistry,
        environment: ToolEnvironment,
        audit: AuditStore,
        *,
        enabled: bool = True,
        runner=None,
    ):
        self.registry, self.environment, self.audit = registry, environment, audit
        self.enabled, self.runner = enabled, runner or ProcessRunner()

    def call_key(self, name: str, raw_arguments) -> str:
        """Canonicalize valid JSON-string/object calls before duplicate suppression."""
        definition = self.registry.get(name)
        try:
            value = definition.input_model.model_validate(_arguments(raw_arguments)).model_dump()
        except (AttributeError, ValueError, TypeError):
            value = raw_arguments
        return json.dumps([name, value], sort_keys=True, default=str)

    def execute(
        self,
        name: str,
        raw_arguments,
        *,
        user_text: str = "",
        approve: ApprovalCallback | None = None,
        request_id: str | None = None,
        conversation_id: str | None = None,
        allowed_names: set[str] | None = None,
        duplicate: bool = False,
        request_deadline: float | None = None,
    ) -> ToolResult:
        check_cancelled()
        started = time.monotonic()
        definition = self.registry.get(name)
        tool_id = name if definition else "unregistered"
        tier = definition.permission if definition else PermissionTier.BLOCKED
        arguments = None
        decision, result = "blocked", None
        if definition is None:
            result = ToolResult(
                tool=tool_id,
                status="blocked",
                error_code="unsupported_tool",
                message="No authorized tool exists for that operation; nothing was attempted.",
            )
        else:
            try:
                arguments = definition.input_model.model_validate(_arguments(raw_arguments))
                if hasattr(arguments, "workspace"):
                    workspace, _, _ = workspace_path(
                        self.environment, arguments.workspace, arguments.path
                    )
                    arguments = arguments.model_copy(update={"workspace": workspace})
                if (
                    name in {"open_application", "check_application_running"}
                    and arguments.application not in self.environment.applications
                ):
                    raise ToolFault(
                        "application_not_allowed", "That application is not allowlisted."
                    )
                if name in {"open_browser", "open_website", "web_search"}:
                    from vanessa.tools.urls import approved_browser, destination_url

                    approved_browser(arguments.browser, self.environment)
                    if name == "open_website":
                        destination_url(arguments.destination, self.environment)
                    elif name == "web_search" and any(ord(c) < 32 for c in arguments.query):
                        raise ToolFault(
                            "invalid_query", "Search queries cannot contain control characters."
                        )
                if name == "create_task":
                    import re
                    from uuid import UUID

                    from vanessa.core.continuity import workflow_grant
                    from vanessa.core.errors import NotFoundError
                    from vanessa.hub.store import HubStore

                    grant = workflow_grant()
                    workflow_authorized = bool(
                        grant
                        and grant.conversation_id == conversation_id
                        and grant.arguments == arguments.model_dump()
                        and grant.data.get("explicit_task_request")
                    )
                    if not workflow_authorized and (
                        not re.search(r"\b(?:add|create)\b.*\btask\b", user_text, re.I)
                        or arguments.title.casefold() not in user_text.casefold()
                    ):
                        raise ToolFault(
                            "explicit_task_required",
                            "Ask for a specific task title and project before creating a task.",
                        )
                    try:
                        HubStore(self.audit.engine).get("projects", str(UUID(arguments.project_id)))
                    except (NotFoundError, ValueError):
                        raise ToolFault(
                            "project_unavailable",
                            "Choose an existing project before creating a task.",
                        ) from None
                if name == "save_memory":
                    from vanessa.memory.extraction import explicit_memory

                    draft = explicit_memory(user_text)
                    if not draft or draft.content != arguments.content:
                        raise ToolFault(
                            "explicit_memory_required",
                            "Only exact information explicitly requested by the current user "
                            "can be saved.",
                        )
            except (ValidationError, ValueError, TypeError):
                decision = "invalid_arguments"
                result = ToolResult(
                    tool=name,
                    status="not_attempted",
                    error_code="invalid_arguments",
                    message="Tool arguments are malformed or violate the input schema.",
                )
            except (ToolFault, OSError) as exc:
                result = ToolResult(
                    tool=name,
                    status="blocked",
                    error_code=exc.code if isinstance(exc, ToolFault) else "path_unavailable",
                    message=exc.message
                    if isinstance(exc, ToolFault)
                    else "Approved path is unavailable.",
                )
        if result is None:
            if not self.enabled or (allowed_names is not None and name not in allowed_names):
                decision = "disabled"
                result = ToolResult(
                    tool=name,
                    status="not_attempted",
                    error_code="tool_unavailable",
                    message="This tool is not enabled for the current request.",
                )
            elif duplicate:
                decision = "duplicate"
                result = ToolResult(
                    tool=name,
                    status="not_attempted",
                    error_code="duplicate_call",
                    message="This identical tool call was already handled in this request.",
                )
            else:
                emit_event("tool_selected", {"tool": name, "permission": str(tier)})
                decision = permission_decision(
                    tier,
                    name,
                    arguments.model_dump(),
                    user_text,
                    approve,
                    definition.description,
                    automatic_tools=self.environment.automatic_tools,
                    environment=self.environment,
                )
                if decision in {"blocked", "denied", "needs_confirmation"}:
                    result = ToolResult(
                        tool=name,
                        status=decision,
                        error_code=decision,
                        message={
                            "blocked": "This tool is blocked; nothing was attempted.",
                            "denied": "Permission was denied; nothing was attempted.",
                            "needs_confirmation": "Confirmation required; nothing was attempted.",
                        }[decision],
                    )
        emit_event(
            "tool_permission", {"tool": tool_id, "permission": str(tier), "decision": decision}
        )
        try:
            audit_arguments = arguments.model_dump() if arguments else {}
            for key, approved in (
                ("workspace", self.environment.workspaces),
                ("application", self.environment.applications),
            ):
                if (
                    key in audit_arguments
                    and audit_arguments[key] is not None
                    and audit_arguments[key] not in approved
                ):
                    audit_arguments[key] = "[unapproved]"
            audit_id = self.audit.start(
                tool_id,
                audit_arguments,
                str(tier),
                decision,
                request_id or str(uuid4()),
                conversation_id,
            )
        except SQLAlchemyError:
            result = ToolResult(
                tool=tool_id,
                status="not_attempted",
                error_code="audit_unavailable",
                message="Audit storage is unavailable; no tool was executed.",
                permission=str(tier),
                decision=decision,
            )
            emit_event("tool_result", result.model_dump())
            return result
        if result is None and current_control() and current_control().cancelled.is_set():
            result = ToolResult(
                tool=name,
                status="not_attempted",
                error_code="cancelled",
                message="Cancelled before execution; nothing was attempted.",
            )
        if result is None:
            deadline = time.monotonic() + definition.timeout_seconds
            if request_deadline is not None:
                deadline = min(deadline, request_deadline)
            try:
                if deadline <= time.monotonic():
                    result = ToolResult(
                        tool=name,
                        status="not_attempted",
                        error_code="request_timeout",
                        message="Request execution budget expired; nothing was attempted.",
                    )
                else:
                    if name == "create_task":
                        from vanessa.core.continuity import ContinuityStore, workflow_grant

                        if grant := workflow_grant():
                            ContinuityStore(self.audit.engine).claim(grant)
                    emit_event("tool_started", {"tool": name})
                    result = self.runner.run(definition, arguments, self.environment, deadline)
            except ToolFault as exc:
                result = ToolResult(
                    tool=name,
                    status="timed_out" if exc.code == "timeout" else "failed",
                    error_code=exc.code,
                    message=exc.message,
                )
            except Exception:
                consequential = tier == PermissionTier.CONFIRM
                result = ToolResult(
                    tool=name,
                    status="unknown" if consequential else "failed",
                    error_code="execution_outcome_unknown" if consequential else "execution_error",
                    message="Tool outcome is unverified. "
                    "Inspect the application, Hub records and audit before retrying.",
                )
        result.duration_ms = max(0, int((time.monotonic() - started) * 1000))
        result.audit_id = audit_id
        result.permission, result.decision = str(tier), decision
        try:
            self.audit.finish(audit_id, result)
        except SQLAlchemyError:
            result = ToolResult(
                tool=tool_id,
                status="unknown",
                error_code="audit_completion_failed",
                message="Tool outcome could not be committed to the audit. "
                "Do not blindly retry a launch.",
                audit_id=audit_id,
                duration_ms=result.duration_ms,
                permission=str(tier),
                decision=decision,
            )
            emit_event("tool_result", result.model_dump())
            return result
        emit_event("tool_result", result.model_dump())
        return result

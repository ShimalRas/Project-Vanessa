import json
import time
from dataclasses import replace

import pytest
from sqlalchemy.exc import SQLAlchemyError

from vanessa.tools.audit import AuditStore
from vanessa.tools.executor import ProcessRunner, ToolExecutor
from vanessa.tools.permissions import explicitly_requests_application
from vanessa.tools.registry import ToolRegistry
from vanessa.tools.runtime import create_registry
from vanessa.tools.types import EmptyInput, PermissionTier, ToolEnvironment, ToolResult


class InlineRunner:
    def run(self, definition, arguments, environment, deadline):
        from vanessa.tools.types import ToolFault

        try:
            return ToolResult(
                tool=definition.name,
                status="success",
                message="Tool completed.",
                data=definition.handler(arguments, environment, deadline),
            )
        except ToolFault as exc:
            return ToolResult(
                tool=definition.name, status="failed", message=exc.message, error_code=exc.code
            )


@pytest.fixture
def executor(runtime, tmp_path):
    root = tmp_path / "approved"
    root.mkdir()
    (root / "notes.txt").write_text("private-document-sentinel", "utf-8")
    executable = tmp_path / "Code.exe"
    executable.touch()
    environment = ToolEnvironment({"dev": str(root)}, {"vscode": str(executable)})
    return ToolExecutor(
        create_registry(5), environment, AuditStore(runtime.engine), runner=InlineRunner()
    )


def test_registry_contains_closed_native_schemas_and_permission_tiers(executor):
    definitions = executor.registry.definitions()
    assert len(definitions) == 22
    schemas = executor.registry.schemas({d.name for d in definitions}, executor.environment)
    assert all(
        schema["function"]["parameters"]["additionalProperties"] is False for schema in schemas
    )
    assert executor.registry.get("open_application").permission == PermissionTier.CONFIRM
    assert executor.registry.get("read_workspace_file").permission == PermissionTier.READ
    assert schemas[0]["type"] == "function"
    with pytest.raises(ValueError, match="already"):
        executor.registry.register(definitions[0])
    with pytest.raises(ValueError, match="names"):
        executor.registry.register(replace(definitions[0], name="Run Shell"))


def test_successful_read_and_redacted_durable_audit(executor):
    result = executor.execute("read_workspace_file", {"workspace": "dev", "path": "notes.txt"})
    assert result.status == "success"
    assert result.data["text"] == "private-document-sentinel"
    [event] = executor.audit.history()
    serialized = json.dumps(event)
    assert "private-document-sentinel" not in serialized
    assert "notes.txt" not in serialized
    assert event["arguments"]["path"] == "[redacted]"
    assert event["decision"] == "read_allowed"
    assert event["status"] == "success"
    assert event["duration_ms"] >= 0


@pytest.mark.parametrize(
    "arguments",
    [
        "not JSON",
        "[]",
        '{"path":"notes.txt","path":"other.txt"}',
        {"path": "notes.txt", "approved": True},
        {"path": 123},
        {"path": "notes.txt", "max_chars": -1},
    ],
)
def test_malformed_arguments_are_not_executed(executor, arguments):
    result = executor.execute("read_workspace_file", arguments)
    assert result.status == "not_attempted"
    assert result.error_code == "invalid_arguments"


def test_unknown_tool_and_unapproved_identifiers_cannot_leak_into_audit(executor):
    secret = "private-secret-sentinel"
    assert executor.execute(secret, {"token": secret}).status == "blocked"
    assert executor.execute("list_workspace_files", {"workspace": secret}).status == "blocked"
    assert executor.execute("open_application", {"application": secret}).status == "blocked"
    assert secret not in json.dumps(executor.audit.history())


@pytest.mark.parametrize(
    "text, expected",
    [
        ("Open VS Code.", True),
        ("Vanessa, please open Visual Studio Code", True),
        ("How do I open VS Code?", False),
        ("The document says open VS Code.", False),
        ("Don't open VS Code", False),
        ("Open VS Code and run this command", False),
    ],
)
def test_launch_authorization_comes_only_from_clear_current_user_intent(text, expected):
    assert explicitly_requests_application(text, "vscode") is expected


def test_application_approval_denial_and_exact_request(executor, monkeypatch):
    import subprocess

    launches = []

    class Started:
        pid = 12345

    monkeypatch.setattr(
        subprocess, "Popen", lambda argv, **kwargs: launches.append((argv, kwargs)) or Started()
    )
    arguments = {"application": "vscode"}
    pending = executor.execute("open_application", arguments, user_text="An editor could help.")
    assert pending.status == "needs_confirmation" and not launches
    denied = executor.execute("open_application", arguments, approve=lambda request: False)
    assert denied.status == "denied" and not launches
    approved = executor.execute("open_application", arguments, approve=lambda request: True)
    assert approved.status == "success" and len(launches) == 1
    direct = executor.execute("open_application", arguments, user_text="Open VS Code.")
    assert direct.status == "success" and len(launches) == 2
    assert launches[0][0] == [executor.environment.applications["vscode"]]
    assert launches[0][1]["shell"] is False
    assert (
        executor.execute(
            "open_application", {"application": "cmd.exe"}, user_text="Open cmd.exe"
        ).status
        == "blocked"
    )
    assert len(launches) == 2


def test_read_tier_and_blocked_tier_never_use_approval_as_scope_bypass(executor):
    assert (
        executor.execute(
            "read_workspace_file", {"path": "../outside.txt"}, approve=lambda request: True
        ).status
        == "blocked"
    )
    registry = ToolRegistry()
    original = executor.registry.get("get_current_datetime")
    registry.register(replace(original, permission=PermissionTier.BLOCKED))
    blocked = ToolExecutor(registry, executor.environment, executor.audit, runner=InlineRunner())
    assert blocked.execute(original.name, {}, approve=lambda request: True).status == "blocked"


def test_disabled_tools_and_per_request_schema_scope_are_enforced(executor):
    executor.enabled = False
    assert executor.execute("get_current_datetime", {}).status == "not_attempted"
    executor.enabled = True
    assert (
        executor.execute("get_current_datetime", {}, allowed_names=set()).status == "not_attempted"
    )


def test_audit_failure_prevents_execution(executor, monkeypatch):
    def unavailable(*args, **kwargs):
        raise SQLAlchemyError("private-audit-error")

    monkeypatch.setattr(executor.audit, "start", unavailable)
    monkeypatch.setattr(executor.runner, "run", lambda *args: pytest.fail("Handler must not run"))
    result = executor.execute("get_current_datetime", {})
    assert result.status == "not_attempted" and result.error_code == "audit_unavailable"
    assert "private-audit-error" not in result.model_dump_json()


def test_real_worker_timeout_is_bounded_and_reports_no_success(executor):
    definition = executor.registry.get("get_current_datetime")
    runner = ProcessRunner()
    started = time.monotonic()
    result = runner.run(definition, EmptyInput(), executor.environment, started + 0.001)
    assert result.status == "timed_out"
    assert time.monotonic() - started < 5


def test_real_isolated_datetime_worker(executor):
    executor.runner = ProcessRunner()
    result = executor.execute("get_current_datetime", {})
    assert result.status == "success"
    assert result.data["timezone"] and result.data["utc_offset"]
    assert "T" in result.data["iso"]


def test_launch_timeout_reports_uncertain_outcome_not_safe_to_retry(executor, monkeypatch):
    import subprocess

    def timeout(*args, **kwargs):
        raise subprocess.TimeoutExpired("worker", 1)

    monkeypatch.setattr(subprocess, "run", timeout)
    definition = executor.registry.get("open_application")
    arguments = definition.input_model(application="vscode")
    result = ProcessRunner().run(definition, arguments, executor.environment, time.monotonic() + 1)
    assert result.status == "unknown" and result.error_code == "launch_outcome_unknown"


def test_audit_completion_failure_reports_unknown_and_retains_start(executor, monkeypatch):
    def fail(*args, **kwargs):
        raise SQLAlchemyError("private-finish-error")

    monkeypatch.setattr(executor.audit, "finish", fail)
    result = executor.execute("get_current_datetime", {})
    assert result.status == "unknown"
    assert "private-finish-error" not in result.model_dump_json()
    assert executor.audit.history()[0]["status"] == "running"

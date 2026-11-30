import json
import time
from dataclasses import replace
from unittest.mock import Mock
from uuid import uuid4

import pytest

from vanessa.core.control import RequestControl, request_scope
from vanessa.hub.store import HubStore
from vanessa.tools.audit import AuditStore
from vanessa.tools.executor import ToolExecutor
from vanessa.tools.intent import route
from vanessa.tools.runtime import build_tool_runtime, create_registry
from vanessa.tools.types import ToolEnvironment, ToolFault, ToolResult
from vanessa.tools.urls import ALIASES, validate_url


@pytest.fixture
def computer(runtime, tmp_path):
    root = tmp_path / "approved"
    root.mkdir()
    (root / "notes.txt").write_text("hello", encoding="utf-8")
    app = tmp_path / "Code.exe"
    app.touch()
    env = ToolEnvironment(
        workspaces={"project": str(root)},
        applications={"vscode": str(app)},
        browsers={"edge": str(app)},
        website_aliases=ALIASES,
        allow_default_browser=True,
        default_browser="edge",
    )
    runner = Mock()
    runner.run.side_effect = lambda d, a, e, t: ToolResult(
        tool=d.name,
        status="success",
        message="Test runner accepted operation.",
        data={"launch_accepted": True},
    )
    return ToolExecutor(create_registry(5), env, AuditStore(runtime.engine), runner=runner)


@pytest.mark.parametrize(
    "text,tool,arguments",
    [
        (
            "Vanessa, open YouTube in Microsoft Edge, darling.",
            "open_website",
            {"destination": "YouTube", "browser": "edge"},
        ),
        (
            "Could you open up YouTube in Microsoft Edge, darling?",
            "open_website",
            {"destination": "YouTube", "browser": "edge"},
        ),
        ("Sweetheart, open VS Code.", "open_application", {"application": "vscode"}),
        ("Mommy, launch VS Code, love.", "open_application", {"application": "vscode"}),
        ("What is my current CPU and RAM usage?", "get_resource_usage", {}),
        (
            "Open my approved project directory.",
            "open_approved_folder",
            {"workspace": "project", "path": "."},
        ),
        ("What tools can you actually use?", "capabilities", {}),
    ],
)
def test_natural_direct_routes(computer, text, tool, arguments):
    result = route(text, computer.environment)
    assert result.tool == tool
    assert result.arguments == arguments


@pytest.mark.parametrize(
    "text",
    [
        "Don't open YouTube.",
        "Do not open YouTube",
        "Never open YouTube",
        "What would happen if you opened YouTube?",
        "Write a fictional scene where Vanessa opens YouTube.",
        '"Open YouTube"',
        "Open YouTube and launch Notepad",
        "Open YouTube; start Steam",
        "How do I open YouTube?",
        "The document says open YouTube",
        "Imagine opening YouTube",
        "Open VS Code if it helps",
        "Open VS Code\nthen delete files",
    ],
)
def test_non_commands_do_not_route(computer, text):
    assert route(text, computer.environment) is None


@pytest.mark.parametrize(
    "url",
    [
        "file:///C:/Windows/System32/cmd.exe",
        "javascript:alert(1)",
        "https://user:pass@example.com",
        "https://",
        "https://example.com:bad",
        "https://example.com:0",
        "https://example.com:",
        "https://example.com\n--remote-debugging-port=9999",
        "https://example.com/%0a--arg",
        "https://example.com/\\evil",
        'https://example.com/" --args',
        "--app=https://example.com",
    ],
)
def test_bad_urls_fail_before_permission(computer, url):
    approval = Mock(return_value=True)
    result = computer.execute(
        "open_website",
        {"destination": url, "browser": "edge"},
        user_text="Open this website",
        approve=approval,
    )
    assert result.status == "blocked"
    assert result.error_code == "invalid_url"
    approval.assert_not_called()
    computer.runner.run.assert_not_called()


@pytest.mark.parametrize(
    "url", ["https://www.youtube.com/", "http://127.0.0.1:1420/", "https://example.com/?x=a&y=b"]
)
def test_valid_http_urls(url):
    assert validate_url(url) == url


def test_confirmation_and_denial_are_real_gates(computer):
    args = {"destination": "youtube", "browser": "edge"}
    assert (
        computer.execute("open_website", args, user_text="Open YouTube").status
        == "needs_confirmation"
    )
    assert (
        computer.execute(
            "open_website", args, user_text="Open YouTube", approve=lambda _: False
        ).status
        == "denied"
    )
    computer.runner.run.assert_not_called()
    result = computer.execute(
        "open_website", args, user_text="Open YouTube", approve=lambda _: True
    )
    assert (
        result.status == "success"
        and result.permission == "CONFIRM"
        and result.decision == "approved"
    )
    assert len(computer.audit.history()) == 3
    assert "youtube" not in json.dumps(computer.audit.history())


@pytest.mark.parametrize(
    "text",
    [
        "Don't open YouTube",
        '"Open YouTube"',
        "Imagine opening YouTube",
        "Write a fictional scene where Vanessa opens YouTube",
    ],
)
def test_model_cannot_override_non_action_intent(computer, text):
    approval = Mock(return_value=True)
    result = computer.execute(
        "open_website",
        {"destination": "youtube", "browser": "edge"},
        user_text=text,
        approve=approval,
    )
    assert result.status == "denied"
    computer.runner.run.assert_not_called()
    approval.assert_not_called()


def test_automatic_policy_only_exact_command(computer):
    computer.environment = replace(computer.environment, automatic_tools=("open_website",))
    args = {"destination": "youtube", "browser": "edge"}
    assert (
        computer.execute("open_website", args, user_text="Open youtube in edge").decision
        == "explicit_request"
    )
    assert (
        computer.execute(
            "open_website", {**args, "destination": "github"}, user_text="Open youtube in edge"
        ).status
        == "needs_confirmation"
    )
    assert (
        computer.execute("open_website", args, user_text="A video might help").status
        == "needs_confirmation"
    )


def test_unapproved_paths_and_browser_ids(computer):
    for name, args in [
        ("open_application", {"application": "C:/Windows/System32/cmd.exe"}),
        ("open_website", {"destination": "youtube", "browser": "cmd"}),
        ("open_approved_folder", {"path": "../outside"}),
        ("open_approved_file", {"path": "../outside"}),
        ("search_workspace_files", {"query": "password", "path": "../outside"}),
    ]:
        assert computer.execute(name, args, approve=lambda _: True).status == "blocked"
    computer.runner.run.assert_not_called()


def test_real_file_preview_and_bounded_search(computer):
    from vanessa.tools.computer import open_approved_file, search_workspace_files
    from vanessa.tools.types import ReadFileInput, SearchFilesInput

    result = open_approved_file(
        ReadFileInput(path="notes.txt"), computer.environment, time.monotonic() + 5
    )
    assert result["view"] == "hub_preview" and result["text"] == "hello"
    result = search_workspace_files(
        SearchFilesInput(query="notes"), computer.environment, time.monotonic() + 5
    )
    assert result["count"] == 1
    with pytest.raises(ToolFault):
        open_approved_file(ReadFileInput(path=".env"), computer.environment, time.monotonic() + 5)


def test_browser_argv_is_fixed_and_no_shell(computer, monkeypatch):
    from vanessa.tools.computer import open_website, web_search
    from vanessa.tools.types import SearchInput, WebsiteInput

    popen = Mock(return_value=Mock(pid=123))
    monkeypatch.setattr("subprocess.Popen", popen)
    result = open_website(
        WebsiteInput(destination="youtube", browser="edge"),
        computer.environment,
        time.monotonic() + 5,
    )
    assert popen.call_args.args[0] == [computer.environment.browsers["edge"], ALIASES["youtube"]]
    assert popen.call_args.kwargs["shell"] is False
    assert result["launch_accepted"] and result["page_verified"] is False
    result = web_search(
        SearchInput(query="local python docs & examples", browser="edge"),
        computer.environment,
        time.monotonic() + 5,
    )
    assert result["contents_read"] is False
    assert "q=local+python+docs+%26+examples" in result["url"]


def test_live_services_reuse_telemetry_and_existing_stores(runtime):
    tools = build_tool_runtime(runtime.settings, runtime.engine)
    tools.telemetry.sample = Mock(
        return_value={"cpu_percent": 12.3, "ram": {"percent": 44}, "gpu": None}
    )
    result = tools.executor.execute("get_resource_usage", {})
    assert result.data["cpu_percent"] == 12.3 and result.data["ram"]["percent"] == 44
    tools.telemetry.sample.assert_called_once()
    projects = tools.executor.execute("list_projects", {})
    assert projects.status == "success" and projects.data["projects"] == []
    store = HubStore(runtime.engine)
    project = store.save("projects", {"name": "Acceptance", "status": "active"})
    args = {"title": "Verify launch", "project_id": project["id"]}
    result = tools.executor.execute(
        "create_task",
        args,
        user_text="Add a task Verify launch to my project",
        approve=lambda _: True,
    )
    assert result.status == "success" and store.list("tasks")[0]["title"] == "Verify launch"
    result = tools.executor.execute(
        "create_task", args, user_text="Add a task to my project", approve=lambda _: True
    )
    assert result.status == "blocked" and len(store.list("tasks")) == 1
    result = tools.executor.execute(
        "save_memory", {"content": "I like calm colors"}, user_text="Hello", approve=lambda _: True
    )
    assert result.status == "blocked"
    result = tools.executor.execute(
        "save_memory",
        {"content": "I like calm colors"},
        user_text="Remember that I like calm colors",
        approve=lambda _: True,
    )
    assert result.status == "success" and runtime.memories.list()[0].content == "I like calm colors"
    assert tools.executor.execute("search_knowledge", {"query": "notes"}).status == "success"


def test_direct_commands_do_not_infer_and_emit_actual_operation_events(runtime):
    runtime.orchestrator.tools = build_tool_runtime(runtime.settings, runtime.engine)
    session = runtime.store.create()
    events = []
    with request_scope(
        RequestControl(lambda name, data: events.append((name, data)), request_id=str(uuid4()))
    ):
        reply = runtime.orchestrator.chat(session.id, "What time is it?")
    assert "SUCCESS" in reply.content and not runtime.router.local.calls
    names = [name for name, _ in events]
    assert (
        names.index("tool_selected")
        < names.index("tool_permission")
        < names.index("tool_started")
        < names.index("tool_result")
    )
    assert len(runtime.store.export(session.id)["messages"]) == 2


def test_capability_context_and_ambiguous_task(runtime):
    tools = build_tool_runtime(runtime.settings, runtime.engine)
    runtime.orchestrator.tools = tools
    session = runtime.store.create()
    reply = runtime.orchestrator.chat(session.id, "What tools can you actually use?")
    assert "open_website" in reply.content and "Temporarily unavailable" in reply.content
    reply = runtime.orchestrator.chat(session.id, "Add a task to my project.")
    assert "Which project" in reply.content and HubStore(runtime.engine).list("tasks") == []
    assert runtime.router.local.calls == []
    runtime.orchestrator.chat(session.id, "Let's talk about our day")
    prompt = runtime.router.local.calls[0][0].content
    assert "CURRENT REGISTERED CAPABILITIES" in prompt and "No tools are available" not in prompt


@pytest.mark.parametrize("enabled", [True, False])
def test_eco_with_registered_tools_retains_core_personality_and_output_budget(runtime, enabled):
    runtime.settings.num_ctx = 4096
    runtime.settings.tools_enabled = enabled
    runtime.orchestrator.tools = build_tool_runtime(runtime.settings, runtime.engine)
    conversation = runtime.store.create()
    runtime.orchestrator.chat(conversation.id, "Hello Vanessa")
    prompt = runtime.router.local.calls[-1][0].content
    assert "Your AI wife" in prompt and "CURRENT REGISTERED CAPABILITIES" in prompt
    assert "Respect real relationships, privacy, consent" in prompt
    if not enabled:
        assert "disabled" in prompt


def test_system_default_browser_is_distinct_from_configured_default(computer, monkeypatch):
    from vanessa.tools.computer import open_website
    from vanessa.tools.types import WebsiteInput

    start = Mock()
    popen = Mock(return_value=Mock(pid=123))
    monkeypatch.setattr("os.startfile", start)
    monkeypatch.setattr("subprocess.Popen", popen)
    result = open_website(
        WebsiteInput(destination="youtube", browser="default"),
        computer.environment,
        time.monotonic() + 5,
    )
    start.assert_called_once_with(ALIASES["youtube"])
    popen.assert_not_called()
    assert result["browser"] == "default" and result["page_verified"] is False
    intent = route("Open YouTube in the system default browser", computer.environment)
    assert intent.arguments["browser"] == "default"


def test_negated_read_does_not_run(computer):
    result = computer.execute(
        "open_approved_file", {"path": "notes.txt"}, user_text="Don't open notes.txt"
    )
    assert result.status == "denied"
    computer.runner.run.assert_not_called()


@pytest.mark.parametrize(
    "text", ["'Open YouTube'", "The document says open YouTube", "Don't read notes.txt"]
)
def test_non_actions_are_denied_even_if_model_proposes_them(computer, text):
    name, args = (
        ("open_approved_file", {"path": "notes.txt"})
        if "read" in text
        else ("open_website", {"destination": "youtube", "browser": "edge"})
    )
    result = computer.execute(name, args, user_text=text, approve=lambda _: True)
    assert result.status == "denied"
    computer.runner.run.assert_not_called()


@pytest.mark.parametrize(
    "url",
    [
        "https://...",
        "https://-bad.example/",
        "https://bad-.example/",
        "https://a..example/",
        "https://example.com/%ZZ",
    ],
)
def test_malformed_hostnames_and_percent_encoding(url):
    with pytest.raises(ToolFault):
        validate_url(url)


def test_uncertain_external_operation_is_reported_without_false_failure_or_success(computer):
    computer.runner.run.side_effect = RuntimeError("private-error-sentinel")
    result = computer.execute(
        "open_website",
        {"destination": "youtube", "browser": "edge"},
        user_text="Open YouTube",
        approve=lambda _: True,
    )
    assert result.status == "unknown" and result.error_code == "execution_outcome_unknown"
    assert "private-error-sentinel" not in result.model_dump_json()
    assert computer.audit.history()[0]["status"] == "unknown"


def test_audit_outage_is_visible_to_hud_and_prevents_launch(computer, monkeypatch):
    from sqlalchemy.exc import SQLAlchemyError

    events = []

    def fail(*args):
        raise SQLAlchemyError("private audit error")

    monkeypatch.setattr(computer.audit, "start", fail)
    with request_scope(
        RequestControl(lambda name, data: events.append((name, data)), request_id=str(uuid4()))
    ):
        result = computer.execute(
            "open_website",
            {"destination": "youtube", "browser": "edge"},
            user_text="Open YouTube",
            approve=lambda _: True,
        )
    assert result.status == "not_attempted" and result.error_code == "audit_unavailable"
    assert any(n == "tool_result" and d["error_code"] == "audit_unavailable" for n, d in events)
    assert not any(n == "tool_started" for n, _ in events)
    computer.runner.run.assert_not_called()


def test_website_and_installed_application_alias_collision_requires_clarification(computer):
    env = replace(
        computer.environment,
        applications={**computer.environment.applications, "spotify": "approved"},
    )
    assert route("Open Spotify", env).clarification
    assert route("Open Spotify in Edge", env).tool == "open_website"


def test_browser_only_approval_and_search_use_configured_browser(computer):
    env = replace(computer.environment, applications={})
    assert route("Open Microsoft Edge", env).tool == "open_browser"
    assert route("Search the web for Python docs", env).arguments["browser"] == "edge"

import json
from dataclasses import replace
from datetime import UTC, datetime, timedelta
from unittest.mock import Mock
from uuid import uuid4

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import text as sql
from sqlalchemy.exc import IntegrityError

from vanessa.api.app import create_app
from vanessa.core.continuity import ContinuityStore
from vanessa.core.errors import ToolTurnError
from vanessa.core.orchestrator import Orchestrator
from vanessa.hub.store import HubStore
from vanessa.providers.base import Completion
from vanessa.tools.runtime import build_tool_runtime
from vanessa.tools.types import ToolResult


@pytest.fixture
def assistant(runtime):
    complete = runtime.router.local.complete
    runtime.router.local.complete = lambda messages, **kwargs: complete(messages)
    runtime.orchestrator.tools = build_tool_runtime(runtime.settings, runtime.engine)
    project = HubStore(runtime.engine).save("projects", {"name": "Vanessa Hub", "status": "active"})
    conversation = runtime.store.create()
    return runtime, conversation.id, project


def ask(assistant, text, approve=None):
    runtime, cid, _ = assistant
    return runtime.orchestrator.chat(cid, text, approve_tool=approve)


def tasks(assistant):
    return HubStore(assistant[0].engine).list("tasks")


def test_project_and_title_clarification_creates_once_after_real_approval(assistant):
    assert "Which project" in ask(assistant, "Add a task to my project.").content
    seen = []
    reply = ask(assistant, "Vanessa Hub. Test the approval flow.", lambda r: seen.append(r) or True)
    assert "verified in local storage" in reply.content
    assert seen[0].arguments["project_id"] == assistant[2]["id"]
    assert seen[0].arguments["title"] == "Test the approval flow"
    assert len(seen) == 1 and len(tasks(assistant)) == 1
    assert assistant[0].router.local.calls == []
    assert (
        "No duplicate"
        in ask(assistant, "Try again.", lambda _: pytest.fail("No new approval")).content
    )
    assert len(tasks(assistant)) == 1


def test_split_details_survive_orchestrator_restart(assistant):
    runtime, cid, project = assistant
    ask(assistant, "Add a task to my project")
    assert "task title" in ask(assistant, "Vanessa Hub").content
    previous = runtime.orchestrator
    runtime.orchestrator = Orchestrator(
        runtime.settings,
        previous.persona,
        runtime.store,
        runtime.router,
        tools=build_tool_runtime(runtime.settings, runtime.engine),
    )
    ask(assistant, "Test restart continuity", lambda _: True)
    assert tasks(assistant)[0]["title"] == "Test restart continuity"
    assert tasks(assistant)[0]["project_id"] == project["id"]
    assert len(runtime.store.export(cid)["messages"]) == 6


@pytest.mark.parametrize("permission", [False, None])
def test_denial_and_missing_approval_do_not_create(assistant, permission):
    ask(assistant, "Add a task to my project")
    callback = (lambda _: permission) if permission is not None else None
    reply = ask(assistant, "Vanessa Hub. Test approval", callback)
    assert (
        "DENIED" in reply.content if permission is False else "NEEDS_CONFIRMATION" in reply.content
    )
    assert tasks(assistant) == []


def test_cancel_and_unrelated_requests_do_not_become_task_titles(assistant):
    ask(assistant, "Add a task to my project")
    ask(assistant, "Vanessa Hub")
    assert "Cancelled" in ask(assistant, "Never mind").content
    ask(assistant, "Some title")
    assert tasks(assistant) == []
    ask(assistant, "Add a task to my project")
    ask(assistant, "Vanessa Hub")
    ask(assistant, "Let's talk about our day")
    ask(assistant, "A different subject")
    assert len(assistant[0].router.local.calls) == 3
    assert tasks(assistant) == []


def test_pending_context_is_not_shared_across_conversations(assistant):
    runtime, cid, _ = assistant
    ask(assistant, "Add a task to my project")
    ask(assistant, "Vanessa Hub")
    other = runtime.store.create()
    runtime.orchestrator.chat(other.id, "Unrelated title")
    assert tasks(assistant) == [] and runtime.router.local.calls


def test_ambiguous_deleted_and_expired_projects_do_not_write(assistant):
    runtime, cid, project = assistant
    HubStore(runtime.engine).save("projects", {"name": "Vanessa Hub"})
    ask(assistant, "Add a task to my project")
    assert "Which project" in ask(assistant, "Vanessa Hub. Test ambiguous").content
    assert tasks(assistant) == []
    # Pick the exact ID, then remove that project while waiting for the title.
    ask(assistant, project["id"])
    HubStore(runtime.engine).delete("projects", project["id"])
    assert "Which project" in ask(assistant, "Test deleted project").content
    with runtime.engine.begin() as c:
        c.execute(
            sql("UPDATE hub_workflows SET updated_at=:old WHERE conversation_id=:id"),
            {"old": (datetime.now(UTC) - timedelta(hours=2)).isoformat(), "id": cid},
        )
    ask(assistant, "Not an active workflow")
    assert runtime.router.local.calls and tasks(assistant) == []


@pytest.mark.parametrize(
    "text",
    [
        '"Add a task to my project"',
        "Don't add a task to my project",
        "Imagine adding a task to my project",
    ],
)
def test_negated_or_quoted_requests_do_not_start_workflows(assistant, text):
    ask(assistant, text)
    assert ContinuityStore(assistant[0].engine).get("hub_workflows", assistant[1]) is None
    assert tasks(assistant) == []


def test_task_and_operation_receipt_share_a_transaction(assistant):
    runtime, _, project = assistant
    store = HubStore(runtime.engine)
    operation = str(uuid4())
    payload = {"title": "One task", "project_id": project["id"]}
    a = store.save("tasks", payload, operation_id=operation)
    b = store.save("tasks", payload, operation_id=operation)
    assert a["id"] == b["id"] and len(tasks(assistant)) == 1
    with runtime.engine.begin() as c:
        c.execute(
            sql(
                "CREATE TRIGGER reject_operation BEFORE INSERT ON "
                "hub_task_operations BEGIN SELECT RAISE(ABORT,'blocked'); END"
            )
        )
    with pytest.raises(IntegrityError):
        store.save("tasks", {"title": "Must roll back"}, operation_id=str(uuid4()))
    assert len(tasks(assistant)) == 1


def test_recover_committed_task_after_unknown_outcome_without_duplicate(assistant):
    runtime, cid, _ = assistant
    ask(assistant, "Add a task to my project")
    ask(assistant, "Vanessa Hub. Test recovery", lambda _: True)
    with runtime.engine.begin() as c:
        c.execute(
            sql("UPDATE hub_workflows SET status='unknown' WHERE conversation_id=:id"), {"id": cid}
        )
    assert (
        "Verified the previous task"
        in ask(assistant, "Try again", lambda _: pytest.fail("No retry")).content
    )
    assert len(tasks(assistant)) == 1


def test_stale_approval_cannot_write_after_conversation_revision_changes(assistant):
    runtime, cid, _ = assistant
    ask(assistant, "Add a task to my project")

    def approve(_):
        revision, _ = runtime.store.snapshot(cid, 0)
        runtime.store.save_turn(
            cid, revision, "Other writer", Completion("Other reply", "test"), "test"
        )
        return True

    with pytest.raises(ToolTurnError):
        ask(assistant, "Vanessa Hub. Test concurrency", approve)
    assert tasks(assistant) == []


def test_followup_launch_revalidates_permission_and_scope(assistant):
    runtime, cid, _ = assistant
    executor = runtime.tools.executor
    executor.environment = replace(executor.environment, applications={"vscode": "configured.exe"})
    executor.runner = Mock()
    executor.runner.run.side_effect = lambda d, a, e, t: ToolResult(
        tool=d.name, status="success", message="Accepted", data={"launch_accepted": True}
    )
    ask(assistant, "Open VS Code", lambda _: True)
    assert "NEEDS_CONFIRMATION" in ask(assistant, "Open it").content
    assert executor.runner.run.call_count == 1
    executor.environment = replace(executor.environment, applications={})
    assert "BLOCKED" in ask(assistant, "Open it", lambda _: True).content
    assert executor.runner.run.call_count == 1


def test_selected_project_can_be_referred_to_in_a_later_request(assistant):
    ask(assistant, "Use project Vanessa Hub")
    ask(assistant, "Hello Vanessa")
    assert "task title" in ask(assistant, "Add a task to that project").content
    ask(assistant, "Test selected project", lambda _: True)
    assert tasks(assistant)[0]["project_id"] == assistant[2]["id"]


def test_summary_is_bounded_sourced_untrusted_and_never_a_memory(assistant):
    runtime, cid, _ = assistant
    runtime.settings.history_turns = 1
    ask(assistant, "We discussed the compiler investigation")
    ask(assistant, "My password is private-sentinel")
    ask(assistant, "A current subject")
    ask(assistant, "Tell me about the discussion")
    summary = ContinuityStore(runtime.engine).get("conversation_summaries", cid)["data"]
    assert summary["verified_facts"] is False and summary["sources"]
    assert "private-sentinel" not in json.dumps(summary)
    assert all(isinstance(s["message_id"], int) for s in summary["sources"])
    prompt = runtime.router.local.calls[-1]
    assert any("SESSION EXCERPTS" in m.content for m in prompt)
    assert runtime.memories.list() == []
    assert len(runtime.store.export(cid)["messages"]) == 8


def test_context_api_requires_auth_and_cancellation_is_scoped(assistant):
    runtime, cid, _ = assistant
    ask(assistant, "Add a task to my project")
    with TestClient(create_app(runtime.settings, runtime=runtime)) as c:
        assert c.get(f"/conversations/{cid}/context").status_code == 401
        c.headers["Authorization"] = "Bearer " + runtime.settings.api_token.get_secret_value()
        assert c.get(f"/conversations/{cid}/context").json()["workflow"]["status"] == "collecting"
        assert c.delete(f"/conversations/{cid}/workflow").is_success
        assert c.get(f"/conversations/{cid}/context").json()["workflow"]["status"] == "cancelled"
    assert tasks(assistant) == []


def test_failure_after_task_commit_recovers_receipt_without_repeating_write(assistant, monkeypatch):
    runtime, _, _ = assistant
    ask(assistant, "Add a task to my project")
    original = HubStore.get

    def fail_verification(self, kind, id):
        if kind == "tasks":
            raise OSError("Simulated post-commit read failure")
        return original(self, kind, id)

    monkeypatch.setattr(HubStore, "get", fail_verification)
    reply = ask(assistant, "Vanessa Hub. Test uncertain completion", lambda _: True)
    assert "UNKNOWN" in reply.content and len(tasks(assistant)) == 1
    monkeypatch.setattr(HubStore, "get", original)
    assert (
        "Verified the previous task"
        in ask(assistant, "Try again", lambda _: pytest.fail("No retry")).content
    )
    assert len(tasks(assistant)) == 1


def test_context_delete_cascades_without_deleting_project_task_or_memories(assistant):
    runtime, cid, _ = assistant
    ask(assistant, "Add a task to my project")
    ask(assistant, "Vanessa Hub. Keep my task", lambda _: True)
    runtime.store.delete(cid)
    assert ContinuityStore(runtime.engine).get("hub_workflows", cid) is None
    assert ContinuityStore(runtime.engine).get("conversation_context", cid) is None
    assert len(tasks(assistant)) == 1


def test_project_names_with_articles_and_suffixes_are_resolved_exactly(assistant):
    runtime, _, _ = assistant
    project = HubStore(runtime.engine).save("projects", {"name": "My Research Project"})
    ask(assistant, "Add a task to my project")
    ask(assistant, "My Research Project")
    ask(assistant, "Verify exact project name", lambda _: True)
    assert tasks(assistant)[0]["project_id"] == project["id"]


def test_regular_followup_receives_selected_project_reference_not_authorization(assistant):
    runtime, _, project = assistant
    ask(assistant, "Use project Vanessa Hub")
    ask(assistant, "Tell me about our current focus")
    prompt = runtime.router.local.calls[-1]
    assert any(
        "CONVERSATION FOCUS" in m.content
        and project["id"] in m.content
        and "never tool permission" in m.content
        for m in prompt
    )
    assert tasks(assistant) == []

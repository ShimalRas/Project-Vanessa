import pytest
from sqlalchemy import func, inspect, select
from sqlalchemy.orm import Session

from vanessa.core.errors import ConversationConflict, NotFoundError, ProviderError
from vanessa.memory.database import open_database
from vanessa.memory.models import ModelUsage
from vanessa.memory.service import ConversationStore
from vanessa.providers.base import Completion


def test_migrations_and_persistence_after_reopen(runtime):
    conversation = runtime.store.create("Project notes")
    runtime.orchestrator.chat(conversation.id, "My favorite object is a telescope.")
    path = runtime.settings.db_path
    runtime.engine.dispose()
    reopened = open_database(path)
    try:
        store = ConversationStore(reopened)
        transcript = store.export(conversation.id)
        assert transcript["conversation"]["revision"] == 1
        assert [m["role"] for m in transcript["messages"]] == ["user", "assistant"]
        assert transcript["messages"][0]["content"] == "My favorite object is a telescope."
        assert all(m["created_at"] and m["source"] for m in transcript["messages"])
        assert transcript["usage"][0]["output_tokens"] == 12
        assert "alembic_version" in inspect(reopened).get_table_names()
        indexes = {i["name"] for i in inspect(reopened).get_indexes("messages")}
        assert "ix_messages_conversation_id_id" in indexes
    finally:
        reopened.dispose()


def test_failed_inference_does_not_save_partial_turn(runtime):
    conversation = runtime.store.create()
    runtime.router.local.error = ProviderError("Unavailable")
    with pytest.raises(ProviderError):
        runtime.orchestrator.chat(conversation.id, "Hello")
    assert runtime.store.export(conversation.id)["messages"] == []
    assert runtime.store.get(conversation.id).revision == 0


def test_conflicting_turn_is_not_saved(runtime):
    conversation = runtime.store.create()
    revision, _ = runtime.store.snapshot(conversation.id, 12)
    reply = Completion("First reply", "test")
    runtime.store.save_turn(conversation.id, revision, "First message", reply, "terminal")
    with pytest.raises(ConversationConflict):
        runtime.store.save_turn(conversation.id, revision, "Second message", reply, "terminal")
    assert len(runtime.store.export(conversation.id)["messages"]) == 2
    assert len(runtime.store.export(conversation.id)["usage"]) == 1


def test_delete_cascades_and_cannot_resurrect_conversation(runtime):
    conversation = runtime.store.create()
    runtime.orchestrator.chat(conversation.id, "Hello")
    revision, _ = runtime.store.snapshot(conversation.id, 12)
    runtime.store.delete(conversation.id)
    with Session(runtime.engine) as session:
        assert session.scalar(select(func.count()).select_from(ModelUsage)) == 0
    with pytest.raises(NotFoundError):
        runtime.store.export(conversation.id)
    with pytest.raises(ConversationConflict):
        runtime.store.save_turn(
            conversation.id, revision, "Late", Completion("Late", "test"), "api"
        )


def test_context_is_ordered_and_recent_but_storage_remains_complete(runtime):
    conversation = runtime.store.create()
    runtime.settings.history_turns = 1
    runtime.orchestrator.chat(conversation.id, "First")
    runtime.orchestrator.chat(conversation.id, "Second")
    runtime.orchestrator.chat(conversation.id, "Third")
    messages = runtime.router.local.calls[-1]
    assert [m.role for m in messages] == ["system", "user", "user", "assistant", "user"]
    assert "SESSION EXCERPTS" in messages[1].content and "First" in messages[1].content
    assert messages[2].content == "Second"
    assert messages[-1].content == "Third"
    assert len(runtime.store.export(conversation.id)["messages"]) == 6


def test_context_budget_drops_whole_turns(runtime):
    conversation = runtime.store.create()
    runtime.orchestrator.chat(conversation.id, "A" * 100)
    runtime.settings.max_context_chars = 100
    runtime.orchestrator.chat(conversation.id, "New message")
    assert [m.role for m in runtime.router.local.calls[-1]] == ["system", "user"]


@pytest.mark.parametrize("text", ["", "   ", "x" * 12001])
def test_bad_input_never_reaches_model(runtime, text):
    conversation = runtime.store.create()
    with pytest.raises(ValueError):
        runtime.orchestrator.chat(conversation.id, text)
    assert runtime.router.local.calls == []


def test_sessions_cannot_leak_into_each_other(runtime):
    first = runtime.store.create("First")
    second = runtime.store.create("Second")
    runtime.orchestrator.chat(first.id, "Private session one fact")
    runtime.orchestrator.chat(second.id, "Hello")
    assert "Private session one fact" not in str(runtime.router.local.calls[-1])


def test_multibyte_input_cannot_overflow_context(runtime):
    conversation = runtime.store.create()
    with pytest.raises(ValueError, match="context budget"):
        runtime.orchestrator.chat(conversation.id, "界" * 10000)
    assert runtime.router.local.calls == []
    assert runtime.store.export(conversation.id)["messages"] == []

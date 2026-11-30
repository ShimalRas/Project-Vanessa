import shutil
import sqlite3
from pathlib import Path

import pytest
from alembic import command
from alembic.config import Config
from sqlalchemy import URL, create_engine, inspect, text

from vanessa.hub.schemas import ProjectInput, TaskInput
from vanessa.hub.store import HubStore
from vanessa.memory.database import backup_database, open_database
from vanessa.memory.records import MemoryDraft
from vanessa.memory.service import ConversationStore
from vanessa.memory.store import MemoryStore


def test_upgrade_v001_preserves_conversations_messages_and_usage(tmp_path):
    path = tmp_path / "v001.sqlite3"
    old_engine = create_engine(URL.create("sqlite", database=str(path)))
    config = Config()
    migrations = Path(__file__).resolve().parents[1] / "backend/vanessa/memory/migrations"
    config.set_main_option("script_location", str(migrations).replace("%", "%%"))
    with old_engine.begin() as connection:
        config.attributes["connection"] = connection
        command.upgrade(config, "001")
        connection.execute(
            text("""INSERT INTO conversations
            VALUES ('original', 'Kept title', 'terminal', '2026-01-01', '2026-01-01', 1)""")
        )
        connection.execute(
            text("""INSERT INTO messages
            (conversation_id,role,content,source,created_at)
            VALUES ('original','user','Keep this original message','terminal','2026-01-01')""")
        )
        connection.execute(
            text("""INSERT INTO model_usage
            (conversation_id,provider,model,input_tokens,output_tokens,duration_ms,created_at)
            VALUES ('original','ollama','qwen3:4b-instruct',10,20,30,'2026-01-01')""")
        )
    old_engine.dispose()
    migrated = open_database(path)
    try:
        transcript = ConversationStore(migrated).export("original")
        assert transcript["conversation"]["title"] == "Kept title"
        assert transcript["messages"][0]["content"] == "Keep this original message"
        assert transcript["usage"][0]["output_tokens"] == 20
        assert "memories" in inspect(migrated).get_table_names()
        with migrated.connect() as connection:
            assert connection.scalar(text("SELECT version_num FROM alembic_version")) == "008"
    finally:
        migrated.dispose()


def test_online_backup_includes_wal_memory_and_conversation_and_never_overwrites(runtime, tmp_path):
    session = runtime.store.create()
    runtime.orchestrator.chat(session.id, "Remember that I want an animated desktop avatar.")
    destination = tmp_path / "backup.sqlite3"
    backup_database(runtime.engine, destination)
    with sqlite3.connect(destination) as snapshot:
        assert snapshot.execute("SELECT count(*) FROM memories").fetchone()[0] == 1
        assert snapshot.execute("SELECT count(*) FROM messages").fetchone()[0] == 2
        assert snapshot.execute("PRAGMA integrity_check").fetchone()[0] == "ok"
    runtime.memories.add(MemoryDraft(content="Added after the backup."))
    with pytest.raises(FileExistsError):
        backup_database(runtime.engine, destination)
    with sqlite3.connect(destination) as snapshot:
        assert snapshot.execute("SELECT count(*) FROM memories").fetchone()[0] == 1


def test_online_backup_restores_conversation_memory_and_hub_records(runtime, tmp_path):
    conversation = runtime.store.create("Restore verification")
    runtime.orchestrator.chat(conversation.id, "Keep this exchange.")
    memory = runtime.memories.add(MemoryDraft(content="Restore this confirmed memory."))
    hub = HubStore(runtime.engine)
    project = hub.save("projects", ProjectInput(name="Restore project").model_dump(mode="json"))
    task = hub.save(
        "tasks",
        TaskInput(title="Restore task", project_id=project["id"]).model_dump(mode="json"),
    )

    backup = tmp_path / "backup.sqlite3"
    restored_path = tmp_path / "restored.sqlite3"
    backup_database(runtime.engine, backup)
    shutil.copy2(backup, restored_path)

    restored_engine = open_database(restored_path)
    try:
        transcript = ConversationStore(restored_engine).export(conversation.id)
        assert transcript["messages"][0]["content"] == "Keep this exchange."
        assert (
            transcript["messages"][1]["content"]
            == "Hello, darling. I'm Vanessa, your AI companion."
        )
        assert MemoryStore(restored_engine).get(memory.id).content == memory.content
        restored_hub = HubStore(restored_engine)
        assert restored_hub.get("projects", project["id"])["name"] == "Restore project"
        assert restored_hub.get("tasks", task["id"])["title"] == "Restore task"
        with restored_engine.connect() as connection:
            assert connection.exec_driver_sql("PRAGMA integrity_check").scalar_one() == "ok"
            assert connection.exec_driver_sql("PRAGMA foreign_key_check").all() == []
    finally:
        restored_engine.dispose()


def test_upgrade_v002_preserves_memories_and_adds_audit(tmp_path):
    path = tmp_path / "v002.sqlite3"
    old = create_engine(URL.create("sqlite", database=str(path)))
    config = Config()
    migrations = Path(__file__).resolve().parents[1] / "backend/vanessa/memory/migrations"
    config.set_main_option("script_location", str(migrations).replace("%", "%%"))
    with old.begin() as connection:
        config.attributes["connection"] = connection
        command.upgrade(config, "002")
    memory = MemoryStore(old).add(MemoryDraft(content="Preserve this v0.2 memory.", importance=80))
    old.dispose()
    upgraded = open_database(path)
    try:
        assert MemoryStore(upgraded).get(memory.id) == memory
        assert "tool_executions" in inspect(upgraded).get_table_names()
    finally:
        upgraded.dispose()

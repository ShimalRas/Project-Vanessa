import json

from vanessa.cli import main
from vanessa.memory.cli import handle_chat_memory
from vanessa.memory.records import MemoryDraft


def test_standalone_memory_management_works_without_model(runtime, monkeypatch, tmp_path, capsys):
    monkeypatch.setattr("vanessa.cli.build_runtime", lambda settings: runtime)
    monkeypatch.setattr(runtime, "close", lambda: None)
    assert main(["memory", "add", "I prefer tea.", "--category", "personal"]) == 0
    [row] = runtime.memories.list()
    assert main(["memory", "edit", row.id, "I prefer coffee.", "--importance", "80"]) == 0
    assert main(["memory", "show", row.id]) == 0
    assert "coffee" in capsys.readouterr().out
    assert main(["memory", "search", "coffee"]) == 0
    assert main(["memory", "list", "--category", "personal"]) == 0
    assert main(["memory", "stats"]) == 0
    export = tmp_path / "memories.json"
    assert main(["memory", "export", str(export)]) == 0
    assert json.loads(export.read_text("utf-8"))["memories"][0]["importance"] == 80
    assert main(["memory", "forget", row.id, "--yes"]) == 0
    assert runtime.memories.stats()["active"] == 0
    assert runtime.router.local.calls == []


def test_chat_memory_commands_review_edit_confirm_and_cancel_delete(runtime, monkeypatch):
    row = runtime.memories.add(MemoryDraft(content="I like Python.", verification="unverified"))
    output = []
    for command in (
        "/memories",
        "/memory-candidates",
        f"/memory-show {row.id}",
        "/memory-search Python",
        f"/memory-confirm {row.id}",
        f"/memory-edit {row.id} I prefer Python.",
        "/memory-stats",
    ):
        assert handle_chat_memory(runtime, command, output.append)
    assert runtime.memories.get(row.id).verification == "user_confirmed"
    monkeypatch.setattr("builtins.input", lambda prompt: "cancel")
    assert handle_chat_memory(runtime, f"/forget {row.id}", output.append)
    assert runtime.memories.get(row.id)
    monkeypatch.setattr("builtins.input", lambda prompt: "FORGET")
    assert handle_chat_memory(runtime, f"/forget {row.id}", output.append)
    assert runtime.memories.stats()["active"] == 0
    assert not handle_chat_memory(runtime, "/unknown", output.append)


def test_cli_memory_validation_does_not_echo_private_text(runtime, monkeypatch, capsys):
    monkeypatch.setattr("vanessa.cli.build_runtime", lambda settings: runtime)
    monkeypatch.setattr(runtime, "close", lambda: None)
    private = "private-sentinel" * 400
    assert main(["memory", "add", private]) == 1
    assert private not in capsys.readouterr().err
    assert main(["memory", "show", "not-an-id"]) == 1
    assert main(["memory", "search", " "]) == 1

import json

from vanessa.cli import main, terminal_text
from vanessa.core.errors import ProviderError


def test_cli_inspection_export_and_delete(runtime, monkeypatch, tmp_path, capsys):
    monkeypatch.setattr("vanessa.cli.build_runtime", lambda settings: runtime)
    monkeypatch.setattr(runtime, "close", lambda: None)
    session = runtime.store.create("Kept across restart")
    runtime.orchestrator.chat(session.id, "Hello")
    assert main(["sessions"]) == 0
    assert session.id in capsys.readouterr().out
    output = tmp_path / "export.json"
    assert main(["export", session.id, str(output)]) == 0
    assert len(json.loads(output.read_text("utf-8"))["messages"]) == 2
    assert main(["export", session.id, str(output)]) == 1
    assert main(["delete", session.id, "--yes"]) == 0
    assert runtime.store.list() == []


def test_terminal_session_resume(runtime, monkeypatch, capsys):
    monkeypatch.setattr("vanessa.cli.build_runtime", lambda settings: runtime)
    monkeypatch.setattr(runtime, "close", lambda: None)
    session = runtime.store.create("Existing")
    runtime.orchestrator.chat(session.id, "Remember this telescope")
    assert main(["chat", "--session", session.id, "--message", "What object?"]) == 0
    assert runtime.router.local.calls[-1][1].content == "Remember this telescope"
    output = capsys.readouterr().out
    assert "Vanessa:" in output
    assert "Mode: LOCAL-ONLY" in output
    assert "Cloud: DISABLED | Automatic fallback: DISABLED" in output


def test_status_shows_local_only_even_when_ollama_is_offline(runtime, monkeypatch, capsys):
    monkeypatch.setattr("vanessa.cli.build_runtime", lambda settings: runtime)
    monkeypatch.setattr(runtime, "close", lambda: None)

    def offline():
        raise ProviderError("Ollama unavailable")

    monkeypatch.setattr(runtime.router, "check", offline)
    assert main(["status"]) == 1
    output = capsys.readouterr()
    assert "Mode: LOCAL-ONLY" in output.out
    assert "Cloud: DISABLED | Automatic fallback: DISABLED" in output.out
    assert "unavailable" in output.err


def test_terminal_strips_controls():
    assert terminal_text("Hi\x1b[2J\x00\x07\nBye") == "Hi[2J\nBye"

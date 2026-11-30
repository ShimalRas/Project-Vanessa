"""Explicit opt-in: two real CLI processes, local inference, then database inspection."""

import json
import os
import re
import subprocess
import sys

import pytest


@pytest.mark.skipif(os.environ.get("VANESSA_LIVE_TEST") != "1", reason="Opt-in real Ollama test")
def test_local_chat_and_recall_across_process_restarts(tmp_path):
    environment = {**os.environ, "VANESSA_NUM_PREDICT": "160", "PYTHONIOENCODING": "utf-8"}

    def run(*arguments):
        result = subprocess.run(
            [sys.executable, "-m", "vanessa", "--home", str(tmp_path), *arguments],
            text=True,
            encoding="utf-8",
            capture_output=True,
            timeout=240,
            env=environment,
        )
        assert result.returncode == 0, result.stderr
        return result.stdout

    first = run(
        "chat",
        "--message",
        "Hello. Tell me your name. My favorite object is a telescope. Reply briefly.",
    )
    session_id = re.search(r"Session: ([0-9a-f-]{36})", first).group(1)
    assert "Vanessa:" in first
    assert "vanessa" in first.split("Vanessa:", 1)[1].lower()
    second = run(
        "chat",
        "--session",
        session_id,
        "--message",
        "What is my favorite object that I just told you? Reply briefly.",
    )
    assert "telescope" in second.lower()
    output = tmp_path / "transcript.json"
    run("export", session_id, str(output))
    transcript = json.loads(output.read_text("utf-8"))
    assert len(transcript["messages"]) == 4
    assert len(transcript["usage"]) == 2
    assert transcript["conversation"]["revision"] == 2

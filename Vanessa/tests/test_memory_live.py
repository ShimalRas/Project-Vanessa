"""Opt-in acceptance: explicit save, exit, entirely new session, actual local recall."""

import json
import os
import re
import subprocess
import sys

import pytest


@pytest.mark.skipif(
    os.environ.get("VANESSA_LIVE_TEST") != "1", reason="Opt-in real Ollama memory test"
)
def test_avatar_memory_is_recalled_after_restart_without_resuming_session(tmp_path):
    environment = {
        **os.environ,
        "VANESSA_NUM_PREDICT": "180",
        "VANESSA_TEMPERATURE": "0",
        "PYTHONIOENCODING": "utf-8",
    }

    def run(*arguments):
        response = subprocess.run(
            [sys.executable, "-m", "vanessa", "--home", str(tmp_path), *arguments],
            env=environment,
            text=True,
            encoding="utf-8",
            capture_output=True,
            timeout=240,
        )
        assert response.returncode == 0, response.stderr
        return response.stdout

    first = run(
        "chat", "--message", "Remember that I want Vanessa to have an animated desktop avatar."
    )
    assert "saved" in first.lower()
    first_id = re.search(r"Session: ([0-9a-f-]{36})", first).group(1)
    second = run("chat", "--message", "What did I tell you about your future interface?")
    second_id = re.search(r"Session: ([0-9a-f-]{36})", second).group(1)
    assert first_id != second_id
    answer = second.split("Vanessa:", 1)[1].lower()
    assert all(word in answer for word in ("animated", "desktop", "avatar"))
    assert "i told you" not in answer
    output = tmp_path / "memories.json"
    run("memory", "export", str(output))
    [memory] = json.loads(output.read_text("utf-8"))["memories"]
    assert memory["source_session_id"] == first_id
    assert memory["kind"] == "factual"

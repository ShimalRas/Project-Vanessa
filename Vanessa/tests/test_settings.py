import pytest
from pydantic import ValidationError

from vanessa.core.errors import ConfigurationError
from vanessa.core.persona import load_persona
from vanessa.core.settings import Settings, load_settings


def test_configuration_precedence_and_paths(tmp_path, monkeypatch):
    (tmp_path / "config").mkdir()
    (tmp_path / "config/settings.yaml").write_text(
        "model: yaml-model\nrequest_timeout: 75\n", encoding="utf-8"
    )
    (tmp_path / ".env").write_text("VANESSA_MODEL=dotenv-model\n", encoding="utf-8")
    assert load_settings(tmp_path).model == "dotenv-model"
    monkeypatch.setenv("VANESSA_MODEL", "env-model")
    settings = load_settings(tmp_path)
    assert settings.model == "env-model"
    assert settings.request_timeout == 75
    assert settings.db_path == tmp_path / "data/vanessa.sqlite3"


@pytest.mark.parametrize(
    "url",
    [
        "https://example.com",
        "http://192.168.1.4:11434",
        "http://localhost.evil.test",
        "http://user:secret@localhost:11434",
        "http://localhost:bad",
        "http://localhost/api",
        "http://localhost?secret=yes",
        "file:///etc/passwd",
    ],
)
def test_inference_rejects_nonlocal_or_credential_urls(url):
    with pytest.raises(ValidationError):
        Settings(ollama_url=url)


@pytest.mark.parametrize("content", ["[broken", "- list\n", "unknown_setting: true\n"])
def test_bad_configuration_is_clear_and_safe(tmp_path, content):
    (tmp_path / "config").mkdir()
    (tmp_path / "config/settings.yaml").write_text(content, encoding="utf-8")
    with pytest.raises(ConfigurationError):
        load_settings(tmp_path)


def test_persona_boundaries_and_affection_switch(tmp_path):
    path = tmp_path / "persona.yaml"
    persona = load_persona(path)
    assert "Vanessa" in persona.system_prompt()
    assert "No tool schemas were selected" in persona.system_prompt()
    assert "Playful possessiveness is enabled" in persona.system_prompt()
    path.write_text("affection: false\n", encoding="utf-8")
    prompt = load_persona(path).system_prompt()
    assert "Do not use pet names" in prompt
    assert "devoted AI wife" not in prompt
    assert "darling" not in prompt


def test_configuration_errors_do_not_echo_secrets(tmp_path):
    (tmp_path / ".env").write_text(
        "VANESSA_OLLAMA_URL=http://secret:very-secret@localhost\n", encoding="utf-8"
    )
    with pytest.raises(ConfigurationError) as caught:
        load_settings(tmp_path)
    assert "very-secret" not in str(caught.value)

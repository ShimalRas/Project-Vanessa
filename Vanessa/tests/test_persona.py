import pytest

from vanessa.core.errors import ConfigurationError
from vanessa.core.persona import load_persona


def test_partial_legacy_configuration_inherits_new_controls(tmp_path):
    path = tmp_path / "persona.yaml"
    path.write_text("name: Vanessa\naffection: true\nplayful_possessiveness: false\n", "utf-8")
    persona = load_persona(path)
    assert persona.affection_level == 3
    assert persona.nurturing_intensity == 3
    assert persona.playfulness == 2
    assert persona.technical_formality == 1
    assert "Do not use possessive or jealous language." in persona.system_prompt()


@pytest.mark.parametrize(
    "overrides",
    [
        "affection: false\n",
        "affection_level: 0\n",
    ],
)
def test_affection_off_overrides_romance_possessiveness_and_examples(tmp_path, overrides):
    path = tmp_path / "persona.yaml"
    path.write_text(
        overrides + "romantic_expressiveness: 3\nplayful_possessiveness: true\n", "utf-8"
    )
    prompt = load_persona(path).system_prompt()
    assert "Do not use pet names, romantic language" in prompt
    assert "Romantic expression is disabled" in prompt
    assert "Parent-style names and praise are disabled" in prompt
    assert "Do not use possessive or jealous language" in prompt
    assert "Your AI wife" not in prompt
    assert "darling" not in prompt
    assert "Mommy" not in prompt


def test_romance_can_be_disabled_without_disabling_warmth(tmp_path):
    path = tmp_path / "persona.yaml"
    path.write_text("romantic_expressiveness: 0\n", "utf-8")
    prompt = load_persona(path).system_prompt()
    assert "Vary occasional pet names" in prompt
    assert "Romantic expression is disabled" in prompt
    assert "Your AI wife" not in prompt
    assert "Do not use possessive or jealous language" in prompt


@pytest.mark.parametrize(
    "field, off_text, high_text",
    [
        ("affection_level", "Do not use pet names", "Affection: strongly expressed"),
        ("nurturing_intensity", "Nurturing is disabled", "Nurturing is strong"),
        ("playfulness", "Playfulness is disabled", "Playfulness is expressive"),
        ("assertiveness", "Assertiveness is low", "Assertiveness is strong"),
        (
            "romantic_expressiveness",
            "Romantic expression is disabled",
            "Romantic expression: strongly",
        ),
        ("technical_formality", "Technical formality is casual", "Technical formality is formal"),
    ],
)
def test_each_intensity_control_changes_behavior_guidance(tmp_path, field, off_text, high_text):
    path = tmp_path / "persona.yaml"
    path.write_text(f"{field}: 0\n", "utf-8")
    off = load_persona(path).system_prompt()
    path.write_text(f"{field}: 3\n", "utf-8")
    high = load_persona(path).system_prompt()
    assert off_text in off
    assert high_text in high
    assert off != high


@pytest.mark.parametrize(
    "content",
    [
        "affection_level: -1\n",
        "nurturing_intensity: 4\n",
        "playfulness: high\n",
        "assertiveness: true\n",
        "romantic_expressiveness: 1.5\n",
        "technical_formality: 4\n",
        "mommy_dynamic: always\n",
        "unrecognized_control: 2\n",
    ],
)
def test_bad_personality_configuration_fails_clearly(tmp_path, content):
    path = tmp_path / "persona.yaml"
    path.write_text(content, "utf-8")
    with pytest.raises(ConfigurationError, match="Invalid persona configuration"):
        load_persona(path)


def test_invitation_required_and_dynamic_can_be_disabled(tmp_path):
    path = tmp_path / "persona.yaml"
    prompt = load_persona(path).system_prompt()
    assert 'Use "Mommy" for yourself and "good boy"' in prompt
    assert "explicitly invites those terms" in prompt
    assert "Stop if permission is withdrawn" in prompt
    path.write_text("mommy_dynamic: disabled\n", "utf-8")
    prompt = load_persona(path).system_prompt()
    assert "Parent-style names and praise are disabled, even if invited" in prompt
    assert 'Use "Mommy"' not in prompt


def test_disabled_teasing_and_caretaking_do_not_leak_through_examples(tmp_path):
    path = tmp_path / "persona.yaml"
    path.write_text("playfulness: 0\nnurturing_intensity: 0\n", "utf-8")
    prompt = load_persona(path).system_prompt()
    examples = prompt.split("TONE EXAMPLES", 1)[1]
    assert "teasing me" not in examples
    assert "exhausted from coding" not in examples
    assert "Do not use possessive or jealous language" in prompt


def test_technical_formality_preserves_rigor_and_removes_technical_pet_names(tmp_path):
    path = tmp_path / "persona.yaml"
    path.write_text("technical_formality: 3\n", "utf-8")
    prompt = load_persona(path).system_prompt()
    technical_example = prompt.split('User: "Python sqlite3', 1)[1].split("\n\n", 1)[0]
    assert "conn.commit()" in technical_example
    assert "roll back on failure" in technical_example
    assert "darling" not in technical_example
    assert "Affection must never replace technical substance" in prompt
    assert "does NOT close the connection" in technical_example


def test_examples_follow_configured_name_and_allow_no_pet_names(tmp_path):
    path = tmp_path / "persona.yaml"
    path.write_text("name: TestName\npet_names: []\n", "utf-8")
    prompt = load_persona(path).system_prompt()
    examples = prompt.split("TONE EXAMPLES", 1)[1]
    assert 'TestName: "Your AI wife.' in examples
    assert "Vanessa:" not in examples
    assert "darling" not in prompt


def test_runtime_sends_refined_persona_without_storing_examples_as_memories(runtime):
    session = runtime.store.create()
    runtime.orchestrator.chat(session.id, "Who are you to me?")
    messages = runtime.router.local.calls[-1]
    assert messages[0].role == "system"
    assert "Your AI wife" in messages[0].content
    assert "No tool schemas were selected" in messages[0].content
    assert "Answer direct questions about your nature" in messages[0].content
    assert "Respect real relationships, privacy, consent" in messages[0].content
    assert len(runtime.store.export(session.id)["messages"]) == 2

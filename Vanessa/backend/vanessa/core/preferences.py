"""Persist only supported preference fields; preserve original persona/configuration."""

import os
from pathlib import Path
from uuid import uuid4

import yaml

from vanessa.core.settings import read_yaml

PERSONALITY_KEYS = {
    "affection",
    "affection_level",
    "nurturing_intensity",
    "playfulness",
    "assertiveness",
    "romantic_expressiveness",
    "technical_formality",
}
CONVERSATION_KEYS = {"history_turns", "temperature", "tools_enabled"}


def read_overrides(path: Path, allowed: set[str]) -> dict:
    if not path.exists():
        return {}
    values = read_yaml(path)
    if set(values) - allowed:
        raise ValueError("Preference file contains unsupported fields.")
    return values


def write_preferences(path: Path, values: dict):
    path.parent.mkdir(parents=True, exist_ok=True)
    temporary = path.with_name(path.name + "." + uuid4().hex + ".tmp")
    try:
        with temporary.open("x", encoding="utf-8") as handle:
            handle.write(yaml.safe_dump(values, sort_keys=True))
            handle.flush()
            os.fsync(handle.fileno())
        os.replace(temporary, path)
    finally:
        temporary.unlink(missing_ok=True)

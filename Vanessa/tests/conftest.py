import os

import pytest

from vanessa.core.orchestrator import Orchestrator, Runtime
from vanessa.core.persona import load_persona
from vanessa.core.settings import Settings
from vanessa.memory.database import open_database
from vanessa.memory.service import ConversationStore
from vanessa.providers.base import Completion
from vanessa.providers.router import ModelRouter


class FakeProvider:
    def __init__(self):
        self.calls = []
        self.error = None
        self.on_complete = None

    def check(self):
        return ["test-model"]

    def complete(self, messages):
        self.calls.append(messages)
        if self.error:
            raise self.error
        if self.on_complete:
            self.on_complete()
        return Completion(
            "Hello, darling. I'm Vanessa, your AI companion.", "test-model", 10, 12, 30
        )

    def close(self):
        pass


@pytest.fixture(autouse=True)
def isolate_environment(monkeypatch):
    for key in os.environ:
        if key.startswith("VANESSA_") and key != "VANESSA_LIVE_TEST":
            monkeypatch.delenv(key)


@pytest.fixture
def runtime(tmp_path):
    settings = Settings(home=tmp_path, api_token="test-token-with-at-least-24-chars")
    engine = open_database(settings.db_path)
    store = ConversationStore(engine)
    router = ModelRouter(FakeProvider())
    persona = load_persona(tmp_path / "config/persona.yaml")
    instance = Runtime(
        settings, engine, store, router, Orchestrator(settings, persona, store, router)
    )
    yield instance
    instance.close()

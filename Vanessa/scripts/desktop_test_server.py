"""Disposable integration fixture. Never starts against the user's data directory."""

import os
import subprocess
from pathlib import Path

import uvicorn

from vanessa.api.app import create_app
from vanessa.core.orchestrator import build_runtime
from vanessa.core.settings import Settings
from vanessa.memory.records import MemoryDraft
from vanessa.tools.runtime import discover_git


def main():
    project = Path(__file__).resolve().parents[1]
    home = Path(os.environ["VANESSA_E2E_HOME"]).resolve()
    if not home.is_relative_to(project / ".tmp"):
        raise ValueError("Desktop test home must be inside this project's .tmp directory.")
    nonce = os.environ["VANESSA_E2E_NONCE"]
    workspace = home / "approved-demo"
    workspace.mkdir(parents=True, exist_ok=True)
    (workspace / "README.md").write_text(
        "# A little space to build\n\nA harmless desktop verification fixture.\n", encoding="utf-8"
    )
    git = discover_git()
    if git and not (workspace / ".git").exists():
        hooks = home / "empty-hooks"
        hooks.mkdir()
        for arguments in (
            ["init", "-b", "main"],
            ["add", "README.md"],
            [
                "-c",
                "user.name=Vanessa Test",
                "-c",
                "user.email=test@example.invalid",
                "-c",
                "commit.gpgsign=false",
                "commit",
                "-m",
                "Add companion workspace fixture",
            ],
        ):
            subprocess.run(
                [git, "-C", str(workspace), "-c", f"core.hooksPath={hooks}", *arguments],
                check=True,
                stdout=subprocess.DEVNULL,
                stderr=subprocess.DEVNULL,
                shell=False,
                env={
                    **os.environ,
                    "GIT_CONFIG_NOSYSTEM": "1",
                    "GIT_CONFIG_GLOBAL": os.devnull,
                    "GIT_TERMINAL_PROMPT": "0",
                },
            )
    settings = Settings(
        home=home,
        api_token=os.environ["VANESSA_API_TOKEN"],
        workspaces={"demo": workspace},
        discover_vscode=False,
        allow_default_browser=True,
    )
    runtime = build_runtime(settings)
    runtime.store.create("A little catch-up")
    runtime.store.create("Ideas worth making")
    runtime.memories.add(
        MemoryDraft(
            content="I am building Vanessa, my local desktop companion.", category="project"
        )
    )
    runtime.memories.add(
        MemoryDraft(content="I like a calm, lavender interface.", category="personal")
    )
    app = create_app(
        settings,
        runtime=runtime,
        frontend_port=int(os.environ.get("VANESSA_E2E_FRONTEND_PORT", "1420")),
    )

    @app.get("/__test_identity")
    def identity():
        return {"fixture": True, "nonce": nonce}

    try:
        uvicorn.run(
            app,
            host="127.0.0.1",
            port=int(os.environ.get("VANESSA_E2E_BACKEND_PORT", "8765")),
            access_log=False,
        )
    finally:
        runtime.close()


if __name__ == "__main__":
    main()

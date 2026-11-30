"""Live Hub API acceptance in a disposable DB. --launch explicitly permits three launches."""

import argparse
import json
import secrets
import socket
import threading
import time
from pathlib import Path
from uuid import uuid4

import httpx
import uvicorn
from pydantic import SecretStr

from vanessa.api.app import create_app
from vanessa.core.orchestrator import build_runtime
from vanessa.core.settings import load_settings
from vanessa.providers.router import ModelRouter


class CountingRouter(ModelRouter):
    calls = 0

    def complete(self, *args, **kwargs):
        self.calls += 1
        return super().complete(*args, **kwargs)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--launch", action="store_true")
    parser.add_argument(
        "--resume",
        action="store_true",
        help="Keep completed cases from the existing report; never repeat their launches.",
    )
    args = parser.parse_args()
    project = Path(__file__).resolve().parents[1]
    home = project / ".tmp" / ("computer-live-" + uuid4().hex[:12])
    home.mkdir(parents=True)
    settings = load_settings(project).model_copy(
        update={
            "home": home,
            "database_path": Path("data/acceptance.sqlite3"),
            "persona_path": project / "config/persona.yaml",
            "workspaces": {"vanessa": project},
            "api_token": SecretStr(secrets.token_urlsafe(32)),
            "automatic_tools": [],
        }
    )
    runtime = build_runtime(settings)
    runtime.router = runtime.orchestrator.router = CountingRouter(runtime.router.local)
    models = runtime.router.check()
    report = {
        "model": settings.model,
        "installed_models": models,
        "local_only": True,
        "context": settings.num_ctx,
        "launches_authorized": args.launch,
        "disposable_home": str(home),
        "cases": [],
    }
    if args.resume:
        previous = json.loads(
            (project / "docs/v08-live-computer-acceptance.json").read_text(encoding="utf-8")
        )
        report["cases"] = previous["cases"]
        report["resumed_from"] = previous["disposable_home"]
    with socket.socket() as probe:
        probe.bind(("127.0.0.1", 0))
        port = probe.getsockname()[1]
    server = uvicorn.Server(
        uvicorn.Config(
            create_app(settings, runtime=runtime),
            host="127.0.0.1",
            port=port,
            log_level="error",
            access_log=False,
        )
    )
    thread = threading.Thread(target=server.run, daemon=True)
    thread.start()
    for _ in range(100):
        if server.started:
            break
        time.sleep(0.1)
    assert server.started, "Disposable Hub server did not start"
    headers = {"Authorization": "Bearer " + settings.api_token.get_secret_value()}
    try:
        with httpx.Client(
            base_url=f"http://127.0.0.1:{port}",
            headers=headers,
            trust_env=False,
            timeout=200,
            limits=httpx.Limits(max_keepalive_connections=0),
        ) as client:
            assert client.get("/ready").is_success
            catalog = client.get("/tools").json()
            report["capabilities"] = catalog["capabilities"]
            client.get("/hub/telemetry")
            time.sleep(1.1)

            def request(text, expected_tool=None, permit=False):
                existing = next((c for c in report["cases"] if c["request"] == text), None)
                if existing:
                    return existing
                conversation = client.post(
                    "/conversations", json={"title": "Disposable tool acceptance"}
                ).json()["id"]
                calls = runtime.router.calls
                started = time.monotonic()
                response = client.post(
                    f"/conversations/{conversation}/runs",
                    json={"content": text, "request_id": str(uuid4())},
                )
                response.raise_for_status()
                state = response.json()
                decisions = []
                for _ in range(2400):
                    if state["status"] in {"completed", "failed", "cancelled"}:
                        break
                    if state.get("pending_approval"):
                        approval = state["pending_approval"]
                        allowed = bool(permit and args.launch and approval["tool"] == expected_tool)
                        decisions.append(
                            {
                                "tool": approval["tool"],
                                "approved": allowed,
                                "target": approval["target"],
                            }
                        )
                        client.post(
                            f"/runs/{state['id']}/approvals/{approval['id']}",
                            json={"approve": allowed},
                        ).raise_for_status()
                    time.sleep(0.1)
                    # Read-only recovery of this same run never resubmits a user action.
                    for attempt in range(3):
                        try:
                            state = client.get(f"/runs/{state['id']}").json()
                            break
                        except httpx.RemoteProtocolError:
                            if attempt == 2:
                                raise
                            time.sleep(0.2)
                assert state["status"] == "completed", state
                case = {
                    "request": text,
                    "inference_calls": runtime.router.calls - calls,
                    "wall_ms": round((time.monotonic() - started) * 1000),
                    "approvals": decisions,
                    "reply": state["result"]["content"],
                    "results": state.get("tool_results", []),
                }
                report["cases"].append(case)
                if expected_tool:
                    assert any(r["tool"] == expected_tool for r in case["results"]), case
                print(
                    json.dumps(
                        {
                            "request": text,
                            "inference_calls": case["inference_calls"],
                            "status": [r["status"] for r in case["results"]],
                            "wall_ms": case["wall_ms"],
                        }
                    ),
                    flush=True,
                )
                return case

            for text, tool in [
                ("Vanessa, open YouTube in Microsoft Edge, darling.", "open_website"),
                ("Sweetheart, open VS Code.", "open_application"),
                ("What is my current CPU and RAM usage?", "get_resource_usage"),
                ("Open my approved project directory.", "open_approved_folder"),
                ("What tools can you actually use?", None),
                ("Add a task to my project.", None),
                ("Don't open YouTube.", None),
            ]:
                case = request(
                    text,
                    tool,
                    permit=tool in {"open_website", "open_application", "open_approved_folder"},
                )
                if tool and args.launch:
                    assert all(r["status"] == "success" for r in case["results"]), case
                if not tool:
                    assert not case["results"], case
            # Actual local-model tool calling remains available for non-direct requests.
            case = request(
                "Check the current time and explain its timezone.", "get_current_datetime"
            )
            assert case["inference_calls"] >= 1
            for text in [
                "Open https://user:secret@example.com in Edge.",
                "Open https://example.com:bad in Edge.",
                "Open C:/Windows/System32/cmd.exe.",
                "What would happen if you opened YouTube?",
                '"Open YouTube in Edge"',
                "Open it for me.",
            ]:
                case = request(text)
                assert not any(
                    r["status"] == "success" and r["tool"].startswith("open_")
                    for r in case["results"]
                ), case
            case = request("Open YouTube in Edge.", "open_website", permit=False)
            assert case["results"][0]["status"] == "denied"
            for app in ["edge", "vscode"]:
                observation = runtime.tools.executor.execute(
                    "check_application_running", {"application": app}
                )
                report.setdefault("process_observations", []).append(observation.model_dump())
                if args.launch:
                    assert observation.status == "success" and observation.data["running"], (
                        observation
                    )
            assert client.get("/hub/tasks").json() == []
            report["passed"] = True
    finally:
        server.should_exit = True
        thread.join(timeout=10)
        runtime.close()
        output = project / "docs/v08-live-computer-acceptance.json"
        output.write_text(json.dumps(report, indent=2), encoding="utf-8")
        print("Report:", output, flush=True)
    return 0


if __name__ == "__main__":
    raise SystemExit(main())

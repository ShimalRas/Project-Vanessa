"""Real local Hub restart acceptance using a disposable database; no OS launches."""

import json
import os
import secrets
import socket
import subprocess
import sys
import time
from pathlib import Path
from uuid import uuid4

import httpx
import yaml


def main():
    project = Path(__file__).resolve().parents[1]
    home = project / ".tmp" / ("continuity-live-" + uuid4().hex[:12])
    (home / "config").mkdir(parents=True)
    (home / "config/settings.yaml").write_text(
        yaml.safe_dump(
            {
                "model": "qwen3:4b-instruct",
                "discover_vscode": False,
                "workspaces": {},
                "history_turns": 1,
                "num_ctx": 8192,
                "num_predict": 128,
            }
        ),
        encoding="utf-8",
    )
    token = secrets.token_urlsafe(32)
    env = {k: v for k, v in os.environ.items() if not k.startswith("VANESSA_")}
    env["VANESSA_API_TOKEN"] = token
    with socket.socket() as probe:
        probe.bind(("127.0.0.1", 0))
        port = probe.getsockname()[1]
    report = {"disposable_home": str(home), "local_only": True, "context": 8192, "checks": []}
    process = None
    client = httpx.Client(
        base_url=f"http://127.0.0.1:{port}",
        headers={"Authorization": "Bearer " + token},
        trust_env=False,
        timeout=10,
        limits=httpx.Limits(max_keepalive_connections=0),
    )
    log = (home / "backend.log").open("w", encoding="utf-8")

    def start():
        child = subprocess.Popen(
            [
                sys.executable,
                "-B",
                "-m",
                "vanessa",
                "--home",
                str(home),
                "serve",
                "--port",
                str(port),
            ],
            cwd=project,
            env=env,
            stdout=log,
            stderr=subprocess.STDOUT,
            shell=False,
            creationflags=getattr(subprocess, "CREATE_NO_WINDOW", 0),
        )
        for _ in range(100):
            if child.poll() is not None:
                raise RuntimeError("Disposable backend exited; inspect its log.")
            try:
                if client.get("/ready").is_success:
                    return child
            except httpx.HTTPError:
                pass
            time.sleep(0.2)
        child.terminate()
        child.wait(timeout=10)
        raise RuntimeError("Disposable backend readiness failed")

    def stop(child):
        child.terminate()
        child.wait(timeout=10)

    def send(cid, content, allow=False):
        response = client.post(
            f"/conversations/{cid}/runs", json={"content": content, "request_id": str(uuid4())}
        )
        response.raise_for_status()
        state = response.json()
        decisions = []
        for _ in range(1800):
            if state["status"] in {"completed", "failed", "cancelled"}:
                break
            if approval := state.get("pending_approval"):
                decisions.append(approval)
                client.post(
                    f"/runs/{state['id']}/approvals/{approval['id']}", json={"approve": allow}
                ).raise_for_status()
            time.sleep(0.1)
            state = client.get(f"/runs/{state['id']}").json()
        assert state["status"] == "completed", state.get("error")
        return state, decisions

    try:
        process = start()
        created = client.post("/hub/projects", json={"name": "Vanessa Hub", "status": "active"})
        created.raise_for_status()
        project_id = created.json()["id"]
        cid = client.post("/conversations", json={"title": "Continuity verification"}).json()["id"]
        state, _ = send(cid, "Add a task to my project.")
        assert "Which project" in state["result"]["content"]
        report["checks"].append("clarification_persisted")
        stop(process)
        process = None
        process = start()
        state, approvals = send(cid, "Vanessa Hub. Test the approval flow.", True)
        assert len(approvals) == 1 and approvals[0]["arguments"]["project_id"] == project_id
        assert approvals[0]["arguments"]["title"] == "Test the approval flow"
        [receipt] = state["tool_results"]
        assert receipt["status"] == "success" and receipt["data"]["verified_in_storage"]
        task_id = receipt["data"]["task"]["id"]
        assert (
            client.post(
                f"/runs/{state['id']}/approvals/{approvals[0]['id']}", json={"approve": True}
            ).status_code
            == 409
        )
        report["checks"].extend(
            [
                "process_restart_resumed_details",
                "fresh_exact_approval",
                "single_use_approval",
                "task_verified_in_storage",
            ]
        )
        state, _ = send(cid, "Try again.", True)
        assert "No duplicate" in state["result"]["content"]
        records = client.get("/hub/tasks").json()
        assert len(records) == 1 and records[0]["id"] == task_id
        report["checks"].append("retry_did_not_duplicate_task")
        state, _ = send(cid, "Add a task to my project.")
        state, approvals = send(cid, "A denied task", False)
        assert (
            state["tool_results"][0]["status"] == "denied"
            and len(client.get("/hub/tasks").json()) == 1
        )
        report["checks"].append("permission_denial_did_not_write")
        state, _ = send(cid, "Please greet me briefly.")
        assert state["result"]["model"] == "qwen3:4b-instruct"
        report["checks"].append("real_local_inference_after_restart")
        context = client.get(f"/conversations/{cid}/context").json()
        assert context["summary"]["verified_facts"] is False and context["summary"]["sources"]
        report["checks"].append("source_linked_excerpts_separate_from_facts")
        report.update(
            passed=True,
            task_id=task_id,
            model=state["result"]["model"],
            summary_sources=context["summary"]["sources"],
        )
    finally:
        if process and process.poll() is None:
            stop(process)
        client.close()
        log.close()
        path = project / "docs/v081-live-continuity.json"
        path.write_text(json.dumps(report, indent=2), encoding="utf-8")
        print(
            json.dumps(
                {
                    "passed": report.get("passed", False),
                    "checks": report["checks"],
                    "report": str(path),
                }
            )
        )


if __name__ == "__main__":
    main()

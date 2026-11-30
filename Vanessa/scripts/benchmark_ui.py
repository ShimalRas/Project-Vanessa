"""Matched browser observations using disposable backend data and frozen/current web builds."""

import json
import os
import secrets
import socket
import subprocess
import sys
import time
from pathlib import Path

import httpx


def main():
    root = Path(__file__).resolve().parents[1]
    checkpoint = Path((root / ".tmp/performance-v071-current.txt").read_text().strip())
    node = (
        Path.home() / ".cache/codex-runtimes/codex-primary-runtime/dependencies/node/bin/node.exe"
    )
    for port in [1420, 8765]:
        with socket.socket() as probe:
            if probe.connect_ex(("127.0.0.1", port)) == 0:
                raise RuntimeError("Hub ports must be free; no existing process is stopped.")
    for label, dist in [
        ("before", checkpoint / "before-web/desktop/dist"),
        ("after", root / "desktop/dist"),
    ]:
        home = checkpoint / ("ui-" + label)
        home.mkdir(exist_ok=True)
        env = {k: v for k, v in os.environ.items() if not k.startswith("VANESSA_")}
        env.update(
            VANESSA_E2E_HOME=str(home),
            VANESSA_E2E_NONCE=secrets.token_hex(12),
            VANESSA_API_TOKEN=secrets.token_urlsafe(32),
        )
        processes = []
        with (
            (home / "backend.log").open("w") as backend,
            (home / "frontend.log").open("w") as frontend,
        ):
            try:
                processes.append(
                    subprocess.Popen(
                        [sys.executable, "-B", str(root / "scripts/desktop_test_server.py")],
                        cwd=root,
                        env=env,
                        stdout=backend,
                        stderr=subprocess.STDOUT,
                        creationflags=getattr(subprocess, "CREATE_NO_WINDOW", 0),
                    )
                )
                code = (
                    "import sys;sys.path.insert(0,'scripts');"
                    "from serve_hub import create_frontend;import uvicorn;from pathlib import Path;"
                    "uvicorn.run(create_frontend(Path(sys.argv[1])),host='127.0.0.1',"
                    "port=1420,access_log=False)"
                )
                processes.append(
                    subprocess.Popen(
                        [sys.executable, "-B", "-c", code, str(dist)],
                        cwd=root,
                        env=env,
                        stdout=frontend,
                        stderr=subprocess.STDOUT,
                        creationflags=getattr(subprocess, "CREATE_NO_WINDOW", 0),
                    )
                )
                with httpx.Client(trust_env=False, timeout=2) as client:
                    for _ in range(100):
                        if any(p.poll() is not None for p in processes):
                            raise RuntimeError("Fixture startup failed; inspect local logs")
                        try:
                            r = client.get(
                                "http://127.0.0.1:8765/__test_identity",
                                headers={"Authorization": "Bearer " + env["VANESSA_API_TOKEN"]},
                            )
                            ui = client.get("http://127.0.0.1:1420/")
                            if (
                                r.is_success
                                and r.json().get("nonce") == env["VANESSA_E2E_NONCE"]
                                and ui.is_success
                            ):
                                break
                        except httpx.HTTPError:
                            pass
                        time.sleep(0.2)
                result = subprocess.run(
                    [str(node), str(root / "scripts/benchmark_ui.cjs")],
                    cwd=root,
                    env=env,
                    capture_output=True,
                    text=True,
                    timeout=90,
                    check=True,
                )
                data = json.loads(result.stdout)
                (checkpoint / ("ui-" + label + ".json")).write_text(json.dumps(data, indent=2))
                print(label, json.dumps(data), flush=True)
            finally:
                for p in reversed(processes):
                    if p.poll() is None:
                        p.terminate()
                        p.wait(timeout=15)


if __name__ == "__main__":
    main()

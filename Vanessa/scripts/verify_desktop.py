"""Build and exercise a disposable desktop test home with installed Microsoft Edge."""

import argparse
import os
import secrets
import shutil
import socket
import subprocess
import sys
import time
from pathlib import Path
from uuid import uuid4

import httpx


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument(
        "--live", action="store_true", help="Also test the actual local Ollama model"
    )
    parser.add_argument("--grep", help="Run only matching checks after a diagnosed failure")
    arguments = parser.parse_args()
    project = Path(__file__).resolve().parents[1]

    def free_port():
        with socket.socket() as probe:
            probe.bind(("127.0.0.1", 0))
            return probe.getsockname()[1]

    backend_port, frontend_port = free_port(), free_port()
    while frontend_port == backend_port:
        frontend_port = free_port()
    node = shutil.which("node") or str(
        Path.home() / ".cache/codex-runtimes/codex-primary-runtime/dependencies/node/bin/node.exe"
    )
    if not Path(node).is_file():
        parser.error("Node.js is unavailable. Install Node with npm and reopen PowerShell.")
    home = project / ".tmp" / ("desktop-e2e-" + uuid4().hex[:12])
    home.mkdir(parents=True)
    environment = {
        **os.environ,
        "PLAYWRIGHT_JSON_OUTPUT_FILE": str(home / "results.json"),
        "VANESSA_E2E_HOME": str(home),
        "VANESSA_E2E_BACKEND_PORT": str(backend_port),
        "VANESSA_E2E_FRONTEND_PORT": str(frontend_port),
        "VITE_VANESSA_API_URL": f"http://127.0.0.1:{backend_port}",
        "VANESSA_E2E_NONCE": uuid4().hex,
        "VANESSA_API_TOKEN": secrets.token_urlsafe(32),
        "VANESSA_E2E_LIVE": "1" if arguments.live else "0",
        "PATH": str(Path(node).parent) + os.pathsep + os.environ.get("PATH", ""),
    }
    # Remove inherited Vanessa config overrides so fixture settings cannot target real data.
    for key in list(environment):
        if key.startswith("VANESSA_") and key not in {
            "VANESSA_E2E_HOME",
            "VANESSA_E2E_BACKEND_PORT",
            "VANESSA_E2E_FRONTEND_PORT",
            "VANESSA_E2E_NONCE",
            "VANESSA_API_TOKEN",
            "VANESSA_E2E_LIVE",
        }:
            del environment[key]
    check = subprocess.run(
        [
            node,
            str(project / ".tools/npm/package/bin/npm-cli.js"),
            "run",
            "build",
            "--",
            "--outDir",
            str(home / "ui-dist"),
        ],
        cwd=project / "desktop",
        env=environment,
        shell=False,
    )
    if check.returncode:
        return check.returncode
    index = home / "ui-dist/index.html"
    index.write_text(
        index.read_text(encoding="utf-8")
        .replace(":8765", f":{backend_port}")
        .replace(":1420", f":{frontend_port}"),
        encoding="utf-8",
    )
    processes = []
    with (
        (home / "backend.log").open("w", encoding="utf-8") as backend_log,
        (home / "frontend.log").open("w", encoding="utf-8") as frontend_log,
    ):
        try:
            processes.append(
                subprocess.Popen(
                    [sys.executable, str(project / "scripts/desktop_test_server.py")],
                    cwd=project,
                    env=environment,
                    stdout=backend_log,
                    stderr=subprocess.STDOUT,
                    shell=False,
                    creationflags=getattr(subprocess, "CREATE_NO_WINDOW", 0),
                )
            )
            processes.append(
                subprocess.Popen(
                    [
                        sys.executable,
                        "-B",
                        str(project / "scripts/serve_hub.py"),
                        "--port",
                        str(frontend_port),
                        "--backend-port",
                        str(backend_port),
                        "--directory",
                        str(home / "ui-dist"),
                    ],
                    cwd=project / "desktop",
                    env=environment,
                    stdout=frontend_log,
                    stderr=subprocess.STDOUT,
                    shell=False,
                    creationflags=getattr(subprocess, "CREATE_NO_WINDOW", 0),
                )
            )
            ready = False
            with httpx.Client(trust_env=False, timeout=2) as client:
                for _ in range(100):
                    if any(process.poll() is not None for process in processes):
                        break
                    try:
                        backend = client.get(
                            f"http://127.0.0.1:{backend_port}/__test_identity",
                            headers={"Authorization": "Bearer " + environment["VANESSA_API_TOKEN"]},
                        )
                        frontend = client.get(f"http://127.0.0.1:{frontend_port}")
                        if (
                            backend.is_success
                            and backend.json().get("nonce") == environment["VANESSA_E2E_NONCE"]
                            and frontend.is_success
                        ):
                            ready = True
                            break
                    except httpx.HTTPError:
                        pass
                    time.sleep(0.1)
            if not ready:
                print(f"Fixture did not start. Inspect {home.name}/backend.log and frontend.log.")
                return 1
            return subprocess.run(
                [
                    node,
                    str(project / "desktop/node_modules/@playwright/test/cli.js"),
                    "test",
                    "--max-failures=1",
                    "--reporter=list,json",
                    *(["--grep", arguments.grep] if arguments.grep else []),
                ],
                cwd=project / "desktop",
                env=environment,
                shell=False,
            ).returncode
        finally:
            for process in processes:
                if process.poll() is None:
                    process.terminate()
                    try:
                        process.wait(timeout=10)
                    except subprocess.TimeoutExpired:
                        process.kill()
                        process.wait(timeout=5)
            print(f"Disposable test data retained at .tmp/{home.name}; no user database was used.")


if __name__ == "__main__":
    raise SystemExit(main())

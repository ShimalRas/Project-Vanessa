"""Supervise the local PWA services with existing trusted Python/Ollama runtimes."""

import argparse
import json
import os
import secrets
import signal
import socket
import subprocess
import sys
import time
from contextlib import ExitStack
from datetime import UTC, datetime
from pathlib import Path
from uuid import UUID, uuid4

import httpx

from vanessa.core.errors import ProviderError
from vanessa.core.settings import load_settings
from vanessa.providers.ollama import LocalOllamaProvider


def listening(port):
    with socket.socket() as probe:
        probe.settimeout(0.5)
        return probe.connect_ex(("127.0.0.1", port)) == 0


def stop(process):
    if process.poll() is not None:
        return
    try:
        process.send_signal(signal.CTRL_BREAK_EVENT if os.name == "nt" else signal.SIGINT)
        process.wait(timeout=12)
    except (OSError, subprocess.TimeoutExpired):
        process.terminate()
        try:
            process.wait(timeout=5)
        except subprocess.TimeoutExpired:
            process.kill()
            process.wait(timeout=5)


def existing_hub(project):
    try:
        path = project / ".tmp/hub-service-status.json"
        if path.stat().st_size > 8192:
            return False
        status = json.loads(path.read_text(encoding="utf-8"))
        instance = str(UUID(status["instance_id"]))
        if status.get("stopped_utc"):
            return False
        with httpx.Client(trust_env=False, timeout=3, follow_redirects=False) as client:
            frontend = client.get("http://127.0.0.1:1420/manifest.webmanifest")
            backend = client.get("http://127.0.0.1:8765/health")
            return (
                frontend.is_success
                and frontend.json().get("name") == "VANESSA HUB"
                and backend.status_code in {200, 401}
                and all(
                    r.headers.get("X-Vanessa-Instance") == instance for r in [frontend, backend]
                )
            )
    except (OSError, KeyError, ValueError, httpx.HTTPError):
        return False


def open_hub(app_window=False):
    candidates = [
        Path(os.environ.get(name, fallback)) / "Microsoft/Edge/Application/msedge.exe"
        for name, fallback in [
            ("ProgramFiles(x86)", "C:/Program Files (x86)"),
            ("ProgramFiles", "C:/Program Files"),
        ]
    ]
    edge = next((p for p in candidates if p.is_file()), None)
    if edge:
        subprocess.Popen(
            [str(edge), "--app=http://127.0.0.1:1420/" if app_window else "http://127.0.0.1:1420/"],
            shell=False,
        )
    else:
        print("Open http://127.0.0.1:1420/ in Edge.", flush=True)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument(
        "--no-open", action="store_true", help="Start services without opening Edge"
    )
    parser.add_argument(
        "--app-window",
        action="store_true",
        help="Open a standalone Edge app window; this does not install the PWA",
    )
    parser.add_argument(
        "--check-only",
        action="store_true",
        help="Check configured local Ollama and already-running service connectivity",
    )
    parser.add_argument(
        "--open-existing",
        action="store_true",
        help="Verify and reopen the running Hub without creating another service or token",
    )
    args = parser.parse_args()
    if os.name == "nt":

        def interrupt(_signal, _frame):
            raise KeyboardInterrupt

        signal.signal(signal.SIGBREAK, interrupt)
    project = Path(__file__).resolve().parents[1]
    settings = load_settings(project)
    if args.check_only:
        with LocalProviderCheck(settings) as provider:
            provider.check(timeout=5)
        result = {
            "ollama": "verified local model available",
            "frontend_listening": listening(1420),
            "backend_listening": listening(8765),
            "local_only": True,
            "native_compilation": False,
        }
        if settings.api_token and result["backend_listening"]:
            with httpx.Client(trust_env=False, timeout=5) as client:
                result["authenticated_backend_health"] = client.get(
                    "http://127.0.0.1:8765/health",
                    headers={"Authorization": "Bearer " + settings.api_token.get_secret_value()},
                ).is_success
        print(json.dumps(result, indent=2))
        return 0
    if existing_hub(project):
        with LocalProviderCheck(settings) as provider:
            provider.check(timeout=5)
        print(
            "Reusing the verified running Vanessa Hub. Use the token in its "
            "original terminal; no duplicate services started.",
            flush=True,
        )
        if not args.no_open:
            open_hub(args.app_window)
        return 0
    if args.open_existing:
        parser.error(
            "No matching running Hub was verified. Check the original "
            "terminal, or start Vanessa normally."
        )
    for port in [1420, 8765]:
        if listening(port):
            parser.error(
                f"Port {port} is already in use. Reuse the existing Hub terminal, "
                "or stop that service first. A second backend will not be started."
            )
    if not (project / "desktop/dist/manifest.webmanifest").is_file():
        parser.error(
            "Production frontend is missing. Run powershell -NoProfile -File "
            ".\\scripts\\desktop.ps1 -Task build first."
        )
    environment = {
        **os.environ,
        "VANESSA_API_TOKEN": os.environ.get("VANESSA_API_TOKEN") or secrets.token_urlsafe(32),
        "PYTHONDONTWRITEBYTECODE": "1",
        "VANESSA_INSTANCE_ID": str(uuid4()),
    }
    if len(environment["VANESSA_API_TOKEN"]) < 24:
        parser.error("Configured local application token is too short.")
    home = project / ".tmp" / ("hub-runtime-" + uuid4().hex[:10])
    home.mkdir(parents=True)
    processes = []

    with ExitStack() as stack:
        try:
            started_ollama = not listening(11434)
            if started_ollama:
                ollama = Path.home() / "AppData/Local/Programs/Ollama/ollama.exe"
                if not ollama.is_file():
                    parser.error(
                        "Installed Ollama is unavailable. Start the existing Ollama service "
                        "first; no model downloads are performed."
                    )
                local_env = {
                    k: v
                    for k, v in os.environ.items()
                    if not k.startswith("VANESSA_")
                    and k.upper() not in {"HTTP_PROXY", "HTTPS_PROXY", "ALL_PROXY"}
                }
                local_env.update(OLLAMA_HOST="127.0.0.1:11434", OLLAMA_NO_CLOUD="1")
                version = subprocess.run(
                    [str(ollama), "--version"],
                    capture_output=True,
                    text=True,
                    timeout=10,
                    shell=False,
                )
                if "0.40.15" in version.stdout + version.stderr:
                    local_env.update(
                        OLLAMA_NUM_PARALLEL="1",
                        OLLAMA_MAX_LOADED_MODELS="1",
                        OLLAMA_CONTEXT_LENGTH=str(settings.num_ctx),
                        OLLAMA_KEEP_ALIVE=str(settings.keep_alive_seconds) + "s",
                    )
                # Flash Attention and KV quantization retain the server defaults.
                # Experiments never become automatic settings.

                out = stack.enter_context((home / "ollama.log").open("w", encoding="utf-8"))
                processes.append(
                    subprocess.Popen(
                        [str(ollama), "serve"],
                        cwd=project,
                        env=local_env,
                        stdout=out,
                        stderr=subprocess.STDOUT,
                        shell=False,
                        creationflags=getattr(subprocess, "CREATE_NEW_PROCESS_GROUP", 0),
                    )
                )
                for _ in range(100):
                    if listening(11434):
                        break
                    if processes[-1].poll() is not None:
                        raise RuntimeError(
                            "Ollama exited during startup. Inspect its local startup log."
                        )
                    time.sleep(0.2)
            with LocalProviderCheck(settings) as provider:
                deadline = time.monotonic() + (90 if started_ollama else 5)
                while True:
                    try:
                        provider.check(timeout=5)
                        break
                    except ProviderError as exc:
                        if time.monotonic() >= deadline or not any(
                            word in str(exc) for word in ("Cannot reach", "timed out")
                        ):
                            raise
                        print(
                            "Waiting for the installed local Ollama service to finish startup...",
                            flush=True,
                        )
                        time.sleep(1)
            for name, command, cwd in [
                (
                    "backend",
                    [
                        sys.executable,
                        "-B",
                        "-m",
                        "vanessa",
                        "--home",
                        str(project),
                        "serve",
                        "--port",
                        "8765",
                    ],
                    project,
                ),
                (
                    "frontend",
                    [sys.executable, "-B", str(project / "scripts/serve_hub.py")],
                    project / "desktop",
                ),
            ]:
                out = stack.enter_context((home / (name + ".log")).open("w", encoding="utf-8"))
                processes.append(
                    subprocess.Popen(
                        command,
                        cwd=cwd,
                        env=environment,
                        stdout=out,
                        stderr=subprocess.STDOUT,
                        shell=False,
                        creationflags=getattr(subprocess, "CREATE_NEW_PROCESS_GROUP", 0),
                    )
                )
            ready = False
            with httpx.Client(trust_env=False, timeout=3) as client:
                for _ in range(100):
                    if any(p.poll() is not None for p in processes):
                        raise RuntimeError(
                            "A local service exited during startup. Inspect " + str(home)
                        )
                    try:
                        api = client.get(
                            "http://127.0.0.1:8765/health",
                            headers={"Authorization": "Bearer " + environment["VANESSA_API_TOKEN"]},
                        )
                        ui = client.get("http://127.0.0.1:1420/manifest.webmanifest")
                        if (
                            api.is_success
                            and ui.is_success
                            and ui.json().get("name") == "VANESSA HUB"
                        ):
                            ready = True
                            break
                    except (httpx.HTTPError, ValueError):
                        pass
                    time.sleep(0.2)
            if not ready:
                raise RuntimeError(
                    "Local backend/frontend readiness timed out. Inspect " + str(home)
                )
            status = {
                "instance_id": environment["VANESSA_INSTANCE_ID"],
                "started_utc": datetime.now(UTC).isoformat(),
                "url": "http://127.0.0.1:1420/",
                "pids": [p.pid for p in processes],
                "model": settings.model,
                "local_only": True,
                "native_compilation": False,
                "logs": str(home),
            }
            (project / ".tmp/hub-service-status.json").write_text(
                json.dumps(status, indent=2), encoding="utf-8"
            )
            print("VANESSA HUB - http://127.0.0.1:1420/", flush=True)
            print(
                "LOCAL-ONLY | Ollama "
                + settings.model
                + " | Cloud DISABLED | Paid fallback DISABLED",
                flush=True,
            )
            print(
                "Local application token (authentication only; not an inference API key):",
                flush=True,
            )
            print(environment["VANESSA_API_TOKEN"], flush=True)
            print(
                (
                    "Token is held in process memory, not saved to logs or browser storage."
                    " Keep it private."
                ),
                flush=True,
            )
            print(
                (
                    "Install using Edge > Apps > Install this site as an app. Keep this "
                    "terminal open. Ctrl+C stops only services started here."
                ),
                flush=True,
            )
            if not args.no_open:
                open_hub(args.app_window)
            while all(p.poll() is None for p in processes):
                time.sleep(0.5)
            raise RuntimeError(
                "A supervised service stopped. All services started by this launcher "
                "will shut down."
            )
        except KeyboardInterrupt:
            print("Stopping Vanessa Hub services...", flush=True)
            return 0
        except (RuntimeError, ProviderError, OSError) as exc:
            print(str(exc), file=sys.stderr)
            return 1
        finally:
            # Reverse order: UI, backend (cancels runs/closes SQLite), then only our Ollama child.
            for process in reversed(processes):
                stop(process)
            path = project / ".tmp/hub-service-status.json"
            if path.exists():
                data = json.loads(path.read_text(encoding="utf-8"))
                data["stopped_utc"] = datetime.now(UTC).isoformat()
                path.write_text(json.dumps(data, indent=2), encoding="utf-8")


class LocalProviderCheck:
    def __init__(self, settings):
        self.provider = LocalOllamaProvider(settings)

    def __enter__(self):
        return self.provider

    def __exit__(self, *_):
        self.provider.close()


if __name__ == "__main__":
    try:
        raise SystemExit(main())
    except (ProviderError, OSError) as exc:
        print(str(exc), file=sys.stderr)
        raise SystemExit(1) from None

"""Isolated experiments; the regular Ollama environment is never changed."""

import os
import subprocess
import sys
import time
from pathlib import Path

import httpx

from vanessa.core.settings import load_settings
from vanessa.providers.ollama import LocalOllamaProvider


def main():
    root = Path(__file__).resolve().parents[1]
    directory = Path((root / ".tmp/performance-v071-current.txt").read_text().strip())
    settings = load_settings(root)
    exe = Path.home() / "AppData/Local/Programs/Ollama/ollama.exe"
    with httpx.Client(trust_env=False, timeout=5) as client:
        assert client.get(settings.ollama_url + "/api/version").json()["version"] == "0.40.15", (
            "Unverified version; no settings changed"
        )
        try:
            client.get("http://127.0.0.1:11435/api/version")
            raise RuntimeError("Experimental port already occupied")
        except httpx.ConnectError:
            pass
    provider = LocalOllamaProvider(settings)
    try:
        provider.set_residency(False)
        for label, flash, cache in [
            ("flash-off-f16", "0", "f16"),
            ("flash-on-f16", "1", "f16"),
            ("flash-on-q8", "1", "q8_0"),
            ("flash-on-q4", "1", "q4_0"),
        ]:
            env = {
                k: v
                for k, v in os.environ.items()
                if not k.startswith(("OLLAMA_", "VANESSA_"))
                and k.upper() not in {"HTTP_PROXY", "HTTPS_PROXY", "ALL_PROXY"}
            }
            env.update(
                OLLAMA_HOST="127.0.0.1:11435",
                OLLAMA_NO_CLOUD="1",
                OLLAMA_NUM_PARALLEL="1",
                OLLAMA_MAX_LOADED_MODELS="1",
                OLLAMA_FLASH_ATTENTION=flash,
                OLLAMA_KV_CACHE_TYPE=cache,
                OLLAMA_VULKAN="0",
            )
            with (directory / (label + "-server.log")).open("w", encoding="utf-8") as log:
                proc = subprocess.Popen(
                    [str(exe), "serve"],
                    env=env,
                    stdout=log,
                    stderr=subprocess.STDOUT,
                    shell=False,
                    creationflags=getattr(subprocess, "CREATE_NO_WINDOW", 0),
                )
                try:
                    ready = False
                    with httpx.Client(trust_env=False, timeout=3) as client:
                        for _ in range(45):
                            if proc.poll() is not None:
                                raise RuntimeError(
                                    "Experimental server stopped; inspect "
                                    + str(directory / (label + "-server.log"))
                                )
                            try:
                                if client.get("http://127.0.0.1:11435/api/version").is_success:
                                    ready = True
                                    break
                            except httpx.HTTPError:
                                pass
                            time.sleep(1)
                    if not ready:
                        raise RuntimeError("Experimental service readiness timed out")
                    subprocess.run(
                        [
                            sys.executable,
                            "-B",
                            str(root / "scripts/benchmark_hub.py"),
                            "--label",
                            label,
                            "--url",
                            "http://127.0.0.1:11435",
                            "--context",
                            "8192",
                        ],
                        cwd=root,
                        check=True,
                        timeout=300,
                    )
                finally:
                    try:
                        with httpx.Client(trust_env=False, timeout=30) as client:
                            client.post(
                                "http://127.0.0.1:11435/api/generate",
                                json={
                                    "model": settings.model,
                                    "prompt": "",
                                    "stream": False,
                                    "keep_alive": 0,
                                },
                            )
                    finally:
                        proc.terminate()
                        proc.wait(timeout=15)
    finally:
        settings.num_ctx = 8192
        provider.set_residency(True)
        provider.close()
    print(
        "Experiments complete; regular Ollama restored to 8192 context. "
        "Experimental flags were not applied to it."
    )


if __name__ == "__main__":
    main()

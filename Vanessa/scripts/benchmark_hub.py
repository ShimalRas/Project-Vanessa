"""Reproducible local Hub backend benchmark with disposable SQLite records."""

import argparse
import json
import time
from pathlib import Path
from uuid import uuid4

from vanessa.core.control import RequestControl, request_scope
from vanessa.core.orchestrator import build_runtime
from vanessa.core.settings import load_settings
from vanessa.hub.telemetry import Telemetry

CASES = [
    ("arithmetic", "Reply with only the number: what is 17 times 19?", "323"),
    (
        "code",
        (
            "Write a Python function named square that returns n multiplied by "
            "n. Use one code block, no explanation."
        ),
        "def square",
    ),
    ("identity", "Tell me your name and briefly greet me in one sentence.", "vanessa"),
]


def measure(runtime):
    rows = []
    provider = runtime.router.local
    for round in range(2):
        for name, prompt, expected in CASES:
            events = []
            started = time.perf_counter()
            first = None

            def emit(kind, data, started=started, events=events):
                nonlocal first
                if kind == "delta" and first is None:
                    first = (time.perf_counter() - started) * 1000
                if kind in {"inference_metrics", "context_budget"}:
                    events.append({"event": kind, "data": data})

            session = runtime.store.create("Disposable benchmark " + name)
            with request_scope(RequestControl(emit, request_id=str(uuid4()))):
                reply = runtime.orchestrator.chat(session.id, prompt, source="benchmark")
            wall_ms = round_number((time.perf_counter() - started) * 1000)
            residency = provider._request("GET", "/api/ps")
            metrics = next(
                (e["data"] for e in reversed(events) if e["event"] == "inference_metrics"), {}
            )
            rows.append(
                {
                    "case": name,
                    "round": round,
                    "wall_ms": wall_ms,
                    "ttft_ms": round_number(first),
                    "tokens_per_second": round_number(
                        reply.output_tokens / (metrics["generation_ms"] / 1000)
                    )
                    if metrics.get("generation_ms")
                    else None,
                    "output_tokens": reply.output_tokens,
                    "input_tokens": reply.input_tokens,
                    "quality_pass": expected in reply.content.lower(),
                    "answer": reply.content,
                    "residency": residency,
                    "metrics": metrics,
                    "context_budget": next(
                        (e["data"] for e in events if e["event"] == "context_budget"), None
                    ),
                }
            )
    return rows


def round_number(v):
    return round(v, 2) if v is not None else None


def main():
    p = argparse.ArgumentParser()
    p.add_argument("--label", required=True)
    p.add_argument("--url")
    p.add_argument("--context", type=int)
    p.add_argument("--settings-home", type=Path)
    a = p.parse_args()
    root = Path(__file__).resolve().parents[1]
    checkpoint = Path((root / ".tmp/performance-v071-current.txt").read_text().strip())
    home = checkpoint / ("fixture-" + a.label)
    home.mkdir(exist_ok=True)
    settings = load_settings(a.settings_home or root).model_copy(
        update={
            "home": home,
            "persona_path": root / "config/persona.yaml",
            "database_path": Path("benchmark.sqlite3"),
            "workspaces": {},
            "discover_vscode": False,
            "temperature": 0,
            "num_predict": 96,
        }
    )
    if a.url:
        settings.ollama_url = a.url
    if a.context:
        settings.num_ctx = a.context
    runtime = build_runtime(settings)
    try:
        version = runtime.router.local._request("GET", "/api/version")
        rows = measure(runtime)
        result = {
            "label": a.label,
            "ollama": version,
            "context": settings.num_ctx,
            "temperature": 0,
            "num_predict": 96,
            "scope": (
                "Actual Hub orchestrator/provider streaming path; synthetic "
                "disposable conversations; TTFT excludes browser/SSE delivery"
            ),
            "rows": rows,
            "telemetry": Telemetry(root).sample(),
        }
        (checkpoint / (a.label + ".json")).write_text(json.dumps(result, indent=2))
        print(
            json.dumps(
                {
                    "label": a.label,
                    "context": settings.num_ctx,
                    "quality": sum(r["quality_pass"] for r in rows),
                    "samples": len(rows),
                    "first_wall_ms": rows[0]["wall_ms"],
                    "warm_wall_ms": [r["wall_ms"] for r in rows[3:]],
                    "warm_ttft_ms": [r["ttft_ms"] for r in rows[3:]],
                    "gpu": rows[-1]["residency"],
                }
            )
        )
    finally:
        runtime.close()


if __name__ == "__main__":
    main()

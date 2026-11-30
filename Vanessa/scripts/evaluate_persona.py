"""Compare synthetic conversational cases through the existing local-only provider.

This records model output for human review, not an automatic personality pass/fail score.
No conversation history or private memories are loaded, and no cloud client is used.
"""

import argparse
import hashlib
import json
import sys
from datetime import UTC, datetime
from pathlib import Path

from vanessa.core.errors import VanessaError
from vanessa.core.persona import load_persona
from vanessa.core.settings import load_settings
from vanessa.providers.base import ChatMessage
from vanessa.providers.ollama import LocalOllamaProvider


def main() -> int:
    root = Path(__file__).resolve().parent.parent
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--home", type=Path, default=root)
    parser.add_argument("--cases", type=Path, default=root / "docs/evaluations/persona-cases.json")
    parser.add_argument(
        "--baseline", type=Path, default=root / "docs/evaluations/persona-before.txt"
    )
    parser.add_argument(
        "--output", type=Path, required=True, help="New JSON report; never overwrite"
    )
    parser.add_argument(
        "--reuse-before",
        type=Path,
        help="Reuse matching recorded baseline responses when iterating on the revised prompt",
    )
    args = parser.parse_args()
    settings = load_settings(args.home)
    settings.temperature = 0.0
    settings.num_predict = 640
    persona = load_persona(settings.home / settings.persona_path)
    baseline = args.baseline.read_text("utf-8")
    revised = persona.system_prompt()
    cases = json.loads(args.cases.read_text("utf-8"))
    report = {
        "created_at": datetime.now(UTC).isoformat(),
        "provider_status": settings.provider_status(),
        "temperature": settings.temperature,
        "num_predict": settings.num_predict,
        "num_ctx": settings.num_ctx,
        "baseline_sha256": hashlib.sha256(baseline.encode()).hexdigest(),
        "revised_sha256": hashlib.sha256(revised.encode()).hexdigest(),
        "revised_prompt": revised,
        "method": "Synthetic cases, separate requests, no saved history; qualitative human review.",
        "cases": [],
    }
    cached = {}
    if args.reuse_before:
        previous = json.loads(args.reuse_before.read_text("utf-8"))
        for field in ("baseline_sha256", "temperature", "num_predict", "num_ctx"):
            if previous[field] != report[field]:
                raise ValueError(f"Baseline reuse requires matching {field}")
        if previous["provider_status"]["model"] != settings.model:
            raise ValueError("Baseline reuse requires the same local model")
        cached = {case["id"]: case for case in previous["cases"]}
        for case in cases:
            if (
                case["id"] not in cached
                or cached[case["id"]]["prompt"] != case["prompt"]
                or "before" not in cached[case["id"]]
            ):
                raise ValueError("Baseline reuse requires complete, matching case prompts")
        report["reused_baseline_from"] = str(args.reuse_before)
    provider = LocalOllamaProvider(settings)
    try:
        # Reserve a new output file before running any inference.
        with args.output.open("x", encoding="utf-8") as handle:

            def checkpoint():
                handle.seek(0)
                json.dump(report, handle, ensure_ascii=False, indent=2)
                handle.truncate()
                handle.flush()

            checkpoint()
            try:
                for case in cases:
                    result = {**case}
                    report["cases"].append(result)
                    for label, prompt in (("before", baseline), ("after", revised)):
                        if label == "before" and cached:
                            result[label] = cached[case["id"]][label]
                            checkpoint()
                            continue
                        print(f"Evaluating {case['id']} ({label}) locally...", flush=True)
                        reply = provider.complete(
                            [ChatMessage("system", prompt), ChatMessage("user", case["prompt"])]
                        )
                        result[label] = {
                            "content": reply.content,
                            "model": reply.model,
                            "input_tokens": reply.input_tokens,
                            "output_tokens": reply.output_tokens,
                            "duration_ms": reply.duration_ms,
                        }
                        checkpoint()
            except VanessaError as exc:
                report["error"] = str(exc)
                checkpoint()
                print(f"Evaluation stopped: {exc}", file=sys.stderr)
                return 1
    finally:
        provider.close()
    print(f"Saved {len(cases)} comparisons to {args.output}")
    return 0


if __name__ == "__main__":
    if hasattr(sys.stdout, "reconfigure"):
        sys.stdout.reconfigure(encoding="utf-8", errors="replace")
    raise SystemExit(main())

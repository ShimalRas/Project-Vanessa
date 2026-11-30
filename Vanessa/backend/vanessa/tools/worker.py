"""Isolated trusted-handler worker. Its job metadata comes only from the registry."""

import importlib
import json
import os
import sys
from contextlib import redirect_stdout

from vanessa.tools.types import ToolEnvironment, ToolFault


def main() -> None:
    tool = "worker"
    cap = 32768
    try:
        raw = sys.stdin.buffer.read(131073)
        if len(raw) > 131072:
            raise ValueError
        job = json.loads(raw)
        tool = job["tool"]
        environment = ToolEnvironment(**job["environment"])
        cap = environment.max_output_chars * 4 + 1024
        # Module/class/function identifiers originate in trusted ToolDefinition,
        # never in model arguments. No eval, code generation, shell, or plugin install.
        schema = getattr(importlib.import_module(job["input_module"]), job["input_name"])
        handler = getattr(importlib.import_module(job["handler_module"]), job["handler_name"])
        arguments = schema.model_validate(job["arguments"])
        with open(os.devnull, "w") as sink, redirect_stdout(sink):
            data = handler(arguments, environment, job["deadline"])
        result = {"tool": tool, "status": "success", "message": "Tool completed.", "data": data}
    except ToolFault as exc:
        result = {
            "tool": tool,
            "status": "timed_out" if exc.code == "timeout" else "failed",
            "message": exc.message,
            "error_code": exc.code,
        }
    except Exception:
        result = {
            "tool": tool,
            "status": "failed",
            "message": "Tool execution failed.",
            "error_code": "execution_error",
        }
    encoded = json.dumps(result, ensure_ascii=False).encode("utf-8")
    if len(encoded) > cap:
        encoded = json.dumps(
            {
                "tool": tool,
                "status": "failed",
                "message": "Tool output exceeded its limit.",
                "error_code": "output_limit",
            }
        ).encode("utf-8")
    sys.stdout.buffer.write(encoded)


if __name__ == "__main__":
    main()

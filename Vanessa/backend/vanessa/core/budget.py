"""Estimated context planning with whole-turn retention and server-enforced truncation guards."""

import json
import math
import re

from vanessa.providers.base import ChatMessage

PROFILES = {"eco": 4096, "balanced": 8192, "advanced": 12288, "extended": 16384}


def text_cost(value):
    # Planning estimate, not a tokenizer claim. Ollama truncate:false enforces the hard limit.
    return sum(
        math.ceil(len(piece) / 3) if piece.isascii() and piece.isalnum() else len(piece.encode())
        for piece in re.findall(r"[A-Za-z0-9]+|[^A-Za-z0-9\s]", value)
    ) + value.count("\n")


def message_cost(message):
    # Estimate content and reserve message/template framing; never claim exact tokens.
    data = message.ollama_message()
    return text_cost(json.dumps(data, ensure_ascii=False)) + 32


def schema_cost(schemas):
    return text_cost(json.dumps(schemas, ensure_ascii=False)) + 64 if schemas else 0


class ContextBudget:
    def __init__(self, settings, system, request, schemas):
        self.limit = settings.num_ctx
        self.output = settings.num_predict
        self.schema = schema_cost(schemas)
        self.used = (
            message_cost(system) + message_cost(ChatMessage("user", request)) + self.schema + 128
        )
        self.characters = settings.max_context_chars - len(request)
        if self.used + self.output > self.limit:
            raise ValueError(
                "Message exceeds the model context budget. Shorten it or select a "
                "larger performance profile."
            )

    @property
    def remaining(self):
        return max(0, self.limit - self.output - self.used)

    def history(self, messages):
        selected = []
        # Whole most recent pairs only; persistent history is never changed.
        for index in range(len(messages) - 2, -1, -2):
            pair = messages[index : index + 2]
            cost = sum(message_cost(m) for m in pair)
            chars = sum(len(m.content) for m in pair)
            if cost > self.remaining or chars > self.characters:
                break
            selected = pair + selected
            self.used += cost
            self.characters -= chars
        return selected

    def reference(self, content):
        if not content:
            return False
        cost = message_cost(ChatMessage("user", content))
        if cost > self.remaining or len(content) > self.characters:
            return False
        self.used += cost
        self.characters -= len(content)
        return True

    def report(self, history_before, history_after, memory_count, project_sources):
        return {
            "context_length": self.limit,
            "reserved_output_tokens": self.output,
            "estimated_input_tokens": self.used,
            "estimated_remaining_tokens": self.remaining,
            "estimated_tool_tokens": self.schema,
            "history_turns_included": len(history_after) // 2,
            "history_turns_omitted": (len(history_before) - len(history_after)) // 2,
            "memory_records": memory_count,
            "project_sources": project_sources,
            "method": (
                "Conservative text estimate; complete turns/references; server "
                "truncate:false prevents silent eviction"
            ),
        }

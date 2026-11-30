"""Conservative, deterministic extraction of user text only; no inference calls."""

import re

from vanessa.memory.records import MemoryDraft
from vanessa.providers.base import ChatMessage

EXPLICIT = re.compile(
    r"^(?:(?:please\s+)?remember(?:\s+that)?[\s,:]+|/remember\s+)(.+)$", re.I | re.S
)
FICTION = re.compile(
    r"\b(?:roleplay|fictional|pretend|my character|our characters|my dragon|"
    r"in (?:my|our|the) (?:story|novel|fiction|world)|worldbuilding)\b",
    re.I,
)
UNCERTAIN = re.compile(
    r"\b(?:maybe|perhaps|probably|might|suppose|hypothetical(?:ly)?|just kidding|joking|haha|lol)\b"
    r"|^(?:if|I think|I believe)\b|\bcould be\b",
    re.I,
)
TEMPORARY = re.compile(r"\b(?:today|tonight|tomorrow|right now|for now|this morning)\b", re.I)
SENSITIVE = re.compile(r"\b(?:password|api.?key|secret|access.?token|private.?key)\b", re.I)
STABLE = re.compile(
    r"^(?:I (?:prefer|like|enjoy|want|am working on)|"
    r"my (?:favorite|preferred|goal|project|interest)|we (?:decided|agreed))\b",
    re.I,
)


REAL_CONTEXT = re.compile(
    r"\b(?:in real life|out of character|out of roleplay|end(?: the)? roleplay|"
    r"stop(?: the)? roleplay|back to reality|ooc)\b",
    re.I,
)


def fiction_context(history: list[ChatMessage]) -> bool:
    """Use recent user-authored context only, not assistant-created fictional claims."""
    for message in reversed(history):
        if message.role != "user":
            continue
        value = message.content
        match = EXPLICIT.match(value)
        if match:
            value = match.group(1)
        if REAL_CONTEXT.search(value):
            return False
        if re.match(r"^I (?:prefer|like|love|enjoy)\b", value, re.I):
            continue
        if FICTION.search(value):
            return True
    return False


def classify(content: str, *, explicit: bool, fictional_context: bool = False) -> MemoryDraft:
    fictional = bool(FICTION.search(content))
    # A preference about roleplay is a real preference, not a fictional biography.
    if re.match(r"^I (?:prefer|like|love|enjoy)\b", content, re.I):
        fictional = False
    fictional = (fictional or fictional_context) and not REAL_CONTEXT.search(content)
    if re.search(
        r"\b(?:project|vanessa|avatar|repository|architecture|milestone|frontend)\b", content, re.I
    ):
        category = "project"
    elif re.search(r"\b(?:decided|agreed|conversation|decision)\b", content, re.I):
        category = "episodic"
    elif re.search(
        r"\b(?:pet name|romance|romantic|mommy|roleplay|boundary|call me)\b", content, re.I
    ):
        category = "relationship"
    elif fictional or re.search(
        r"\b(?:document|markdown|obsidian|reference|note says)\b", content, re.I
    ):
        category = "knowledge"
    else:
        category = "personal"
    if fictional and category == "personal":
        category = "relationship"
    uncertain = bool(UNCERTAIN.search(content)) and not fictional
    try:
        return MemoryDraft(
            content=content,
            category=category,
            kind="fiction" if fictional else "factual",
            verification="user_confirmed" if explicit and not uncertain else "unverified",
            source="explicit" if explicit else "rule_candidate",
        )
    except ValueError as exc:
        raise ValueError("Memory text must contain 1 to 4000 characters.") from exc


def explicit_memory(text: str, *, fictional_context: bool = False) -> MemoryDraft | None:
    if text.strip().casefold() in {
        "remember",
        "remember that",
        "please remember",
        "please remember that",
        "/remember",
    }:
        raise ValueError("Provide the information to remember after the command.")
    if text.strip().endswith("?") and not text.startswith("/remember "):
        return None
    match = EXPLICIT.match(text.strip())
    return (
        classify(match.group(1).strip(), explicit=True, fictional_context=fictional_context)
        if match
        else None
    )


def automatic_candidate(text: str, *, fictional_context: bool = False) -> MemoryDraft | None:
    value = text.strip()
    if (
        fictional_context
        or len(value) > 600
        or "\n" in value
        or "?" in value
        or "```" in value
        or any(pattern.search(value) for pattern in (FICTION, UNCERTAIN, TEMPORARY, SENSITIVE))
        or not STABLE.match(value)
    ):
        return None
    return classify(value, explicit=False)

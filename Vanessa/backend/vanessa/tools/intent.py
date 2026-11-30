"""Conservative routes. Matching an intent never grants permission."""

import re
from dataclasses import dataclass

PET = r"(?:vanessa|darling|sweetheart|love|mommy)"


def normalized(text):
    text = text.strip().replace("’", "'")
    text = re.sub(
        rf"^{PET}(?:\s*[,!:]\s*|\s+(?=(?:open|launch|start|show|list|check|read|search|add|create|select|use|work|switch|what)\b))",
        "",
        text,
        flags=re.I,
    )
    text = re.sub(rf",\s*{PET}[.!?]*$", "", text, flags=re.I)
    text = re.sub(r"^(?:can|could|would) you\s+", "", text, flags=re.I)
    text = re.sub(r"^please\s+", "", text, flags=re.I)
    text = re.sub(r"\s+(?:for me|please)[.!?]*$", "", text, flags=re.I)
    return text.strip().rstrip(".!?")


def unsafe_action(text):
    value = text.replace("’", "'")
    # Quoted utterances/examples are non-actions; quoted task/file names still need
    # ordinary validation and approval, and never match an automatic launch route.
    return bool(re.match(r"^\s*[\"“'`]", value)) or bool(
        re.search(
            r"\b(?:don't|do not|never|not|hypothetical|fiction(?:al)?|pretend|"
            r"imagine|scene|quote|quoted|if|would happen|document says|note says)\b"
            r"|[;\r\n]|\b(?:how to|how do|how can)\b",
            value,
            re.I,
        )
    )


@dataclass(frozen=True)
class Intent:
    tool: str = ""
    arguments: dict | None = None
    clarification: str = ""


def route(text, environment):
    value = normalized(text)
    low = value.casefold()
    if re.fullmatch(
        r"(?:what tools (?:can you actually use|can you use|do you "
        r"have)|list (?:your )?(?:tools|capabilities))",
        low,
    ):
        return Intent("capabilities", {})
    if unsafe_action(text):
        return None
    if re.fullmatch(
        r"(?:what (?:time|date|day) is it|what is (?:the )?(?:current "
        r")?(?:time|date)|show (?:me )?(?:the )?(?:time|date))",
        low,
    ):
        return Intent("get_current_datetime", {})
    if re.fullmatch(
        r"(?:what is my (?:current )?(?:cpu and ram|ram|cpu|memory) "
        r"usage|show (?:me )?(?:my )?(?:ram|cpu|memory|resource)(?: "
        r"usage)?)",
        low,
    ):
        return Intent("get_resource_usage", {})
    if low in {"show system information", "what is my system information"}:
        return Intent("get_system_information", {})
    if low in {"show system uptime", "what is my system uptime"}:
        return Intent("get_system_uptime", {})
    if low in {"show battery status", "what is my battery status"}:
        return Intent("get_battery_status", {})
    if re.fullmatch(r"(?:show|list|retrieve) (?:my )?projects", low):
        return Intent("list_projects", {})
    if re.fullmatch(r"(?:add|create) (?:a )?task(?: to my project)?", low):
        return Intent(
            clarification="Which project should I add it to, and what is the task title? No "
            "task has been created."
        )
    if re.fullmatch(r"open (?:my |the )?approved project (?:folder|directory)", low):
        if not environment.workspaces:
            return Intent(
                clarification="No approved project directory is configured. Nothing was opened."
            )
        if len(environment.workspaces) != 1:
            return Intent(
                clarification="Which approved workspace should I open? "
                + ", ".join(environment.workspaces)
            )
        return Intent(
            "open_approved_folder", {"workspace": next(iter(environment.workspaces)), "path": "."}
        )
    search = re.fullmatch(r"search (?:the web|google)(?: for)? (.+)", value, re.I)
    if search:
        return Intent("web_search", {"query": search[1], "browser": environment.default_browser})
    match = re.fullmatch(r"(?:open(?: up)?|launch|start) (.+)", value, re.I)
    if not match:
        return None
    target = match[1].strip()
    aliases = {
        "vs code": "vscode",
        "visual studio code": "vscode",
        "microsoft edge": "edge",
        "google chrome": "chrome",
        "calculator": "calculator",
        "notepad": "notepad",
    }
    browser_match = re.fullmatch(
        r"(.+?) in (?:the )?(microsoft edge|edge|google chrome|chrome|default browser|"
        r"system default browser)",
        target,
        re.I,
    )
    browser = environment.default_browser
    if browser_match:
        target, browser = browser_match[1], browser_match[2].casefold()
        browser = aliases.get(browser, browser)
        if browser in {"default browser", "system default browser"}:
            browser = "default"
    lowered = target.casefold()
    if (
        not browser_match
        and lowered in environment.website_aliases
        and lowered in environment.applications
    ):
        return Intent(
            clarification=(
                f"Do you mean the {target} website or the approved {target} application? "
                "Nothing was opened."
            )
        )
    if lowered in environment.website_aliases or re.match(r"https?://", target, re.I):
        return Intent("open_website", {"destination": target, "browser": browser})
    if browser_match:
        return None
    if lowered in {"browser", "default browser", "edge browser", "chrome browser"}:
        return Intent(
            "open_browser",
            {
                "browser": lowered.split()[0]
                if lowered not in {"browser", "default browser"}
                else "default"
            },
        )
    app = aliases.get(lowered, lowered)
    if app in environment.browsers and app not in environment.applications:
        return Intent("open_browser", {"browser": app})
    if app in environment.applications or app in {
        "vscode",
        "edge",
        "chrome",
        "steam",
        "spotify",
        "notepad",
        "calculator",
    }:
        return Intent("open_application", {"application": app})
    return None

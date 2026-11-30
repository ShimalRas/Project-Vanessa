"""Validation only: these tools launch browsers and never fetch remote content."""

import re
from urllib.parse import unquote, urlsplit

from vanessa.tools.types import ToolFault

ALIASES = {
    "youtube": "https://www.youtube.com/",
    "google": "https://www.google.com/",
    "github": "https://github.com/",
    "gmail": "https://mail.google.com/",
    "spotify": "https://open.spotify.com/",
}


def validate_url(value: str) -> str:
    try:
        decoded = unquote(value)
        if any(ord(c) < 33 or ord(c) == 127 or c in '\\"<>`' for c in decoded):
            raise ValueError
        parsed = urlsplit(value)
        if (
            parsed.scheme not in {"http", "https"}
            or not parsed.hostname
            or parsed.username is not None
            or parsed.password is not None
        ):
            raise ValueError
        host = parsed.hostname.encode("idna").decode("ascii")
        if ":" in host:
            from ipaddress import IPv6Address

            IPv6Address(host)
        elif len(host) > 253 or not all(
            re.fullmatch(r"[a-zA-Z0-9](?:[a-zA-Z0-9-]{0,61}[a-zA-Z0-9])?", label)
            for label in host.rstrip(".").split(".")
        ):
            raise ValueError
        if re.search(r"%(?![0-9A-Fa-f]{2})", value):
            raise ValueError
        if parsed.port is not None and not 1 <= parsed.port <= 65535:
            raise ValueError
        if not parsed.netloc or parsed.netloc.endswith(":"):
            raise ValueError
    except (ValueError, UnicodeError):
        raise ToolFault(
            "invalid_url", "Only valid HTTP(S) URLs without credentials or controls are allowed."
        ) from None
    return value


def destination_url(destination, environment):
    return validate_url(environment.website_aliases.get(destination.casefold(), destination))


def approved_browser(browser, environment):
    if browser == "default" and environment.allow_default_browser:
        return browser
    if browser not in environment.browsers:
        raise ToolFault("browser_not_allowed", "That browser is unavailable or not approved.")
    return browser

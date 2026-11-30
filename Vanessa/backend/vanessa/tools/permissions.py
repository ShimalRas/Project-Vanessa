import re
from collections.abc import Callable

from vanessa.core.control import api_confirmation_required, current_control
from vanessa.tools.types import ApprovalRequest, PermissionTier

ApprovalCallback = Callable[[ApprovalRequest], bool]


def explicitly_requests_application(text: str, application: str) -> bool:
    """Only the current user utterance can authorize a direct launch, never memory/model data."""
    from vanessa.tools.intent import route
    from vanessa.tools.types import ToolEnvironment

    intent = route(text, ToolEnvironment(applications={application: "approved"}))
    return bool(
        intent
        and intent.tool == "open_application"
        and intent.arguments == {"application": application}
    )


def permission_decision(
    tier: PermissionTier,
    name: str,
    arguments: dict,
    user_text: str,
    approve: ApprovalCallback | None,
    description: str,
    *,
    automatic_tools=(),
    environment=None,
) -> str:
    if tier == PermissionTier.BLOCKED:
        return "blocked"
    from vanessa.tools.intent import route, unsafe_action

    if unsafe_action(user_text):
        return "denied"
    if tier == PermissionTier.READ:
        return "read_allowed"
    if name in automatic_tools and environment is not None:
        intent = route(user_text, environment)
        if intent and intent.tool == name:
            proposed = dict(intent.arguments or {})
            if all(arguments.get(key) == value for key, value in proposed.items()):
                return "explicit_request"
    if name == "open_application":
        if re.search(r"\b(?:don't|do not|never|not)\s+(?:open|launch|start)\b", user_text, re.I):
            return "denied"
        if not (
            current_control() or api_confirmation_required()
        ) and explicitly_requests_application(user_text, arguments.get("application", "")):
            return "explicit_request"
    if approve is None:
        return "needs_confirmation"
    try:
        return (
            "approved"
            if approve(ApprovalRequest(name, description, arguments)) is True
            else "denied"
        )
    except (EOFError, KeyboardInterrupt):
        return "denied"

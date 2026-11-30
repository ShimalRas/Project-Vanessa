"""Per-request desktop control; CLI requests retain synchronous behavior."""

from collections.abc import Callable
from contextlib import contextmanager
from contextvars import ContextVar
from threading import Event, RLock

from vanessa.core.errors import VanessaError


class RequestCancelled(VanessaError):
    pass


class RequestControl:
    def __init__(self, emit: Callable[[str, dict], None], *, request_id: str):
        self.emit = emit
        self.request_id = request_id
        self.cancelled = Event()
        self.lock = RLock()
        self.committed = False
        self.context_budget = None
        self.abort: Callable | None = None

    def check(self):
        if self.cancelled.is_set():
            raise RequestCancelled(
                "Request cancelled. Inspect tool history before retrying actions."
            )

    def cancel(self) -> bool:
        with self.lock:
            if self.committed:
                return False
            self.cancelled.set()
            abort = self.abort
        if abort:
            try:
                abort()
            except Exception:
                pass
        return True

    @contextmanager
    def committing(self):
        with self.lock:
            self.check()
            yield
            self.committed = True


_control: ContextVar[RequestControl | None] = ContextVar("vanessa_request_control", default=None)
_confirm_api: ContextVar[bool] = ContextVar("vanessa_api_confirmation", default=False)


def api_confirmation_required() -> bool:
    return _confirm_api.get()


@contextmanager
def confirm_api_actions():
    token = _confirm_api.set(True)
    try:
        yield
    finally:
        _confirm_api.reset(token)


def current_control() -> RequestControl | None:
    return _control.get()


def check_cancelled():
    if control := current_control():
        control.check()


def emit_event(name: str, data: dict):
    if control := current_control():
        control.emit(name, data)


@contextmanager
def request_scope(control: RequestControl):
    token = _control.set(control)
    try:
        yield
    finally:
        _control.reset(token)


@contextmanager
def commit_guard():
    if control := current_control():
        with control.committing():
            yield
    else:
        yield

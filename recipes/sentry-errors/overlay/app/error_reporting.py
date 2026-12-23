"""Report unhandled API errors to this app's own Sentry project.

Reporting is off until SENTRY_DSN is set. The SDK starts at the start of the
FastAPI lifespan, not at import, so importing the app in tests sends nothing.
All automatic data collection is off: no request bodies, headers, cookies,
query strings, frame variables, breadcrumbs, sessions, or tracing. Each event
carries the shared request context (request ID, caller kind, per-app user
hash) and goes through the redaction in app.error_reporting_redaction.
The signed-in person's email goes in the Sentry user field only when
[sentry].send_user_email is true. Email addresses in message text are always
removed.
"""

import asyncio
import logging
import os
from collections.abc import AsyncIterator, Callable
from contextlib import AbstractAsyncContextManager, asynccontextmanager
from pathlib import Path
from typing import Any, ClassVar

import sentry_sdk
from fastapi import FastAPI
from sentry_sdk.integrations.atexit import AtexitIntegration
from sentry_sdk.integrations.fastapi import FastApiIntegration
from sentry_sdk.integrations.starlette import StarletteIntegration
from starlette.requests import ClientDisconnect
from starlette.types import Scope

from app import telemetry
from app.config import FileConfigSettings
from app.error_reporting_redaction import (
    request_secret_values,
    scrub_event,
    secret_setting_values,
)

logger = logging.getLogger(__name__)

SHUTDOWN_TIMEOUT_SECONDS = 2

# Values of the app's secret settings, collected when reporting starts.
_secret_values: tuple[str, ...] = ()
# [sentry].send_user_email, read when reporting starts.
_send_user_email = False


class SentrySettings(FileConfigSettings):
    """Error reporting. Config table: [sentry].

    SENTRY_DSN stays in the environment. Empty means reporting is off.
    Render sets RENDER_GIT_COMMIT on each deploy.
    """

    config_section: ClassVar[str] = "sentry"
    env_fields: ClassVar[frozenset[str]] = frozenset({"sentry_dsn", "render_git_commit"})

    sentry_dsn: str = ""
    render_git_commit: str = ""
    # For example "development", "sandbox", or "production". Empty uses the SDK default.
    environment: str = ""
    # Put the signed-in person's email in the Sentry user field. Off by default:
    # Sentry then gets only the per-app user hash. Turn it on only for an app
    # whose users agreed, such as a sandbox with named testers.
    send_user_email: bool = False

    model_config = {
        "env_file": ".env",
        "env_file_encoding": "utf-8",
        "extra": "ignore",
    }


def _data_collection() -> dict[str, Any]:
    """Every collection switch off. sentry-sdk 3.x defaults most of them to on."""
    off = {"mode": "off"}
    return {
        "user_info": False,
        "http_bodies": [],
        "cookies": dict(off),
        "http_headers": {"request": dict(off)},
        "url_query_params": dict(off),
        "stack_frame_variables": False,
        "database_query_data": False,
        "queues": False,
        "gen_ai": {"inputs": False, "outputs": False},
        "mcp": {"inputs": False, "outputs": False},
        "graphql": {"document": False, "variables": False},
    }


# Mechanism types of the SDK's own ASGI and Starlette captures.
_SDK_WRAPPER_MECHANISMS = frozenset({"asgi", "starlette"})


def _before_send(event: dict[str, Any], hint: dict[str, Any]) -> dict[str, Any] | None:
    # The recipe captures every request error itself, with the request's own
    # values removed and its tags set. The SDK's ASGI wrapper also captures an
    # error that leaves a mounted Starlette or FastAPI sub-app. That event has
    # neither, and the recipe reports the same error, so drop it.
    for item in (event.get("exception") or {}).get("values") or ():
        if (item.get("mechanism") or {}).get("type") in _SDK_WRAPPER_MECHANISMS:
            return None
    return scrub_event(event, _secret_values, keep_user_email=_send_user_email)


def start_error_reporting(settings: SentrySettings | None = None) -> bool:
    """Start the SDK when SENTRY_DSN is set. Return whether reporting is on."""
    settings = settings or SentrySettings()
    dsn = settings.sentry_dsn.strip()
    if not dsn:
        return False

    # Bootstrap's request middleware raises this after the original error is
    # reported. A missing name is an install error, so it stops start-up and is
    # not hidden. The import is here, not at the top, because
    # app.request_logging imports this module.
    from app.request_logging import ResponseAbortedError

    try:
        _init_sdk(settings, dsn, ResponseAbortedError)
    except Exception as exc:
        # A bad DSN, such as one with an invalid port, must not stop the app.
        # Log the error type only: the message can hold part of the DSN.
        logger.warning("Error reporting is off: start-up failed (%s).", type(exc).__name__)
        sentry_sdk.get_global_scope().set_client(None)
        return False
    return True


def _init_sdk(settings: SentrySettings, dsn: str, aborted_error: type[Exception]) -> None:
    global _secret_values, _send_user_email
    _secret_values = secret_setting_values(os.environ, Path(".env"))
    _send_user_email = settings.send_user_email
    options: dict[str, Any] = {
        "dsn": dsn,
        "release": settings.render_git_commit.strip() or None,
        "default_integrations": False,
        "auto_enabling_integrations": False,
        "integrations": [
            StarletteIntegration(failed_request_status_codes=set()),
            FastApiIntegration(failed_request_status_codes=set()),
            # No DedupeIntegration: each failure path is captured once, and dedupe
            # would drop the event of a second request that raises the same
            # exception object, and with it that request's ID.
            AtexitIntegration(),
        ],
        "ignore_errors": [aborted_error, ClientDisconnect],
        "data_collection": _data_collection(),
        "before_send": _before_send,
        "max_breadcrumbs": 0,
        "auto_session_tracking": False,
        "trace_propagation_targets": [],
        "server_name": "",
        # SENTRY_SPOTLIGHT in the environment would add a second destination.
        "spotlight": False,
        "shutdown_timeout": SHUTDOWN_TIMEOUT_SECONDS,
        # Stops the SDK from telling coding agents to turn on tracing and logs.
        "_experiments": {"agent_setup_complete": True},
    }
    if settings.environment.strip():
        options["environment"] = settings.environment.strip()
    sentry_sdk.init(**options)


def stop_error_reporting() -> None:
    """Send queued events, waiting no more than the shutdown timeout, then stop.

    It never raises: it runs in the lifespan's finally block, where an error
    would replace the app's own start-up or shutdown error.
    """
    client = sentry_sdk.get_client()
    if not client.is_active():
        return
    try:
        client.close(timeout=SHUTDOWN_TIMEOUT_SECONDS)
    except Exception as exc:
        logger.warning("Error reporting shutdown failed (%s).", type(exc).__name__)
    finally:
        sentry_sdk.get_global_scope().set_client(None)


Lifespan = Callable[[FastAPI], AbstractAsyncContextManager[Any]]


def with_error_reporting(lifespan: Lifespan) -> Lifespan:
    """Wrap the app lifespan: start reporting first, report a startup failure."""

    @asynccontextmanager
    async def reporting_lifespan(app: FastAPI) -> AsyncIterator[Any]:
        start_error_reporting()
        try:
            async with lifespan(app) as state:
                yield state
        except Exception as exc:
            _capture_safely(exc)
            raise
        finally:
            stop_error_reporting()

    return reporting_lifespan


def _capture_safely(exc: BaseException) -> None:
    """Capture an error. A reporting failure must never replace the original error."""
    try:
        sentry_sdk.capture_exception(exc)
    except Exception as report_exc:
        logger.warning("Error report failed (%s).", type(report_exc).__name__)


def _apply_request_context(scope: Any) -> None:
    context = telemetry.get_request_context()
    if context is None:
        return
    scope.set_tag("request_id", context.request_id)
    scope.set_tag("caller_kind", context.caller_kind)
    user: dict[str, str] = {}
    if context.user_id:
        scope.set_tag("user_hash", context.user_id)
        user["id"] = context.user_id
    if _send_user_email:
        email = telemetry.current_actor_email()
        if email:
            user["email"] = email
    if user:
        scope.set_user(user)


def report_request_error(exc: BaseException, scope: Scope) -> None:
    """Report the original error of a failed request. Call it once per failure.

    It never raises: the middleware must still send its JSON 500 and log line.
    """
    if not sentry_sdk.get_client().is_active():
        return
    try:
        known = request_secret_values(scope) + _secret_values
        with sentry_sdk.new_scope() as event_scope:
            _apply_request_context(event_scope)
            event_scope.add_event_processor(
                lambda event, hint: scrub_event(event, known, keep_user_email=_send_user_email)
            )
            sentry_sdk.capture_exception(exc)
    except Exception as report_exc:
        logger.warning("Error report failed (%s).", type(report_exc).__name__)


def report_task_failure(task: asyncio.Task[Any]) -> None:
    """Done-callback for a detached task that no code awaits.

    Use it with task.add_done_callback(report_task_failure). On a task that a
    caller awaits, it would also report an error that the caller handles.
    With reporting off it does nothing, so asyncio still logs the failure.
    """
    if task.cancelled() or not sentry_sdk.get_client().is_active():
        return
    exc = task.exception()
    if exc is None:
        return
    # Retrieving the exception stops asyncio's own log line, so log the type here.
    logger.error("Background task failed (%s).", type(exc).__name__)
    _capture_safely(exc)

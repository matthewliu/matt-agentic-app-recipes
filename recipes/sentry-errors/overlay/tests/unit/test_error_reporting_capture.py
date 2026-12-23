"""Each unhandled failure makes exactly one scrubbed event with request context."""

import asyncio
import json
import socket
import time
from contextlib import asynccontextmanager
from types import SimpleNamespace

import httpx
import pytest
import sentry_sdk
from fastapi import APIRouter, BackgroundTasks, FastAPI, HTTPException, Request
from fastapi.responses import StreamingResponse
from fastapi.testclient import TestClient
from starlette.requests import ClientDisconnect

from app import error_reporting, telemetry
from app.error_reporting import (
    SentrySettings,
    report_task_failure,
    start_error_reporting,
    with_error_reporting,
)
from app.request_logging import RequestLoggingMiddleware
from tests.unit.error_reporting_support import (
    TEST_DSN,
    isolate_from_host_settings,
    reset_sdk,
    use_recording_transport,
)

AGENT_KEY = "agk.cli-1." + "Q" * 43


def make_app(lifespan=None) -> FastAPI:
    app = FastAPI(lifespan=lifespan)
    app.add_middleware(RequestLoggingMiddleware)

    @app.get("/boom")
    def boom():
        raise ValueError("boom")

    @app.post("/private")
    async def private(request: Request):
        # An app error that echoes credentials it read from the request.
        token = request.headers["authorization"].removeprefix("Bearer ")
        raise ValueError(f"lookup failed: {token} {request.cookies['session']}")

    @app.get("/stream")
    def stream():
        def chunks():
            yield b"first"
            raise ValueError("stream broke")

        return StreamingResponse(chunks())

    @app.get("/background")
    def background(tasks: BackgroundTasks):
        def fail():
            raise ValueError("background broke")

        tasks.add_task(fail)
        return {"ok": True}

    @app.get("/missing")
    def missing():
        raise HTTPException(404)

    @app.get("/unavailable")
    def unavailable():
        raise HTTPException(503)

    @app.get("/disconnect")
    def disconnect():
        raise ClientDisconnect()

    @app.get("/shared")
    def shared():
        # Requests that await one failed operation raise the same exception object.
        raise SHARED_FAILURE

    api = APIRouter()

    @api.get("/me")
    def me():
        raise ValueError("profile lookup failed")

    @api.get("/records/{record_id}")
    def record(record_id: str):
        raise ValueError("record lookup failed")

    app.include_router(api, prefix="/api")

    # A mounted FastAPI app has its own error middleware, which the SDK also wraps.
    sub = FastAPI()

    @sub.get("/fail")
    def sub_fail(request: Request):
        raise ValueError(f"sub-app failed: {request.cookies['session']}")

    app.mount("/sub", sub)
    return app


SHARED_FAILURE = ValueError("shared failure")


def make_app_failing_before_routing() -> FastAPI:
    app = FastAPI()

    class FailBeforeRouting:
        def __init__(self, inner):
            self.inner = inner

        async def __call__(self, scope, receive, send):
            if scope["type"] == "http":
                raise ValueError("failed before routing")
            await self.inner(scope, receive, send)

    app.add_middleware(FailBeforeRouting)
    app.add_middleware(RequestLoggingMiddleware)
    return app


def values(events):
    return [event["exception"]["values"][-1]["value"] for event in events]


@pytest.fixture(autouse=True)
def isolated(monkeypatch, tmp_path):
    isolate_from_host_settings(monkeypatch, tmp_path)
    yield
    reset_sdk()


@pytest.fixture
def reporting(monkeypatch):
    recording = use_recording_transport(monkeypatch)
    start_error_reporting(SentrySettings(sentry_dsn=TEST_DSN))
    return recording


def test_route_error_makes_one_event_with_the_request_id(reporting):
    with TestClient(make_app()) as client:
        response = client.get("/boom")

    assert response.status_code == 500
    assert response.json() == {"detail": "Internal server error"}
    [event] = reporting.events
    assert event["exception"]["values"][-1]["value"] == "boom"
    assert event["tags"]["request_id"] == response.headers["X-Request-ID"]
    assert event["tags"]["caller_kind"] == "unknown"
    assert "user_hash" not in event["tags"]
    assert "user" not in event
    assert event["transaction"] == "/boom"


@pytest.mark.parametrize(
    ("path", "transaction"),
    [
        ("/api/me", "/api/me"),
        ("/api/records/opaque-record-id-123", "/api/records/{record_id}"),
    ],
)
def test_prefixed_router_reports_the_full_route_template(monkeypatch, path, transaction):
    recording = use_recording_transport(monkeypatch)
    monkeypatch.setenv("SENTRY_DSN", TEST_DSN)

    @asynccontextmanager
    async def lifespan(app):
        yield

    # As deployed: the routes exist before the SDK starts in the lifespan.
    with TestClient(make_app(lifespan=with_error_reporting(lifespan))) as client:
        client.get(path)

    [event] = recording.events
    assert event["transaction"] == transaction
    assert "opaque-record-id-123" not in json.dumps(event)


def test_mounted_sub_app_failure_makes_one_scrubbed_event(reporting):
    with TestClient(make_app(), raise_server_exceptions=False) as client:
        response = client.get("/sub/fail", headers={"Cookie": "session=opaque-cookie-value"})

    assert response.status_code == 500
    [event] = reporting.events
    assert event["tags"]["request_id"] == response.headers["X-Request-ID"]
    assert "opaque-cookie-value" not in json.dumps(event)


def test_requests_that_share_one_failure_each_make_an_event(reporting):
    with TestClient(make_app()) as client:
        responses = [client.get("/shared") for _ in range(2)]

    sent = sorted(event["tags"]["request_id"] for event in reporting.events)
    assert sent == sorted(response.headers["X-Request-ID"] for response in responses)


def test_failure_before_routing_sends_no_url(reporting):
    with TestClient(make_app_failing_before_routing()) as client:
        response = client.get("/magic/opaque-path-token-123")

    assert response.status_code == 500
    [event] = reporting.events
    assert "opaque-path-token-123" not in json.dumps(event)
    assert "transaction" not in event


def test_incoming_trace_headers_do_not_reach_the_envelope(reporting):
    upstream_trace = "0123456789abcdef0123456789abcdef"
    with TestClient(make_app()) as client:
        client.get(
            "/boom",
            headers={
                "sentry-trace": f"{upstream_trace}-0123456789abcdef-1",
                "baggage": f"sentry-trace_id={upstream_trace},sentry-public_key=other-app",
            },
        )

    [event] = reporting.events
    [headers] = reporting.envelope_headers
    assert "trace" not in headers
    assert "trace" not in event.get("contexts", {})
    assert upstream_trace not in json.dumps(event)
    assert "other-app" not in json.dumps(headers)


@pytest.mark.parametrize("broken", ["context", "capture"])
def test_a_reporting_failure_keeps_the_normal_error_response(reporting, monkeypatch, broken):
    def fail(*args, **kwargs):
        raise RuntimeError("reporting broke")

    if broken == "context":
        monkeypatch.setattr(telemetry, "get_request_context", fail)
    else:
        monkeypatch.setattr(error_reporting.sentry_sdk, "capture_exception", fail)
    with TestClient(make_app()) as client:
        response = client.get("/boom")

    assert response.status_code == 500
    assert response.json() == {"detail": "Internal server error"}
    assert response.headers["X-Request-ID"]


def test_failure_after_the_response_starts_makes_one_event(reporting):
    with TestClient(make_app(), raise_server_exceptions=False) as client:
        client.get("/stream")

    assert values(reporting.events) == ["stream broke"]


def test_background_task_failure_makes_one_event(reporting):
    with TestClient(make_app(), raise_server_exceptions=False) as client:
        response = client.get("/background")

    assert response.status_code == 200
    assert values(reporting.events) == ["background broke"]


@pytest.mark.parametrize("path", ["/missing", "/unavailable", "/disconnect"])
def test_handled_responses_and_disconnects_make_no_event(reporting, path):
    with TestClient(make_app(), raise_server_exceptions=False) as client:
        client.get(path)

    assert reporting.events == []


def test_request_data_never_reaches_the_event(reporting):
    with TestClient(make_app()) as client:
        response = client.post(
            "/private?email=query-value@example.test",
            headers={
                "Authorization": f"Bearer {AGENT_KEY}",
                "Cookie": "session=opaque-cookie-value",
            },
            json={"prompt": "private-body-value"},
        )

    assert response.status_code == 500
    [event] = reporting.events
    sent = json.dumps(event)
    for value in (AGENT_KEY, "opaque-cookie-value", "private-body-value", "query-value"):
        assert value not in sent
    assert event["exception"]["values"][-1]["value"].startswith("lookup failed: ")
    assert "request" not in event


def test_authenticated_request_carries_the_user_hash_and_caller(reporting, monkeypatch):
    real = telemetry.get_request_context

    def signed_in():
        context = real()
        if context is None:
            return None
        return SimpleNamespace(
            request_id=context.request_id, user_id="hashed-user-1", caller_kind="cli"
        )

    monkeypatch.setattr(telemetry, "get_request_context", signed_in)
    with TestClient(make_app()) as client:
        response = client.get("/boom")

    [event] = reporting.events
    assert event["tags"]["request_id"] == response.headers["X-Request-ID"]
    assert event["tags"]["caller_kind"] == "cli"
    assert event["tags"]["user_hash"] == "hashed-user-1"
    assert event["user"] == {"id": "hashed-user-1"}


async def test_concurrent_failures_keep_their_own_request_ids(reporting):
    app = make_app()
    transport = httpx.ASGITransport(app=app, raise_app_exceptions=False)
    async with httpx.AsyncClient(transport=transport, base_url="http://app.test") as client:
        responses = await asyncio.gather(*(client.get("/boom") for _ in range(5)))

    sent = sorted(event["tags"]["request_id"] for event in reporting.events)
    assert sent == sorted(response.headers["X-Request-ID"] for response in responses)


async def test_concurrent_signed_in_failures_keep_their_own_user(reporting, monkeypatch):
    # Each request's user is derived from its own request ID, so any mix-up shows.
    real = telemetry.get_request_context

    def signed_in():
        context = real()
        if context is None:
            return None
        return SimpleNamespace(
            request_id=context.request_id,
            user_id=f"hash-{context.request_id}",
            caller_kind="web",
        )

    monkeypatch.setattr(telemetry, "get_request_context", signed_in)
    transport = httpx.ASGITransport(app=make_app(), raise_app_exceptions=False)
    async with httpx.AsyncClient(transport=transport, base_url="http://app.test") as client:
        await asyncio.gather(*(client.get("/boom") for _ in range(5)))

    assert len(reporting.events) == 5
    for event in reporting.events:
        expected = f"hash-{event['tags']['request_id']}"
        assert event["tags"]["user_hash"] == expected
        assert event["user"] == {"id": expected}


def _signed_in_as(monkeypatch, email):
    real = telemetry.get_request_context

    def signed_in():
        context = real()
        if context is None:
            return None
        return SimpleNamespace(
            request_id=context.request_id, user_id="hashed-user-1", caller_kind="mobile"
        )

    monkeypatch.setattr(telemetry, "get_request_context", signed_in)
    monkeypatch.setattr(telemetry, "current_actor_email", lambda: email)


def test_user_email_stays_out_of_sentry_by_default(reporting, monkeypatch):
    _signed_in_as(monkeypatch, "tester@example.test")
    with TestClient(make_app()) as client:
        client.get("/boom")

    [event] = reporting.events
    assert event["user"] == {"id": "hashed-user-1"}
    assert "tester@example.test" not in json.dumps(event)


@pytest.fixture
def reporting_with_email(monkeypatch):
    recording = use_recording_transport(monkeypatch)
    start_error_reporting(SentrySettings(sentry_dsn=TEST_DSN, send_user_email=True))
    return recording


def test_send_user_email_puts_the_email_in_the_user_field_only(
    reporting_with_email, monkeypatch
):
    _signed_in_as(monkeypatch, "tester@example.test")
    app = make_app()

    @app.get("/echo-email")
    def echo_email():
        raise ValueError("no profile for tester@example.test or other@example.test")

    with TestClient(app) as client:
        client.get("/echo-email")

    [event] = reporting_with_email.events
    assert event["user"] == {"id": "hashed-user-1", "email": "tester@example.test"}
    assert event["exception"]["values"][-1]["value"] == "no profile for [Filtered] or [Filtered]"
    assert "tester@example.test" not in json.dumps(event["tags"])


def test_send_user_email_with_no_signed_in_person_sends_no_email(
    reporting_with_email, monkeypatch
):
    _signed_in_as(monkeypatch, None)
    with TestClient(make_app()) as client:
        client.get("/boom")

    [event] = reporting_with_email.events
    assert event["user"] == {"id": "hashed-user-1"}


async def test_concurrent_failures_keep_their_own_email(reporting_with_email):
    # The real Bootstrap publish call, as the auth code makes it after its check.
    app = make_app()

    @app.get("/signed-in/{n}")
    async def signed_in(n: int):
        telemetry.publish_authenticated_actor(
            f"google:{n}", "web", email=f"person{n}@example.test"
        )
        await asyncio.sleep(0)
        raise ValueError("signed-in failure")

    transport = httpx.ASGITransport(app=app, raise_app_exceptions=False)
    async with httpx.AsyncClient(transport=transport, base_url="http://app.test") as client:
        responses = await asyncio.gather(*(client.get(f"/signed-in/{n}") for n in range(5)))

    assert all(response.status_code == 500 for response in responses)
    emails = sorted(event["user"]["email"] for event in reporting_with_email.events)
    assert emails == [f"person{n}@example.test" for n in range(5)]


def test_reporting_off_keeps_the_normal_error_response():
    with TestClient(make_app()) as client:
        response = client.get("/boom")

    assert response.status_code == 500
    assert sentry_sdk.get_client().is_active() is False


async def test_detached_task_failure_makes_one_event_without_request_tags(reporting):
    async def fail():
        raise ValueError("task broke")

    async def wait_forever():
        await asyncio.Event().wait()

    async def succeed():
        return 1

    tasks = [asyncio.create_task(job()) for job in (fail, wait_forever, succeed)]
    for task in tasks:
        task.add_done_callback(report_task_failure)
    tasks[1].cancel()
    await asyncio.gather(*tasks, return_exceptions=True)
    await asyncio.sleep(0)

    [event] = reporting.events
    assert event["exception"]["values"][-1]["value"] == "task broke"
    assert "request_id" not in event.get("tags", {})


async def test_detached_task_failure_is_also_logged(reporting, caplog, monkeypatch):
    # Another host test can disable existing loggers (Alembic's logging config).
    monkeypatch.setattr(error_reporting.logger, "disabled", False)

    async def fail():
        raise ValueError("task broke with private text")

    task = asyncio.create_task(fail())
    task.add_done_callback(report_task_failure)
    await asyncio.gather(task, return_exceptions=True)
    await asyncio.sleep(0)

    assert len(reporting.events) == 1
    assert "ValueError" in caplog.text
    assert "private text" not in caplog.text


async def test_task_callback_with_reporting_off_keeps_asyncio_warning():
    async def fail():
        raise ValueError("task broke")

    task = asyncio.create_task(fail())
    task.add_done_callback(report_task_failure)
    await asyncio.sleep(0)
    await asyncio.sleep(0)

    assert task.done()
    # Not retrieved, so asyncio still logs "Task exception was never retrieved".
    assert task._log_traceback is True
    task.exception()


def silent_sentry_host():
    """A local TCP listener that never accepts: a Sentry host that does not answer."""
    listener = socket.socket(socket.AF_INET, socket.SOCK_STREAM)
    listener.bind(("127.0.0.1", 0))
    listener.listen(64)
    return listener


@pytest.mark.parametrize("phase", ["latency", "shutdown"])
def test_silent_sentry_adds_no_latency_and_shutdown_is_bounded(phase):
    listener = silent_sentry_host()
    port = listener.getsockname()[1]
    try:
        with TestClient(make_app()) as client:
            client.get("/boom")
            baseline = min(_timed(client) for _ in range(10))

        start_error_reporting(SentrySettings(sentry_dsn=f"http://publickey@127.0.0.1:{port}/1"))
        with TestClient(make_app()) as client:
            durations = [_timed(client) for _ in range(10)]

        if phase == "latency":
            # A send on the request path would wait for the SDK's network
            # timeout (15 seconds or more). Building an event costs a few
            # milliseconds, and more on a busy machine, so 0.5 seconds proves
            # the send is off the request path without timing flakes.
            assert max(durations) - baseline < 0.5
        else:
            started = time.perf_counter()
            error_reporting.stop_error_reporting()
            assert time.perf_counter() - started < 2.5
    finally:
        listener.close()


def _timed(client) -> float:
    started = time.perf_counter()
    assert client.get("/boom").status_code == 500
    return time.perf_counter() - started

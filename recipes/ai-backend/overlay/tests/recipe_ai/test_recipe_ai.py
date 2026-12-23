"""Run with --confcutdir=tests/recipe_ai to avoid the host's DB fixtures."""

import asyncio
import base64
import hashlib
import json
import hmac
import secrets
import time
from decimal import Decimal

import httpx
import pytest
from fastapi import FastAPI, HTTPException
from itsdangerous import TimestampSigner
from pydantic import ValidationError
from starlette.middleware.sessions import SessionMiddleware

from app.config import auth_settings
from app.routes import recipe_ai as route
from app.services.recipe_ai import (
    AIRuntime,
    AISettings,
    ChatRequest,
    LimitError,
    Message,
    OpenRouterProvider,
    ProviderError,
    UsageLimiter,
)


async def test_provider_policy_cannot_load_from_the_environment(monkeypatch):
    monkeypatch.setenv("AI_PROVIDER", "openrouter")
    monkeypatch.setenv("AI_LIVE_ENABLED", "true")
    monkeypatch.setenv("AI_MODEL", "external-model")
    monkeypatch.setenv("AI_API_KEY", "fixture-only")

    settings = AISettings(_env_file=None)

    assert settings.provider == "fake"
    assert not settings.live_enabled
    assert settings.model == ""
    assert settings.api_key.get_secret_value() == "fixture-only"


pytestmark = pytest.mark.asyncio
SECRET = "synthetic-session-secret-for-recipe-tests"
BODY = {"messages": [{"role": "user", "content": "Hello synthetic world"}]}


def cookie(user="synthetic-user", email="synthetic@example.com", age=0):
    session = {"uid": user, "email": email, "auth_at": int(time.time()) - age, "csrf": "csrf-test"}
    return TimestampSigner(SECRET).sign(base64.b64encode(json.dumps(session).encode())).decode()


def customer_cookie(owner="customer:owner-a", *, age=0):
    payload = {"customer_owner": owner, "csrf": "customer-csrf", "auth_at": time.time() - age}
    return TimestampSigner(SECRET).sign(base64.b64encode(json.dumps(payload).encode())).decode()


async def current_customer_browser_owner(request):
    """Injected host contract; customer-auth is not an installation prerequisite."""
    owner = request.session.get("customer_owner")
    if not owner or time.time() - request.session.get("auth_at", 0) > 3600:
        raise HTTPException(401, "customer_session_required")
    if not hmac.compare_digest(
        request.headers.get("x-csrf-token", ""), request.session.get("csrf", "missing")
    ):
        raise HTTPException(403, "csrf_failed")
    return owner


@pytest.fixture
def service(monkeypatch):
    for key, value in {
        "google_client_id": "synthetic-client",
        "google_client_secret": "synthetic-secret",
        "session_secret": SECRET,
        "auth_allowed_emails": "synthetic@example.com",
        "app_base_url": "http://localhost:8000",
        "session_max_age_seconds": 3600,
        "cli_key_ttl_days": 365,
    }.items():
        monkeypatch.setattr(auth_settings, key, value)
    runtime = AIRuntime(AISettings(_env_file=None, provider="fake", requests_per_window=2))
    monkeypatch.setattr(route, "runtime", lambda: runtime)
    app = FastAPI()
    app.add_middleware(SessionMiddleware, secret_key=SECRET)
    app.include_router(route.router)
    return app, runtime


async def post(app, *, session=None, headers=None, body=BODY):
    async with httpx.AsyncClient(transport=httpx.ASGITransport(app), base_url="http://test") as c:
        if session:
            c.cookies.set("session", session)
        return await c.post("/api/ai/chat", json=body, headers=headers or {})


async def test_auth_scope_and_csrf(service):
    app, runtime = service
    assert (await post(app)).status_code == 401
    assert (await post(app, session=cookie())).status_code == 403
    for credential in ("Bearer agk.synthetic.secret", "Bearer mob.synthetic.secret", ""):
        result = await post(
            app,
            session=cookie(),
            headers={
                "authorization": credential,
                "x-csrf-token": "csrf-test",
            },
        )
        assert result.status_code == 403
    assert (await post(app, session=cookie(age=4000))).status_code == 401
    assert (await post(app, session=cookie(email="removed@example.com"))).status_code == 403
    assert not runtime.limiter.users
    assert "/api/ai/chat" not in app.openapi()["paths"]


async def test_injected_browser_owner_preserves_csrf_and_bearer_boundary(service):
    app, runtime = service
    app.state.recipe_ai_browser_owner = current_customer_browser_owner
    async with httpx.AsyncClient(transport=httpx.ASGITransport(app), base_url="http://test") as c:
        assert (await c.post("/api/ai/chat", json=BODY)).status_code == 401
        c.cookies.set("session", customer_cookie())
        assert (await c.post("/api/ai/chat", json=BODY)).status_code == 403
        headers = {"x-csrf-token": "customer-csrf"}
        for credential in ("", "Bearer agk.fake", "Bearer mob.fake"):
            result = await c.post(
                "/api/ai/chat", json=BODY, headers={**headers, "authorization": credential}
            )
            assert result.status_code == 403
        assert not runtime.limiter.users
        result = await c.post("/api/ai/chat", json=BODY, headers=headers)
        assert result.status_code == 200
        assert json.loads(result.text.splitlines()[-1]) == {"type": "done"}
        assert set(runtime.limiter.users) == {"customer:owner-a"}
        c.cookies.set("session", customer_cookie(age=4000))
        assert (await c.post("/api/ai/chat", json=BODY, headers=headers)).status_code == 401
        assert runtime.limiter.users["customer:owner-a"].requests == 1


@pytest.mark.parametrize("owner", [None, "", " ", 123])
async def test_invalid_host_owner_does_not_reserve_usage(service, owner):
    app, runtime = service

    async def invalid_owner(request):
        return owner

    app.state.recipe_ai_browser_owner = invalid_owner
    result = await post(app)
    assert result.status_code == 401
    assert not runtime.limiter.users


async def test_fake_stream_and_per_user_budget(service):
    app, runtime = service
    for _ in range(2):
        result = await post(app, session=cookie(), headers={"x-csrf-token": "csrf-test"})
        assert result.status_code == 200
        assert result.headers["cache-control"] == "no-store"
        events = [json.loads(line) for line in result.text.splitlines()]
        assert events[-1] == {"type": "done"}
        assert "No provider request" in "".join(e.get("text", "") for e in events)
    assert (
        await post(app, session=cookie(), headers={"x-csrf-token": "csrf-test"})
    ).status_code == 429
    assert (
        await post(app, session=cookie("second"), headers={"x-csrf-token": "csrf-test"})
    ).status_code == 200
    assert all(not u.active for u in runtime.limiter.users.values())


@pytest.mark.parametrize(
    "body",
    [
        {"messages": [{"role": "system", "content": "private-test-marker"}]},
        {"messages": [{"role": "user", "content": "x" * 8001}]},
        {"messages": [{"role": "assistant", "content": "x"}]},
        {**BODY, "model": "client-model"},
        {**BODY, "tools": []},
        {"messages": BODY["messages"] * 25},
    ],
)
async def test_invalid_input_is_not_echoed(service, body):
    app, runtime = service
    result = await post(app, session=cookie(), headers={"x-csrf-token": "csrf-test"}, body=body)
    assert result.status_code == 422
    assert result.json() == {"detail": "invalid_chat_request"}
    assert not runtime.limiter.users


async def test_raw_body_bound(service):
    app, runtime = service
    async with httpx.AsyncClient(transport=httpx.ASGITransport(app), base_url="http://test") as c:
        c.cookies.set("session", cookie())
        result = await c.post(
            "/api/ai/chat",
            content=b"x" * 98305,
            headers={
                "content-type": "application/json",
                "x-csrf-token": "csrf-test",
            },
        )
    assert result.status_code == 413
    assert not runtime.limiter.users


def live_settings(provider="openrouter", **kwargs):
    return AISettings(
        provider=provider,
        live_enabled=True,
        retention_policy_approved=True,
        app_budget_usd="2",
        model="synthetic/model",
        api_key="synthetic-key",
        user_budget_usd="1",
        request_reservation_usd="0.25",
        **kwargs,
    )


@pytest.mark.parametrize("provider", ["openrouter", "lithosai"])
async def test_provider_wire_contract(provider):
    def handler(request):
        assert request.url.host == (
            "openrouter.ai" if provider == "openrouter" else "api.lithosai.cloud"
        )
        assert request.headers["authorization"] == "Bearer synthetic-key"
        assert json.loads(request.content) == {
            "model": "synthetic/model",
            "messages": BODY["messages"],
            "stream": True,
            "max_tokens": 512,
        }
        return httpx.Response(
            200,
            headers={"content-type": "text/event-stream"},
            content=(
                ': keepalive\n\ndata: {"choices":[{"delta":{"role":"assistant"}}]}\n\n'
                'data: {"choices":[{"delta":{"content":"Hello"},"finish_reason":null}]}\n\n'
                'data: {"choices":[{"delta":{},"finish_reason":"stop"}]}\n\n'
                'data: {"choices":[],"usage":{"completion_tokens":1}}\n\ndata: [DONE]\n\n'
            ),
        )

    adapter = OpenRouterProvider(live_settings(provider), httpx.MockTransport(handler))
    assert [part async for part in adapter.stream(ChatRequest(**BODY).messages)] == ["Hello"]


@pytest.mark.parametrize(
    "wire",
    [
        'data: {"error":{"message":"secret-provider-detail"}}\n\n',
        'data: {"choices":[{"delta":{"tool_calls":[{}]}}]}\n\n',
        'data: {"choices":[{"delta":{},"finish_reason":"content_filter"}]}\n\n',
        "data: [DONE]\n\n",
        "data: invalid-json\n\n",
        "x" * 65537,
    ],
)
async def test_provider_bad_stream_sanitized(wire):
    transport = httpx.MockTransport(
        lambda request: httpx.Response(
            200,
            headers={"content-type": "text/event-stream"},
            content=wire,
        )
    )
    adapter = OpenRouterProvider(live_settings(), transport)
    with pytest.raises(ProviderError) as error:
        _ = [part async for part in adapter.stream(ChatRequest(**BODY).messages)]
    assert "secret-provider-detail" not in str(error.value)


async def test_provider_http_error_sanitized():
    adapter = OpenRouterProvider(
        live_settings(),
        httpx.MockTransport(
            lambda request: httpx.Response(401, text="synthetic-key private prompt")
        ),
    )
    with pytest.raises(ProviderError, match="^provider_unavailable$"):
        _ = [part async for part in adapter.stream(ChatRequest(**BODY).messages)]
    assert "synthetic-key" not in repr(live_settings())


async def test_limits_reserve_before_work_and_expire(monkeypatch):
    limiter = UsageLimiter(live_settings(max_users=2, max_concurrent=1))
    limiter.acquire("a")
    with pytest.raises(LimitError):
        limiter.acquire("a")
    with pytest.raises(LimitError):
        limiter.acquire("b")
    limiter.release("a")
    for _ in range(3):
        limiter.acquire("a")
        limiter.release("a")
    assert limiter.users["a"].dollars == Decimal("1")
    with pytest.raises(LimitError, match="dollar"):
        limiter.acquire("a")
    monkeypatch.setattr(time, "monotonic", lambda: limiter.users["a"].start + 3601)
    limiter.acquire("a")
    assert limiter.users["a"].requests == 1


async def test_token_and_capacity_limits():
    limiter = UsageLimiter(AISettings(output_tokens_per_window=512, max_users=1))
    limiter.acquire("a")
    limiter.release("a")
    with pytest.raises(LimitError, match="token"):
        limiter.acquire("a")
    with pytest.raises(LimitError, match="capacity"):
        limiter.acquire("b")


async def test_output_limit_and_provider_cleanup():
    closed = []

    class Oversized:
        async def stream(self, messages):
            try:
                yield "x" * 8001
            finally:
                closed.append(True)

    runtime = AIRuntime(AISettings(), Oversized())
    events = [json.loads(e) async for e in runtime.events(ChatRequest(**BODY).messages)]
    assert events == [{"type": "error", "code": "output_limit"}]
    assert closed == [True]


async def test_timeout_and_cancellation_release(service):
    app, runtime = service
    closed = asyncio.Event()

    class Waiting:
        async def stream(self, messages):
            try:
                yield "first"
                await asyncio.sleep(100)
            finally:
                closed.set()

    runtime.provider = Waiting()
    runtime.settings = AISettings(timeout_seconds=1)
    result = await post(app, session=cookie(), headers={"x-csrf-token": "csrf-test"})
    assert "generation_timeout" in result.text
    assert closed.is_set()
    assert not runtime.limiter.users["synthetic-user"].active
    closed.clear()
    pending = asyncio.create_task(
        post(app, session=cookie(), headers={"x-csrf-token": "csrf-test"})
    )
    await asyncio.sleep(0.01)
    pending.cancel()
    with pytest.raises(asyncio.CancelledError):
        await pending
    assert closed.is_set()
    assert not runtime.limiter.users["synthetic-user"].active


async def test_live_disabled_without_configuration():
    with pytest.raises(ValidationError):
        AISettings(provider="openrouter")
    with pytest.raises(ValidationError):
        AISettings(provider="lithosai", live_enabled=True, model="x", api_key="synthetic")
    with pytest.raises(ValidationError):
        ChatRequest(
            messages=[
                Message(role="user", content="x" * 8000),
                Message(role="assistant", content="y" * 8000),
                Message(role="user", content="z"),
            ]
        )


async def test_provider_streams_before_upstream_finishes():
    closed = []

    class Fragmented(httpx.AsyncByteStream):
        async def __aiter__(self):
            yield b'data: {"choices":[{"delta":{"content":"he'
            yield b'llo"}}]}\n\n'
            await asyncio.sleep(100)

        async def aclose(self):
            closed.append(True)

    adapter = OpenRouterProvider(
        live_settings(),
        httpx.MockTransport(
            lambda request: httpx.Response(
                200,
                headers={"content-type": "text/event-stream"},
                stream=Fragmented(),
            )
        ),
    )
    stream = adapter.stream(ChatRequest(**BODY).messages)
    assert await asyncio.wait_for(anext(stream), timeout=1) == "hello"
    await stream.aclose()
    assert closed == [True]


async def test_openrouter_terminal_usage_choice():
    wire = (
        'data: {"choices":[{"delta":{"content":"ok"}}]}\n\n'
        'data: {"choices":[{"delta":{},"finish_reason":"stop"}]}\n\n'
        'data: {"choices":[{"delta":{},"finish_reason":"stop"}],"usage":{}}\n\n'
        "data: [DONE]\n\n"
    )
    adapter = OpenRouterProvider(
        live_settings(),
        httpx.MockTransport(
            lambda request: httpx.Response(
                200,
                headers={"content-type": "text/event-stream"},
                content=wire,
            ),
        ),
    )
    assert [text async for text in adapter.stream(ChatRequest(**BODY).messages)] == ["ok"]


async def test_disconnect_before_first_delta_releases_slot():
    runtime = AIRuntime(AISettings())
    runtime.limiter.acquire("a")
    response = route.LeasedStream(
        runtime.events(ChatRequest(**BODY).messages),
        runtime.limiter,
        "a",
    )

    async def send(message):
        raise OSError("synthetic disconnect")

    async def receive():
        return {"type": "http.disconnect"}

    try:
        await response({"type": "http", "asgi": {"spec_version": "2.4"}}, receive, send)
    except Exception:
        pass
    assert not runtime.limiter.users["a"].active


async def test_configuration_error_is_sanitized(service, monkeypatch):
    app, _ = service

    def unconfigured():
        raise ValueError("synthetic-key must never reach client")

    monkeypatch.setattr(route, "runtime", unconfigured)
    response = await post(app, session=cookie(), headers={"x-csrf-token": "csrf-test"})
    assert response.status_code == 503
    assert response.json() == {"detail": "ai_not_configured"}


async def test_live_requires_app_budget_and_policy_and_limits_combined_users():
    configured = live_settings().model_dump()
    for field, missing in (
        ("app_budget_usd", "0"),
        ("retention_policy_approved", False),
        ("user_budget_usd", "0"),
    ):
        with pytest.raises(ValidationError):
            AISettings(**{**configured, field: missing})
    limiter = UsageLimiter(AISettings(**{**configured, "app_budget_usd": "0.25"}))
    limiter.acquire("a")
    limiter.release("a")
    with pytest.raises(LimitError, match="app_dollar"):
        limiter.acquire("b")
    assert limiter.users["b"].requests == 0


# The phone app (Expo hosts only). The host's `mbl1.` credential works on the chat route because the
# install lists its handler in NATIVE_APP_OPERATIONS. Agent keys stay refused.

CHAT_HANDLER = "app.routes.recipe_ai:chat"


async def native_database(monkeypatch):
    """An in-memory database for the host's phone sessions, and a sign-in function."""
    mobile = pytest.importorskip("app.auth.mobile", reason="Expo hosts only")
    from sqlalchemy.ext.asyncio import async_sessionmaker, create_async_engine

    from app.db.models import Base

    engine = create_async_engine("sqlite+aiosqlite://")
    sessions = async_sessionmaker(engine, expire_on_commit=False)
    async with engine.begin() as connection:
        await connection.run_sync(Base.metadata.create_all)
    monkeypatch.setattr(route, "AsyncSessionLocal", sessions)

    async def sign_in(actor="synthetic-user", email="synthetic@example.com"):
        # The host's own PKCE code exchange, as the phone app does it.
        verifier = secrets.token_urlsafe(48)
        challenge = base64.urlsafe_b64encode(hashlib.sha256(verifier.encode()).digest())
        kind = getattr(mobile, "SUBJECT_GOOGLE", None)
        subject = {"subject_kind": kind} if kind is not None else {}
        async with sessions() as db:
            code = await mobile.issue_code(
                db, challenge=challenge.decode().rstrip("="), actor=actor, email=email, **subject
            )
            return await mobile.exchange_code(
                db, code=code, verifier=verifier, allowed_emails=frozenset({email})
            )

    return engine, sign_in, mobile


async def native_post(app, token):
    async with httpx.AsyncClient(transport=httpx.ASGITransport(app), base_url="http://test") as c:
        return await c.post("/api/ai/chat", json=BODY, headers={"authorization": f"Bearer {token}"})


async def test_install_lists_the_chat_handler_for_the_phone_app():
    mobile = pytest.importorskip("app.auth.mobile", reason="Expo hosts only")
    assert CHAT_HANDLER in mobile.NATIVE_APP_OPERATIONS


async def test_phone_app_credential_streams_without_a_cookie(service, monkeypatch):
    app, runtime = service
    engine, sign_in, _ = await native_database(monkeypatch)
    try:
        result = await native_post(app, await sign_in())
        assert result.status_code == 200
        assert result.headers["content-type"].startswith("application/x-ndjson")
        assert json.loads(result.text.splitlines()[-1]) == {"type": "done"}
        assert set(runtime.limiter.users) == {"synthetic-user"}
    finally:
        await engine.dispose()


async def test_phone_app_credential_needs_the_route_listed(service, monkeypatch):
    app, runtime = service
    engine, sign_in, mobile = await native_database(monkeypatch)
    try:
        token = await sign_in()
        unlisted = mobile.NATIVE_APP_OPERATIONS - {CHAT_HANDLER}
        monkeypatch.setattr(mobile, "NATIVE_APP_OPERATIONS", unlisted)
        result = await native_post(app, token)
        assert result.status_code == 403
        assert result.json()["detail"] == "native_route_not_allowed"
        assert not runtime.limiter.users
    finally:
        await engine.dispose()


async def test_unknown_and_removed_phone_credentials_are_refused(service, monkeypatch):
    app, runtime = service
    engine, sign_in, _ = await native_database(monkeypatch)
    try:
        unknown = await native_post(app, "mbl1." + secrets.token_urlsafe(32))
        assert unknown.status_code == 401
        token = await sign_in()
        monkeypatch.setattr(auth_settings, "auth_allowed_emails", "someone-else@example.com")
        removed = await native_post(app, token)
        assert removed.status_code == 403
        assert removed.json()["detail"] == "not_allowed"
        # The host revoked the session, so it stays refused when the email comes back.
        monkeypatch.setattr(auth_settings, "auth_allowed_emails", "synthetic@example.com")
        assert (await native_post(app, token)).status_code == 401
        assert not runtime.limiter.users
    finally:
        await engine.dispose()


async def test_agent_keys_stay_refused_beside_the_phone_route(service, monkeypatch):
    app, runtime = service
    engine, _, mobile = await native_database(monkeypatch)
    try:
        assert CHAT_HANDLER in mobile.NATIVE_APP_OPERATIONS
        for credential in ("agk.synthetic.secret", "mob.synthetic.secret", "mbl1"):
            result = await native_post(app, credential)
            assert result.status_code == 403
            assert result.json()["detail"] == "browser_session_required"
        assert not runtime.limiter.users
    finally:
        await engine.dispose()


async def test_the_phone_credential_decides_over_a_cookie(service, monkeypatch):
    # The host rule: an Authorization header decides, and a cookie beside it is never a fallback.
    app, runtime = service
    engine, sign_in, _ = await native_database(monkeypatch)
    try:
        token = await sign_in("phone-person")
        transport = httpx.ASGITransport(app)
        async with httpx.AsyncClient(transport=transport, base_url="http://test") as c:
            c.cookies.set("session", cookie("cookie-person"))

            async def send(credential):
                headers = {"x-csrf-token": "csrf-test", "authorization": f"Bearer {credential}"}
                return await c.post("/api/ai/chat", json=BODY, headers=headers)

            phone = await send(token)
            agent = await send("agk.synthetic.secret")
        assert phone.status_code == 200
        assert agent.status_code == 403
        assert agent.json()["detail"] == "browser_session_required"
        assert set(runtime.limiter.users) == {"phone-person"}
    finally:
        await engine.dispose()


async def test_the_first_of_two_authorization_headers_decides(service, monkeypatch):
    # The recipe and the host both read the first header, so they agree on the credential.
    app, runtime = service
    engine, sign_in, _ = await native_database(monkeypatch)
    try:
        token = await sign_in()
        headers = [
            ("authorization", "Bearer agk.synthetic.secret"),
            ("authorization", f"Bearer {token}"),
        ]
        transport = httpx.ASGITransport(app)
        async with httpx.AsyncClient(transport=transport, base_url="http://test") as c:
            agent_first = await c.post("/api/ai/chat", json=BODY, headers=headers)
        assert agent_first.status_code == 403
        assert agent_first.json()["detail"] == "browser_session_required"
        assert not runtime.limiter.users
    finally:
        await engine.dispose()


async def test_a_host_without_expo_sign_in_refuses_every_bearer(service, monkeypatch):
    # A Vite host, also one with expo-shell's own app.auth.mobile, has no is_native_authorization.
    app, runtime = service
    monkeypatch.setattr(route, "is_native_authorization", None)
    for credential in ("mbl1." + secrets.token_urlsafe(32), "agk.synthetic.secret"):
        result = await native_post(app, credential)
        assert result.status_code == 403
        assert result.json()["detail"] == "browser_session_required"
    assert not runtime.limiter.users


async def test_two_phone_users_keep_separate_quotas(service, monkeypatch):
    app, runtime = service
    monkeypatch.setattr(
        auth_settings, "auth_allowed_emails", "synthetic@example.com,other@example.com"
    )
    engine, sign_in, _ = await native_database(monkeypatch)
    try:
        first = await sign_in()
        second = await sign_in(actor="other-user", email="other@example.com")
        assert [(await native_post(app, first)).status_code for _ in range(3)] == [200, 200, 429]
        assert (await native_post(app, second)).status_code == 200
        assert runtime.limiter.users["synthetic-user"].requests == 2
        assert runtime.limiter.users["other-user"].requests == 1
    finally:
        await engine.dispose()

"""Customer sign-in on the phone app through app/auth/customer_mobile.py.

Bootstrap's app/auth/mobile.py runs the phone flow. These tests sign a customer
in to the browser with a recorded email code, then confirm phone sign-in.
"""

import base64
import hashlib
import json
import time
from urllib.parse import parse_qs, urlencode, urlsplit

import httpx2
import pytest
from fastapi import HTTPException, Request
from httpx import ASGITransport, AsyncClient
from sqlalchemy import delete, func, select, text, update

from app.auth import customer, customer_mobile, mobile
from app.customer_methods import flow
from app.customer_methods.google import GoogleExternal
from app.db.customer_models import CustomerIdentity, PersonalAccount
from app.db.models import MobileSession
from app.main import app
from app.routes import mobile_auth as mobile_routes
from app.services.customer_identity import (
    CustomerRuntime,
    RecordingEmailSender,
    customer_settings,
)
from tests import google_fake

BASE = "/auth/customer"
AUTHORIZE = "/auth/mobile/authorize"
STATE = "statecanary" * 4
VERIFIER = "verifiercanary" * 4
EMAIL = "shopper@example.net"


@pytest.fixture
def customer_runtime(monkeypatch, google, configured):
    google.claim_overrides["auth_time"] = int(time.time())
    config = CustomerRuntime(
        origin=google_fake.BASE_URL,
        pepper=b"synthetic-customer-pepper-only!!!",
        sender=RecordingEmailSender(),
        google=GoogleExternal(
            google_fake.CLIENT_ID, google_fake.CLIENT_SECRET, httpx2.MockTransport(google.handler)
        ),
    )
    monkeypatch.setattr(customer_settings, "mode", "synthetic")
    # setitem, not setattr: monkeypatch cannot read an old value back from State.
    monkeypatch.setitem(app.state._state, "customer_runtime", config)
    return config


@pytest.fixture(autouse=True)
def phone_functions():
    for limiter in (mobile_routes.token_limiter, mobile_routes.approve_limiter):
        limiter.reset()
    customer_mobile.register(app)
    yield
    for name in ("mobile_customer_session", "mobile_customer_active"):
        if hasattr(app.state, name):
            delattr(app.state, name)


@pytest.fixture
async def phone():
    """A client with no browser cookie, like the phone app."""
    async with AsyncClient(transport=ASGITransport(app=app), base_url=google_fake.BASE_URL) as c:
        yield c


async def enroll(client, runtime, email=EMAIL) -> str:
    """Sign a new customer in to the browser with an email code. Return the owner ID."""
    session = await client.get(BASE + "/session")
    auth = {"X-CSRF-Token": session.json()["csrf_token"], "Origin": google_fake.BASE_URL}
    started = await client.post(
        BASE + "/email/start", json={"email": email, "purpose": "signin"}, headers=auth
    )
    assert started.status_code == 202, started.text
    code = runtime.sender.messages[-1]["code"]
    verified = await client.post(
        BASE + "/email/verify",
        json={"intent_id": started.json()["intent_id"], "code": code},
        headers=auth,
    )
    assert verified.status_code == 200, verified.text
    return verified.json()["owner_id"]


async def google_start(client, **payload) -> dict:
    """Start a Google sign-in. Return Google's authorize parameters."""
    session = await client.get(BASE + "/session")
    auth = {"X-CSRF-Token": session.json()["csrf_token"], "Origin": google_fake.BASE_URL}
    started = await client.post(
        BASE + "/google/start", json={"purpose": "signin", **payload}, headers=auth
    )
    assert started.status_code == 200, started.text
    query = urlsplit(started.json()["authorization_url"]).query
    return {key: value[0] for key, value in parse_qs(query).items()}


async def google_callback(client, google, authorize_params):
    google.authorize_params = authorize_params
    return await client.get(
        BASE + "/google/callback", params={"state": authorize_params["state"], "code": "fake"}
    )


async def google_sign_in(client, google, **payload):
    """Sign a customer in with the fake Google account. Return the callback reply."""
    return await google_callback(client, google, await google_start(client, **payload))


def saved_next(client):
    """The return path in the signed session cookie, or None."""
    value = client.cookies.get("session") or client.cookies.get("__Host-session")
    return json.loads(base64.b64decode(value.split(".")[0])).get(flow.NEXT)


def params() -> dict:
    return {"code_challenge": mobile._challenge(VERIFIER), "state": STATE}


def authorize_path() -> str:
    return f"{AUTHORIZE}?{urlencode(params())}"


async def phone_code(browser, email=EMAIL) -> str:
    consent = await browser.get(AUTHORIZE, params=params())
    assert consent.status_code == 200, consent.text
    assert email in consent.text
    csrf = (await browser.get("/auth/session")).json()["csrf_token"]
    subject = consent.text.split('name="subject" value="')[1][:32]
    approved = await browser.post(
        AUTHORIZE,
        data={**params(), "csrf": csrf, "subject": subject},
        headers={"Origin": "null", "Sec-Fetch-Site": "same-origin"},
    )
    assert approved.status_code == 303, approved.text
    return parse_qs(urlsplit(approved.headers["location"]).query)["code"][0]


async def phone_token(browser, phone, email=EMAIL) -> str:
    code = await phone_code(browser, email)
    reply = await phone.post("/auth/mobile/token", json={"code": code, "code_verifier": VERIFIER})
    assert reply.status_code == 200, reply.text
    return reply.json()["access_token"]


def bearer(token: str) -> dict:
    return {"Authorization": f"Bearer {token}"}


async def session_row(db_session, token: str) -> MobileSession:
    db_session.expire_all()
    digest = hashlib.sha256(token.encode("ascii")).hexdigest()
    return await db_session.scalar(select(MobileSession).where(MobileSession.token_hash == digest))


async def is_customer_page(browser) -> bool:
    """True when the phone sign-in page shows the consent form for a customer."""
    page = await browser.get(AUTHORIZE, params=params())
    assert page.status_code in {200, 302}, page.text
    return page.status_code == 200


async def reports_customer(browser) -> bool:
    session = await browser.get("/auth/session")
    return session.status_code == 200 and session.json()["auth_method"] == "customer"


async def test_an_email_customer_signs_in_on_the_phone(customer_runtime, google_client, phone):
    owner_id = await enroll(google_client, customer_runtime)
    session = (await google_client.get("/auth/session")).json()
    assert session["user_id"] == owner_id and owner_id.startswith("customer:")
    assert session["subject_kind"] == "customer"
    token = await phone_token(google_client, phone)
    phone_session = await phone.get("/auth/mobile/session", headers=bearer(token))
    assert phone_session.json()["subject_kind"] == "customer"
    me = await phone.get("/api/me", headers=bearer(token))
    assert me.status_code == 200 and me.json()["user_id"] == owner_id


async def test_a_google_customer_returns_to_the_phone_sign_in_page(
    customer_runtime, google, google_client, phone, monkeypatch
):
    monkeypatch.setattr(customer_runtime, "success_path", "/home")
    callback = await google_sign_in(google_client, google, next=authorize_path())
    assert callback.status_code == 303 and callback.headers["location"] == authorize_path()
    token = await phone_token(google_client, phone, google_fake.OWNER_EMAIL)
    me = await phone.get("/api/me", headers=bearer(token))
    assert me.status_code == 200 and me.json()["user_id"].startswith("customer:")


@pytest.mark.parametrize(
    "unsafe", ["//evil.example/x", "https://evil.example/x", "/\\evil.example", "/a\nb"]
)
async def test_google_sign_in_ignores_a_next_path_that_leaves_the_app(
    customer_runtime, google, google_client, monkeypatch, unsafe
):
    monkeypatch.setattr(customer_runtime, "success_path", "/home")
    callback = await google_sign_in(google_client, google, next=unsafe)
    assert callback.status_code == 303 and callback.headers["location"] == "/home"


async def test_a_later_google_start_without_next_drops_the_earlier_path(
    customer_runtime, google, google_client, monkeypatch
):
    monkeypatch.setattr(customer_runtime, "success_path", "/home")
    session = await google_client.get(BASE + "/session")
    auth = {"X-CSRF-Token": session.json()["csrf_token"], "Origin": google_fake.BASE_URL}
    first = await google_client.post(
        BASE + "/google/start", json={"purpose": "signin", "next": "/account"}, headers=auth
    )
    assert first.status_code == 200, first.text
    callback = await google_sign_in(google_client, google)
    assert callback.headers["location"] == "/home"


async def test_a_return_path_works_without_a_success_path(
    customer_runtime, google, google_client
):
    assert customer_runtime.success_path is None
    callback = await google_sign_in(google_client, google, next=authorize_path())
    assert callback.status_code == 303 and callback.headers["location"] == authorize_path()


async def test_without_a_return_path_or_success_path_the_callback_answers_json(
    customer_runtime, google, google_client
):
    callback = await google_sign_in(google_client, google)
    assert callback.status_code == 200 and callback.json()["owner_id"].startswith("customer:")


async def test_a_callback_does_not_use_another_intents_return_path(
    customer_runtime, google, google_client, monkeypatch
):
    # A later start replaces the browser flow, so the earlier intent's callback fails
    # and never opens the later path. The callback's intent check is a second guard.
    monkeypatch.setattr(customer_runtime, "success_path", "/home")
    first = await google_start(google_client)
    await google_start(google_client, next="/account")
    assert saved_next(google_client)["path"] == "/account"
    callback = await google_callback(google_client, google, first)
    # The failed callback returns to the login screen with a message, not to the later path.
    assert (callback.status_code, callback.headers["location"]) == (
        303, "/login?error=signin_failed",
    )
    assert (await google_client.get("/auth/customer/session")).json()["account_id"] is None


async def test_a_cancelled_google_sign_in_keeps_its_return_path(
    customer_runtime, google, google_client, monkeypatch
):
    """A person who cancels at Google and tries again still returns to the phone page."""
    monkeypatch.setattr(customer_runtime, "success_path", "/home")
    started = await google_start(google_client, next=authorize_path())
    cancelled = await google_client.get(
        BASE + "/google/callback", params={"state": started["state"], "error": "access_denied"}
    )
    assert cancelled.status_code == 303
    assert cancelled.headers["location"] == "/login?" + urlencode(
        {"error": "signin_failed", "next": authorize_path()}
    )
    # A refused callback of another intent does not get this intent's path.
    first = await google_start(google_client)
    await google_start(google_client, next=authorize_path())
    refused = await google_client.get(
        BASE + "/google/callback", params={"state": first["state"], "error": "access_denied"}
    )
    assert (refused.status_code, refused.headers["location"]) == (
        303, "/login?error=signin_failed",
    )


@pytest.mark.parametrize("purpose", ["link", "reauth"])
async def test_only_a_sign_in_keeps_a_return_path(
    customer_runtime, google_client, purpose
):
    await enroll(google_client, customer_runtime)
    await google_start(google_client, next="/account")
    assert saved_next(google_client)["path"] == "/account"
    await google_start(google_client, purpose=purpose, next="/account")
    assert saved_next(google_client) is None


async def test_a_non_ascii_return_path_is_not_kept(customer_runtime, google_client):
    await google_start(google_client, next="/caf\u00e9")
    assert saved_next(google_client) is None


async def test_a_return_path_longer_than_the_client_allows_is_refused(
    customer_runtime, google_client
):
    # The client's safeNextPath never sends more than 512 characters.
    session = await google_client.get(BASE + "/session")
    auth = {"X-CSRF-Token": session.json()["csrf_token"], "Origin": google_fake.BASE_URL}
    started = await google_client.post(
        BASE + "/google/start", json={"purpose": "signin", "next": "/" + "a" * 512}, headers=auth
    )
    assert started.status_code == 422


async def test_the_phone_page_agrees_with_the_browser_session(
    customer_runtime, google_client, db_session, monkeypatch
):
    # No customer session.
    assert await reports_customer(google_client) is await is_customer_page(google_client) is False
    await enroll(google_client, customer_runtime)
    assert await reports_customer(google_client) is await is_customer_page(google_client) is True
    # A sandbox that no longer admits the email.
    monkeypatch.setattr(customer_runtime, "mode", "sandbox")
    monkeypatch.setattr(customer_runtime, "allowed_email", "other@example.net")
    monkeypatch.setattr(customer_runtime, "allowed_google_subject", google_fake.OWNER_SUB)
    monkeypatch.setattr(customer_settings, "mode", "sandbox")
    assert await is_customer_page(google_client) is False
    assert await reports_customer(google_client) is False


async def test_the_phone_page_agrees_for_an_account_from_before_0_6_0(
    customer_runtime, google_client, db_session
):
    owner_id = await enroll(google_client, customer_runtime)
    await db_session.execute(
        update(PersonalAccount)
        .where(PersonalAccount.owner_id == owner_id)
        .values(owner_id=google_fake.OWNER_ID)
    )
    await db_session.commit()
    assert await reports_customer(google_client) is await is_customer_page(google_client) is False
    # The old account row has a permitted email, but a host actor is never a customer.
    assert await app.state.mobile_customer_active(db_session, google_fake.OWNER_ID) is False


async def test_the_phone_page_agrees_when_customer_sign_in_is_off(
    customer_runtime, google_client, monkeypatch
):
    await enroll(google_client, customer_runtime)
    monkeypatch.setattr(customer_settings, "mode", "")
    assert await is_customer_page(google_client) is False
    assert await reports_customer(google_client) is False


async def test_a_bearer_header_hides_the_browser_customer(customer_runtime, monkeypatch):
    # The host middleware ignores the customer cookie when an Authorization header is sent.
    def request(headers):
        scope = {"type": "http", "app": app, "headers": headers,
                 "session": {customer.TOKEN: "token"}}
        return Request(scope)

    monkeypatch.setitem(app.state._state, "customer_runtime", None)
    with_header = request([(b"authorization", b"Bearer x")])
    assert await customer_mobile.browser_customer(with_header) is None
    # Without the header, the same request reaches the runtime check.
    with pytest.raises(HTTPException):
        await customer_mobile.browser_customer(request([]))


async def test_turning_customer_sign_in_off_ends_phone_sessions(
    customer_runtime, google_client, phone, db_session, monkeypatch
):
    await enroll(google_client, customer_runtime)
    token = await phone_token(google_client, phone)
    assert (await phone.get("/api/me", headers=bearer(token))).status_code == 200
    monkeypatch.setattr(customer_settings, "mode", "")
    reply = await phone.get("/api/me", headers=bearer(token))
    assert reply.status_code == 403 and reply.json() == {"detail": "not_allowed"}
    assert (await session_row(db_session, token)).revoked_at is not None
    monkeypatch.setattr(customer_settings, "mode", "synthetic")
    assert (await phone.get("/api/me", headers=bearer(token))).status_code == 401


async def test_a_sandbox_that_no_longer_admits_the_email_ends_phone_sessions(
    customer_runtime, google_client, phone, db_session, monkeypatch
):
    await enroll(google_client, customer_runtime)
    token = await phone_token(google_client, phone)
    monkeypatch.setattr(customer_runtime, "mode", "sandbox")
    monkeypatch.setattr(customer_runtime, "allowed_email", EMAIL)
    monkeypatch.setattr(customer_runtime, "allowed_google_subject", google_fake.OWNER_SUB)
    monkeypatch.setattr(customer_settings, "mode", "sandbox")
    assert (await phone.get("/api/me", headers=bearer(token))).status_code == 200
    monkeypatch.setattr(customer_runtime, "allowed_email", "other@example.net")
    reply = await phone.get("/api/me", headers=bearer(token))
    assert reply.status_code == 403 and reply.json() == {"detail": "not_allowed"}
    assert (await session_row(db_session, token)).revoked_at is not None


async def test_a_broken_runtime_refuses_phone_requests_and_keeps_the_session(
    customer_runtime, google_client, phone, db_session, monkeypatch
):
    await enroll(google_client, customer_runtime)
    token = await phone_token(google_client, phone)
    monkeypatch.setitem(app.state._state, "customer_runtime", None)
    reply = await phone.get("/api/me", headers=bearer(token))
    assert reply.status_code == 503 and reply.json() == {"detail": "customer_check_unavailable"}
    assert (await session_row(db_session, token)).revoked_at is None
    monkeypatch.setitem(app.state._state, "customer_runtime", customer_runtime)
    assert (await phone.get("/api/me", headers=bearer(token))).status_code == 200


async def test_a_customer_phone_session_cannot_reach_operator_routes(
    customer_runtime, google_client, phone
):
    await enroll(google_client, customer_runtime)
    token = await phone_token(google_client, phone)
    for method, path, status in (
        ("GET", "/auth/cli/keys", 403),
        ("DELETE", "/auth/cli/keys/any", 403),
        # Only an agent key can sign itself out here.
        ("POST", "/auth/cli/logout", 401),
    ):
        reply = await phone.request(method, path, headers=bearer(token))
        assert reply.status_code == status, (path, reply.text)
    # The phone credential still works where it should.
    assert (await phone.get("/api/me", headers=bearer(token))).status_code == 200


async def test_turning_customer_sign_in_off_refuses_the_code_exchange(
    customer_runtime, google_client, phone, db_session, monkeypatch
):
    await enroll(google_client, customer_runtime)
    code = await phone_code(google_client)
    monkeypatch.setattr(customer_settings, "mode", "")
    reply = await phone.post("/auth/mobile/token", json={"code": code, "code_verifier": VERIFIER})
    assert reply.status_code == 403, reply.text
    assert await db_session.scalar(select(func.count()).select_from(MobileSession)) == 0


async def test_the_guides_statements_end_one_customers_sessions(
    customer_runtime, google_client, phone, db_session
):
    # The SQL from RECIPE.md "Phone app", for one customer, in the guide's order.
    owner_id = await enroll(google_client, customer_runtime)
    token = await phone_token(google_client, phone)
    pending = await phone_code(google_client)
    account = await db_session.scalar(
        select(PersonalAccount).where(PersonalAccount.owner_id == owner_id)
    )
    names = {"owner": owner_id, "account": account.id}
    await db_session.execute(
        text("UPDATE recipe_customer_sessions SET revoked = TRUE WHERE account_id = :account"),
        names,
    )
    await db_session.commit()
    # The revoked browser session can no longer confirm a phone sign-in.
    assert await reports_customer(google_client) is False
    assert await is_customer_page(google_client) is False
    for statement in (
        "DELETE FROM mobile_auth_codes WHERE actor = :owner AND subject_kind = 'customer'",
        "UPDATE mobile_sessions SET revoked_at = CURRENT_TIMESTAMP"
        " WHERE actor = :owner AND subject_kind = 'customer' AND revoked_at IS NULL",
    ):
        await db_session.execute(text(statement), names)
    await db_session.commit()
    assert (await phone.get("/api/me", headers=bearer(token))).status_code == 401
    exchange = await phone.post(
        "/auth/mobile/token", json={"code": pending, "code_verifier": VERIFIER}
    )
    assert exchange.status_code == 400 and exchange.json()["detail"] == "invalid_mobile_grant"


async def test_an_account_with_no_email_identity_loses_browser_and_phone_access(
    customer_runtime, google_client, phone, db_session
):
    owner_id = await enroll(google_client, customer_runtime)
    token = await phone_token(google_client, phone)
    active = app.state.mobile_customer_active
    assert await active(db_session, owner_id) is True
    account = await db_session.scalar(
        select(PersonalAccount).where(PersonalAccount.owner_id == owner_id)
    )
    await db_session.execute(
        delete(CustomerIdentity).where(CustomerIdentity.account_id == account.id)
    )
    await db_session.commit()
    assert await active(db_session, owner_id) is False
    browser_reply = await google_client.get("/auth/session")
    assert browser_reply.status_code == 401
    assert await is_customer_page(google_client) is False
    reply = await phone.get("/api/me", headers=bearer(token))
    assert reply.status_code == 403 and reply.json() == {"detail": "not_allowed"}
    assert (await session_row(db_session, token)).revoked_at is not None


async def test_an_unknown_actor_is_not_active(customer_runtime, db_session):
    active = app.state.mobile_customer_active
    assert await active(db_session, "customer:00000000-0000-0000-0000-000000000000") is False
    assert await active(db_session, google_fake.OWNER_ID) is False

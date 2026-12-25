"""Phone and Apple sign-in, owner proof, and account deletion, with test providers only."""

import asyncio
import shutil
import subprocess
import sys
import time
import tomllib
from pathlib import Path
from urllib.parse import parse_qs, urlsplit

import httpx2
import pytest
from httpx import ASGITransport, AsyncClient
from sqlalchemy import func, select, update
from sqlalchemy.ext.asyncio import AsyncSession

from app.auth import customer_mobile, mobile
from app.auth.middleware import ACTOR_SUB_HEADER
from app.customer_methods import apple as apple_method
from app.customer_methods import flow, sms
from app.db.customer_models import (
    CustomerAppleToken,
    CustomerIdentity,
    CustomerIntent,
    CustomerRate,
    CustomerRegistration,
    CustomerSession,
    PersonalAccount,
)
from app.db.models import MobileAuthCode, MobileSession, UserProfile
from app.main import app
from app.services import cli_login_service, customer_deletion
from app.services.customer_identity import (
    DAY,
    FRESH_SECONDS,
    RESTORE_TTL,
    AccountPendingDeletion,
    CustomerSettings,
    account_for_owner,
    customer_settings,
    proof_methods,
)
from tests import google_fake
from tests.customer_fakes import BUNDLE_ID, SERVICES_ID, AppleFake, full_runtime

BASE = "/auth/customer"
EMAIL = "owner@example.com"
PHONE = "+14155552671"
OTHER_PHONE = "+14155552672"
VERIFIER = "verifiercanary" * 4


@pytest.fixture
def apple():
    return AppleFake()


@pytest.fixture
def clock():
    """Seconds added to the real time."""
    return {"offset": 0}


@pytest.fixture
def runtime(monkeypatch, google, configured, apple, clock):
    google.claim_overrides["auth_time"] = int(time.time())
    config = full_runtime(google, apple, clock=lambda: time.time() + clock["offset"])
    monkeypatch.setattr(customer_settings, "mode", "synthetic")
    monkeypatch.setitem(app.state._state, "customer_runtime", config)
    customer_mobile.register(app)
    yield config
    for name in list(app.state._state):
        if name.startswith(("mobile_customer_", "customer_phone_")):
            delattr(app.state, name)


def new_client():
    return AsyncClient(transport=ASGITransport(app=app), base_url=google_fake.BASE_URL)


@pytest.fixture
async def browser(runtime, google_client):
    return google_client


@pytest.fixture
async def other(runtime, google_client):
    async with new_client() as client:
        yield client


async def post(client, path, body=None):
    session = await client.get(BASE + "/session")
    assert session.status_code == 200, session.text
    headers = {"X-CSRF-Token": session.json()["csrf_token"], "Origin": google_fake.BASE_URL}
    return await client.post(BASE + path, json=body or {}, headers=headers)


async def email_sign_in(client, runtime, email=EMAIL):
    started = await post(client, "/email/start", {"email": email})
    code = runtime.sender.messages[-1]["code"]
    return await post(
        client, "/email/verify", {"intent_id": started.json()["intent_id"], "code": code}
    )


async def google_sign_in(client, google, purpose="signin"):
    started = await post(client, "/google/start", {"purpose": purpose})
    assert started.status_code == 200, started.text
    query = parse_qs(urlsplit(started.json()["authorization_url"]).query)
    google.authorize_params = {k: v[0] for k, v in query.items()}
    return await client.get(
        BASE + "/google/callback", params={"state": query["state"][0], "code": "fake"}
    )


def texts(runtime):
    return runtime.sms.verifier.messages


async def text_code(client, runtime, purpose="signin", phone=PHONE):
    started = await post(client, "/sms/start", {"phone": phone, "purpose": purpose})
    assert started.status_code == 202, started.text
    return {"intent_id": started.json()["intent_id"], "code": texts(runtime)[-1]["code"]}


async def sms_flow(client, runtime, purpose="signin", phone=PHONE):
    return await post(client, "/sms/verify", await text_code(client, runtime, purpose, phone))


async def account_with_phone(client, runtime, email=EMAIL, phone=PHONE):
    first = await email_sign_in(client, runtime, email)
    assert first.status_code == 200, first.text
    linked = await sms_flow(client, runtime, "link", phone)
    assert linked.status_code == 200, linked.text
    assert linked.json() == first.json()
    return first.json()


async def apple_start(client, apple, purpose="signin", **extra):
    started = await post(client, "/apple/start", {"purpose": purpose, **extra})
    assert started.status_code == 200, started.text
    url = urlsplit(started.json()["authorization_url"])
    assert (url.scheme, url.netloc, url.path) == (
        "https", "appleid.apple.com", "/auth/authorize",
    )
    query = {k: v[0] for k, v in parse_qs(url.query).items()}
    assert query["response_mode"] == "form_post" and query["scope"] == "email"
    assert query["client_id"] == SERVICES_ID
    apple.nonce = query["nonce"]
    return query["state"]


async def apple_return(client, state, code="apple-code"):
    """Apple's cross-site POST, which has no cookie, and then the browser's GET."""
    async with new_client() as cookieless:
        posted = await cookieless.post(
            BASE + "/apple/callback", data={"state": state, "code": code},
            headers={"Origin": "https://appleid.apple.com"},
        )
    assert posted.status_code == 303, posted.text
    assert "set-cookie" not in posted.headers
    return await client.get(posted.headers["location"])


async def apple_sign_in(client, apple, purpose="signin"):
    return await apple_return(client, await apple_start(client, apple, purpose))


async def count(db, table):
    db.expire_all()
    return await db.scalar(select(func.count()).select_from(table))


async def methods(client):
    reply = await client.get("/api/customer/account")
    assert reply.status_code == 200, reply.text
    return {item["kind"]: item["label"] for item in reply.json()["methods"]}


async def request_deletion(client):
    reply = await post(client, "/deletion", {"confirm": True})
    assert reply.status_code == 200, reply.text
    return reply.json()["delete_after"]


# --- Configuration ---------------------------------------------------------


async def test_a_disabled_method_refuses_its_routes(browser, runtime, monkeypatch):
    monkeypatch.setattr(runtime, "methods", frozenset({"email"}))
    for path, body in (
        ("/sms/start", {"phone": PHONE}),
        ("/apple/start", {}),
        ("/google/start", {}),
        ("/apple/native/start", {}),
    ):
        refused = await post(browser, path, body)
        assert (refused.status_code, refused.json()) == (404, {"detail": "method_disabled"})
    assert (await email_sign_in(browser, runtime)).status_code == 200
    assert texts(runtime) == []


@pytest.mark.parametrize(
    "broken",
    [
        {"apple": None},
        {"sms": None},
        {"methods": frozenset()},
        {"methods": frozenset({"email", "fax"})},
        {"grace_days": -1},
        {"grace_days": 366},
        {"account_path": "//evil.example"},
    ],
)
def test_the_runtime_refuses_a_broken_configuration(google, apple, configured, broken):
    with pytest.raises(ValueError):
        full_runtime(google, apple, **broken)


@pytest.mark.parametrize("file", ["app", "render"])
def test_the_client_offers_the_methods_that_the_server_enables(file):
    """The form reads a checked-in file, so it needs no request before it shows."""
    root = Path(__file__).resolve().parents[2]
    config = tomllib.loads((root / f"config/{file}.toml").read_text()).get("customer_auth")
    if config is None:
        pytest.skip(f"config/{file}.toml has no customer_auth section")
    defaults = CustomerSettings.model_fields
    enabled = config.get("methods", defaults["methods"].default)
    grace = config.get("deletion_grace_days", defaults["deletion_grace_days"].default)
    source = (root / "client/src/recipes/customer-auth/config.ts").read_text()
    listed = source.split("METHODS: readonly CustomerMethod[] = [")[1].split("]")[0]
    assert sorted(part.strip().strip('"') for part in listed.split(",") if part.strip()) == sorted(
        enabled
    )
    assert f"DELETION_GRACE_DAYS = {grace};" in source
    # Each Apple button needs its own ID, and a blank one turns that button off.
    for flag, setting in (("WEB", "apple_services_id"), ("IOS", "apple_bundle_id")):
        shown = "apple" in enabled and bool(config.get(setting, defaults[setting].default))
        assert f"APPLE_ON_{flag} = {str(shown).lower()};" in source


# --- Phone -----------------------------------------------------------------


async def test_a_linked_phone_signs_in_to_the_same_account(browser, other, runtime, db_session):
    account = await account_with_phone(browser, runtime)
    signed_in = await sms_flow(other, runtime)
    assert signed_in.status_code == 200, signed_in.text
    assert signed_in.json() == account
    profile = await other.get("/api/me")
    assert profile.json()["user_id"] == account["owner_id"]
    identity = await db_session.get(CustomerIdentity, ("phone", PHONE))
    assert identity.contact_email is None
    assert await methods(other) == {"email": "o…@example.com", "sms": "Phone ending in 71"}


async def test_an_unlinked_number_looks_like_a_linked_one_and_gets_no_text(
    browser, other, runtime, db_session
):
    await account_with_phone(browser, runtime)
    sent = len(texts(runtime))
    linked = await post(other, "/sms/start", {"phone": PHONE})
    assert len(texts(runtime)) == sent + 1
    unlinked = await post(other, "/sms/start", {"phone": OTHER_PHONE})
    assert len(texts(runtime)) == sent + 1
    assert linked.status_code == unlinked.status_code == 202
    assert linked.json()["message"] == unlinked.json()["message"]
    assert linked.json().keys() == unlinked.json().keys()
    refused = [
        await post(other, "/sms/verify", {"intent_id": reply.json()["intent_id"], "code": "000000"})
        for reply in (linked, unlinked)
    ]
    assert refused[0].status_code == refused[1].status_code == 401
    assert refused[0].json() == refused[1].json()
    assert await count(db_session, PersonalAccount) == 1


async def test_a_failed_check_takes_the_minimum_time(browser, runtime):
    runtime.sms.failure_seconds = 0.3
    started = await post(browser, "/sms/start", {"phone": OTHER_PHONE})
    before = time.monotonic()
    refused = await post(
        browser, "/sms/verify", {"intent_id": started.json()["intent_id"], "code": "123456"}
    )
    assert refused.status_code == 401
    assert time.monotonic() - before >= 0.3


async def test_a_slow_provider_does_not_show_that_a_number_is_linked(
    browser, other, runtime, monkeypatch
):
    await account_with_phone(browser, runtime)
    body = await text_code(other, runtime)

    async def slow(reference, code):
        await asyncio.sleep(5)

    monkeypatch.setattr(runtime.sms.verifier, "check", slow)
    runtime.sms.failure_seconds = 0.6
    before = time.monotonic()
    assert (await post(other, "/sms/verify", body)).status_code == 401
    # The same time as a number that is not linked, whatever the provider does.
    assert 0.6 <= time.monotonic() - before < 1.5


async def test_a_text_code_works_once_and_in_its_own_browser(browser, other, runtime):
    await account_with_phone(browser, runtime)
    body = await text_code(other, runtime)
    async with new_client() as thief:
        assert (await post(thief, "/sms/verify", body)).status_code == 401
    assert (await post(other, "/sms/verify", body)).status_code == 200
    assert (await post(other, "/sms/verify", body)).status_code == 401


async def test_text_code_attempts_are_limited(browser, other, runtime):
    await account_with_phone(browser, runtime)
    body = await text_code(other, runtime)
    for _ in range(5):
        wrong = await post(other, "/sms/verify", {**body, "code": "9999"})
        assert wrong.status_code == 401
    assert (await post(other, "/sms/verify", body)).status_code == 401


@pytest.mark.parametrize(
    ("number", "detail"),
    [
        ("+447400123456", "country_not_supported"),
        ("+18765551234", "country_not_supported"),  # Jamaica also uses +1.
        ("+18005551234", "invalid_phone_number"),  # Toll-free.
        ("+19005551234", "invalid_phone_number"),  # Premium rate.
        ("12345", "invalid_phone_number"),
        ("not a number", "invalid_phone_number"),
    ],
)
async def test_a_refused_number_gets_no_text(browser, runtime, number, detail):
    refused = await post(browser, "/sms/start", {"phone": number})
    assert (refused.status_code, refused.json()) == (422, {"detail": detail})
    assert texts(runtime) == []


async def test_a_national_number_uses_the_first_country(browser, runtime):
    await account_with_phone(browser, runtime, phone="(415) 555-2671")
    assert texts(runtime)[-1]["number"] == PHONE


@pytest.mark.parametrize(("cap", "limit"), [("per_number", 1), ("per_ip", 1), ("per_day", 2)])
async def test_the_daily_cap_stops_texts_and_resets(browser, other, runtime, clock, cap, limit):
    # The first text is a link. It counts for the app, and apart from sign-ins otherwise.
    setattr(runtime.sms, cap, limit)
    await account_with_phone(browser, runtime)
    first = await post(other, "/sms/start", {"phone": PHONE})
    assert len(texts(runtime)) == 2
    capped = await post(other, "/sms/start", {"phone": PHONE})
    # The reply does not show the cap, because that would show a linked number.
    assert capped.status_code == 202 and capped.json()["message"] == first.json()["message"]
    assert len(texts(runtime)) == 2
    clock["offset"] = DAY
    await post(other, "/sms/start", {"phone": PHONE})
    assert len(texts(runtime)) == 3


async def test_a_capped_link_says_so_and_does_not_use_up_other_caps(
    browser, runtime, db_session
):
    runtime.sms.per_number = 1
    await email_sign_in(browser, runtime)
    await text_code(browser, runtime, "link")
    refused = await post(browser, "/sms/start", {"phone": PHONE, "purpose": "link"})
    assert (refused.status_code, refused.json()) == (429, {"detail": "try_later"})
    day = int(time.time()) // DAY
    total = await db_session.get(CustomerRate, runtime.mac(f"day:{day}:sms"))
    assert total.count == 1


async def test_a_number_belongs_to_one_account(browser, other, runtime, db_session):
    await account_with_phone(browser, runtime)
    await email_sign_in(other, runtime, "second@example.com")
    started = await post(other, "/sms/start", {"phone": PHONE, "purpose": "link"})
    # Before the code, nothing shows that another account has the number.
    assert started.status_code == 202
    body = {"intent_id": started.json()["intent_id"], "code": texts(runtime)[-1]["code"]}
    refused = await post(other, "/sms/verify", body)
    assert (refused.status_code, refused.json()) == (409, {"detail": "phone_in_use"})
    assert (await methods(other)).keys() == {"email"}
    assert await count(db_session, PersonalAccount) == 2


async def test_an_account_has_one_number(browser, runtime):
    await account_with_phone(browser, runtime)
    refused = await post(browser, "/sms/start", {"phone": OTHER_PHONE, "purpose": "link"})
    # The last sign-in was the text code, which does not prove the owner here.
    assert (refused.status_code, refused.json()) == (403, {"detail": "owner_proof_required"})
    await email_sign_in(browser, runtime)
    refused = await post(browser, "/sms/start", {"phone": OTHER_PHONE, "purpose": "link"})
    assert (refused.status_code, refused.json()) == (409, {"detail": "phone_already_linked"})


async def test_a_provider_failure_shows_only_to_a_signed_in_customer(
    browser, other, runtime, monkeypatch, caplog
):
    await account_with_phone(browser, runtime)

    async def broken(number):
        raise RuntimeError(f"provider error for {number}")

    monkeypatch.setattr(runtime.sms.verifier, "start", broken)
    assert (await post(other, "/sms/start", {"phone": PHONE})).status_code == 202
    async with new_client() as third:
        await email_sign_in(third, runtime, "third@example.com")
        # The text of a link goes out after the reply, so the reply cannot show the failure.
        hidden = await post(third, "/sms/start", {"phone": OTHER_PHONE, "purpose": "link"})
    assert hidden.status_code == 202, hidden.text
    # A fresh sign-in uses the customer's own number, so its reply shows the failure.
    failed = await post(browser, "/sms/start", {"phone": PHONE, "purpose": "reauth"})
    assert (failed.status_code, failed.json()) == (503, {"detail": "sms_unavailable"})
    assert PHONE not in caplog.text and OTHER_PHONE not in caplog.text


async def test_twilio_verify_requests_and_answers():
    service, reference = "VA" + "a" * 32, "VE" + "b" * 32
    calls, answers = [], []

    def handler(request):
        calls.append(request)
        return answers.pop(0)

    client = sms.TwilioVerify(service, "SKkey", "secret", httpx2.MockTransport(handler))
    answers.append(httpx2.Response(201, json={"sid": reference, "status": "pending"}))
    assert await client.start(PHONE) == reference
    assert str(calls[0].url) == f"https://verify.twilio.com/v2/Services/{service}/Verifications"
    assert parse_qs(calls[0].content.decode()) == {"To": [PHONE], "Channel": ["sms"]}
    assert calls[0].headers["authorization"].startswith("Basic ")
    for status, body, expected in (
        (200, {"status": "approved"}, True),
        (200, {"status": "pending"}, False),
        (404, {}, False),
    ):
        answers.append(httpx2.Response(status, json=body))
        assert await client.check(reference, "123456") is expected
    assert parse_qs(calls[-1].content.decode()) == {
        "VerificationSid": [reference], "Code": ["123456"],
    }
    for call in (client.start(PHONE), client.check(reference, "123456")):
        answers.append(httpx2.Response(500, json={"message": f"failed for {PHONE}"}))
        with pytest.raises(RuntimeError) as failure:
            await call
        assert PHONE not in str(failure.value)


# --- Owner proof -----------------------------------------------------------


async def test_a_text_sign_in_does_not_prove_the_owner_of_an_account_with_email(
    browser, other, runtime, apple, db_session
):
    await account_with_phone(browser, runtime)
    await sms_flow(other, runtime)
    account = (await other.get("/api/customer/account")).json()
    assert account["proof_methods"] == ["email"] and account["owner_proof"] is False
    refused = {"detail": "owner_proof_required"}
    for path, body in (
        ("/deletion", {"confirm": True}),
        ("/apple/start", {"purpose": "link"}),
        ("/sms/start", {"phone": OTHER_PHONE, "purpose": "link"}),
    ):
        reply = await post(other, path, body)
        assert (reply.status_code, reply.json()) == (403, refused)
    row = (await db_session.scalars(select(PersonalAccount))).one()
    assert row.status == "active"


async def test_a_text_code_counts_only_without_another_method(browser, runtime, db_session):
    account = await account_with_phone(browser, runtime)
    assert await proof_methods(db_session, account["account_id"]) == {"email"}
    await db_session.delete(await db_session.get(CustomerIdentity, ("email-code", EMAIL)))
    await db_session.flush()
    assert await proof_methods(db_session, account["account_id"]) == {"sms"}
    await db_session.rollback()


async def test_owner_proof_expires(browser, runtime, clock):
    await email_sign_in(browser, runtime)
    clock["offset"] = FRESH_SECONDS + 5
    refused = await post(browser, "/sms/start", {"phone": PHONE, "purpose": "link"})
    assert (refused.status_code, refused.json()) == (403, {"detail": "owner_proof_required"})
    assert texts(runtime) == []


async def test_a_session_from_before_the_upgrade_has_no_owner_proof(
    browser, runtime, db_session
):
    await email_sign_in(browser, runtime)
    await db_session.execute(update(CustomerSession).values(method=None))
    await db_session.commit()
    assert (await browser.get("/api/me")).status_code == 200
    assert (await post(browser, "/deletion", {"confirm": True})).status_code == 403


async def test_a_google_customer_can_add_a_phone(browser, runtime, google):
    assert (await google_sign_in(browser, google)).status_code == 200
    assert (await sms_flow(browser, runtime, "link")).status_code == 200
    assert (await methods(browser)).keys() == {"google", "sms"}


# --- Apple on the web ------------------------------------------------------


async def test_apple_sign_up_and_return(browser, other, runtime, apple, db_session):
    first = await apple_sign_in(browser, apple)
    assert first.status_code == 200, first.text
    assert (await apple_sign_in(other, apple)).json() == first.json()
    assert await count(db_session, PersonalAccount) == 1
    stored = (await db_session.scalars(select(CustomerAppleToken))).one()
    assert "refresh-" not in stored.sealed_token
    opened = apple_method.unseal(runtime, stored.sealed_token, stored.subject, stored.client_id)
    assert opened == "refresh-" + SERVICES_ID
    with pytest.raises(Exception):  # noqa: B017 -- any failure: the seal names its row
        apple_method.unseal(runtime, stored.sealed_token, "someone-else", stored.client_id)
    assert apple.exchanged[0]["redirect_uri"] == google_fake.BASE_URL + BASE + "/apple/callback"


async def test_an_apple_relay_address_is_marked(browser, runtime, apple, db_session):
    apple.claims.update(email="abc@privaterelay.example", is_private_email=True)
    assert (await apple_sign_in(browser, apple)).status_code == 200
    identity = (await db_session.scalars(select(CustomerIdentity))).one()
    assert identity.private_relay is True
    assert identity.contact_email == "abc@privaterelay.example"
    assert await methods(browser) == {"apple": "Hidden email address"}


async def test_apple_does_not_merge_accounts_by_email(browser, other, runtime, apple):
    apple.claims["email"] = EMAIL
    first = await email_sign_in(browser, runtime)
    second = await apple_sign_in(other, apple)
    assert second.status_code == 200
    assert second.json()["account_id"] != first.json()["account_id"]


async def test_apple_links_to_a_signed_in_account(browser, other, runtime, apple):
    first = await email_sign_in(browser, runtime)
    linked = await apple_sign_in(browser, apple, "link")
    assert linked.json() == first.json()
    assert (await apple_sign_in(other, apple)).json() == first.json()


@pytest.mark.parametrize(
    "claims",
    [
        {"iss": "https://evil.example"},
        {"aud": "another.app"},
        {"aud": [SERVICES_ID, "another.app"]},
        {"exp": 1},
        {"nonce": "wrong"},
        {"email_verified": "false"},
        {"email": ""},
        {"sub": ""},
    ],
)
async def test_apple_refuses_a_bad_identity_token(browser, runtime, apple, db_session, claims):
    state = await apple_start(browser, apple)
    apple.claims.update(claims)
    assert (await apple_return(browser, state)).status_code == 401
    assert await count(db_session, PersonalAccount) == 0


async def test_apple_refuses_another_signature(browser, runtime, apple, monkeypatch):
    state = await apple_start(browser, apple)
    honest = apple.token
    monkeypatch.setattr(
        apple, "token", lambda client_id: honest(client_id, key=AppleFake().signing_key)
    )
    assert (await apple_return(browser, state)).status_code == 401


async def test_apple_state_works_once_and_in_its_own_browser(browser, other, runtime, apple):
    state = await apple_start(browser, apple)
    await other.get(BASE + "/session")
    assert (await apple_return(other, state)).status_code == 401
    assert (await apple_return(browser, state)).status_code == 200
    assert (await apple_return(browser, state)).status_code == 401


async def test_an_apple_cancel_returns_to_sign_in(browser, runtime, apple, monkeypatch):
    monkeypatch.setattr(runtime, "success_path", "/home")
    state = await apple_start(browser, apple)
    cancelled = await browser.post(
        BASE + "/apple/callback", data={"state": state, "error": "user_cancelled_authorize"}
    )
    assert cancelled.headers["location"] == f"{BASE}/apple/callback?state={state}"
    page = await browser.get(cancelled.headers["location"])
    assert (page.status_code, page.headers["location"]) == (303, "/login?error=login_failed")


@pytest.mark.parametrize("body", [b"state=x", b"\xff", b"", b"state=" + b"a" * 20000])
async def test_apple_form_post_refuses_other_input(browser, body):
    refused = await browser.post(BASE + "/apple/callback", content=body)
    assert refused.status_code in {400, 413}


async def test_a_redirect_link_returns_to_the_account_screen(
    browser, runtime, apple, google, monkeypatch
):
    monkeypatch.setattr(runtime, "success_path", "/home")
    await email_sign_in(browser, runtime)
    linked = await apple_sign_in(browser, apple, "link")
    assert linked.headers["location"] == "/account"
    again = await apple_sign_in(browser, apple, "reauth")
    assert again.headers["location"] == "/account"
    assert (await apple_sign_in(browser, apple)).headers["location"] == "/home"


# --- Apple in the iOS app --------------------------------------------------


async def native(client, apple, **overrides):
    """Run Apple's sheet for a sign-in. Return the finish reply."""
    started = await client.post(BASE + "/apple/native/start")
    assert started.status_code == 200, started.text
    apple.nonce = started.json()["nonce"]
    body = {
        "intent_id": started.json()["intent_id"],
        "identity_token": apple.token(BUNDLE_ID),
        "authorization_code": "native-code",
        "code_challenge": mobile._challenge(VERIFIER),
        **overrides,
    }
    return body, await client.post(BASE + "/apple/native/finish", json=body)


async def phone_headers(client, code):
    reply = await client.post(
        "/auth/mobile/token", json={"code": code, "code_verifier": VERIFIER}
    )
    assert reply.status_code == 200, reply.text
    return {"Authorization": "Bearer " + reply.json()["access_token"]}


async def test_native_apple_gives_the_phone_credential(other, runtime, apple, db_session):
    body, finished = await native(other, apple)
    assert finished.status_code == 200, finished.text
    assert finished.json()["status"] == "signed_in"
    assert "set-cookie" not in finished.headers
    headers = await phone_headers(other, finished.json()["code"])
    profile = await other.get("/api/me", headers=headers)
    assert profile.status_code == 200, profile.text
    assert profile.json()["user_id"].startswith("customer:")
    stored = (await db_session.scalars(select(CustomerAppleToken))).one()
    assert stored.client_id == BUNDLE_ID
    # The sign-in leaves no usable browser session behind.
    assert (await db_session.scalars(select(CustomerSession))).one().revoked is True
    assert (await other.post(BASE + "/apple/native/finish", json=body)).status_code == 401


async def test_native_apple_refuses_a_mismatch(other, runtime, apple, db_session):
    _, web_token = await native(other, apple, identity_token=apple.token(SERVICES_ID))
    assert web_token.status_code == 401
    _, stolen = await native(other, apple, identity_token=apple.token(BUNDLE_ID, sub="victim"))
    assert stolen.status_code == 401
    _, spent = await native(other, apple, authorization_code="spent")
    assert spent.status_code == 401
    assert await count(db_session, PersonalAccount) == 0


# --- Deletion --------------------------------------------------------------


async def test_deletion_ends_every_session_and_a_sign_in_can_restore(
    browser, other, runtime, db_session, clock
):
    account = await account_with_phone(browser, runtime)
    await email_sign_in(browser, runtime)
    await email_sign_in(other, runtime)
    delete_after = await request_deletion(browser)
    assert delete_after == pytest.approx(time.time() + 30 * DAY, abs=5)
    for client in (browser, other):
        assert (await client.get("/api/me")).status_code == 401
    with pytest.raises(AccountPendingDeletion):
        await account_for_owner(db_session, account["owner_id"])
    await db_session.rollback()

    signed_in = await email_sign_in(other, runtime)
    assert signed_in.json() == {"status": "pending_deletion", "delete_after": delete_after}
    # The restore cookie opens nothing else.
    assert (await other.get("/api/me")).status_code == 401
    assert (await other.get(BASE + "/session")).json()["account_id"] is None
    restored = await post(other, "/restore")
    assert restored.status_code == 200, restored.text
    assert restored.json() == account
    assert (await other.get("/api/me")).status_code == 200
    assert (await browser.get("/api/me")).status_code == 401
    assert (await post(browser, "/restore")).status_code == 401
    assert await customer_deletion.delete_due_accounts(app, runtime) == 0


async def test_a_restore_token_expires(browser, runtime, clock):
    await email_sign_in(browser, runtime)
    await request_deletion(browser)
    await email_sign_in(browser, runtime)
    clock["offset"] = RESTORE_TTL + 5
    assert (await post(browser, "/restore")).status_code == 401


async def test_no_restore_after_the_grace_period(browser, runtime, clock):
    await email_sign_in(browser, runtime)
    await request_deletion(browser)
    clock["offset"] = 30 * DAY + 5
    assert (await email_sign_in(browser, runtime)).status_code == 401


async def test_a_redirect_sign_in_offers_the_restore(browser, runtime, google, monkeypatch):
    monkeypatch.setattr(runtime, "success_path", "/home")
    await google_sign_in(browser, google)
    delete_after = await request_deletion(browser)
    offered = await google_sign_in(browser, google)
    assert offered.headers["location"] == f"/login?restore={delete_after}"
    assert (await post(browser, "/restore")).status_code == 200


async def test_permanent_deletion_removes_every_row(
    browser, other, runtime, apple, db_session, clock
):
    cleaned = []

    async def clean(db, deleted):
        assert await db.get(PersonalAccount, deleted.account_id) is not None
        cleaned.append(deleted)

    runtime.on_delete = (clean,)
    runtime.on_registered = lambda event: _done()
    keeper = await email_sign_in(other, runtime, "keeper@example.com")
    account = await account_with_phone(browser, runtime)
    await email_sign_in(browser, runtime)
    await apple_sign_in(browser, apple, "link")
    _, finished = await native(other, apple)
    await phone_headers(other, finished.json()["code"])
    await browser.get("/api/me")
    await request_deletion(browser)
    assert await customer_deletion.delete_due_accounts(app, runtime) == 0
    clock["offset"] = 30 * DAY + 5
    assert await customer_deletion.delete_due_accounts(app, runtime) == 1

    assert [item.account_id for item in cleaned] == [account["account_id"]]
    assert {(call["token"], call["client_id"]) for call in apple.revoked} == {
        ("refresh-" + SERVICES_ID, SERVICES_ID),
        ("refresh-" + BUNDLE_ID, BUNDLE_ID),
    }
    db_session.expire_all()
    left = (await db_session.scalars(select(PersonalAccount))).all()
    assert [row.id for row in left] == [keeper.json()["account_id"]]
    for table in (CustomerAppleToken, MobileSession, MobileAuthCode):
        assert await count(db_session, table) == 0
    for table in (CustomerIdentity, CustomerRegistration):
        rows = (await db_session.scalars(select(table))).all()
        assert {row.account_id for row in rows} == {keeper.json()["account_id"]}
    assert await db_session.get(UserProfile, account["owner_id"]) is None
    intents = (await db_session.scalars(select(CustomerIntent))).all()
    assert not {i.email for i in intents} & {EMAIL} and not {i.phone for i in intents} & {PHONE}
    # The number and the address are free again.
    fresh = await email_sign_in(browser, runtime)
    assert fresh.json()["account_id"] != account["account_id"]


async def _done():
    return None


@pytest.mark.parametrize("failure", ["apple", "app"])
async def test_a_failed_step_keeps_the_account_for_the_next_run(
    browser, runtime, apple, db_session, clock, failure, caplog
):
    await apple_sign_in(browser, apple)
    await request_deletion(browser)
    clock["offset"] = 30 * DAY + 5

    async def broken(db, deleted):
        raise RuntimeError("canary-error-text")

    if failure == "apple":
        apple.revoke_status = 400
    else:
        runtime.on_delete = (broken,)
    caplog.set_level("INFO")
    assert await customer_deletion.delete_due_accounts(app, runtime) == 0
    assert await count(db_session, CustomerIdentity) == 1
    assert await count(db_session, CustomerAppleToken) == 1
    assert "customer_deletion_failed" in caplog.text and "canary-error-text" not in caplog.text
    apple.revoke_status, runtime.on_delete = 200, ()
    assert await customer_deletion.delete_due_accounts(app, runtime) == 1
    assert await count(db_session, PersonalAccount) == 0


async def test_a_kept_profile_holds_no_values(browser, runtime, db_session):
    runtime.grace_days = 0
    runtime.keep_profile = True
    owner_id = (await email_sign_in(browser, runtime)).json()["owner_id"]
    await browser.get("/api/me")
    await db_session.execute(
        update(UserProfile).where(UserProfile.user_id == owner_id).values(timezone="Asia/Tokyo")
    )
    await db_session.commit()
    await request_deletion(browser)
    assert await count(db_session, PersonalAccount) == 0
    profile = await db_session.get(UserProfile, owner_id)
    assert profile.timezone == "UTC"


@pytest.mark.parametrize("works", [True, False])
async def test_no_grace_period_deletes_at_once(browser, runtime, apple, db_session, works):
    runtime.grace_days = 0
    apple.revoke_status = 200 if works else 400
    await apple_sign_in(browser, apple)
    done = await post(browser, "/deletion", {"confirm": True})
    assert done.status_code == 200, done.text
    # The reply says `deleted` only when the account is gone.
    assert done.json()["status"] == ("deleted" if works else "pending_deletion")
    assert await count(db_session, PersonalAccount) == (0 if works else 1)
    assert len(apple.revoked) == (1 if works else 0)


async def test_apple_is_told_only_after_every_database_step(
    browser, runtime, apple, db_session, monkeypatch
):
    runtime.grace_days = 0
    await apple_sign_in(browser, apple)

    def broken():
        raise RuntimeError("the profile stays")

    runtime.keep_profile = True
    monkeypatch.setattr(customer_deletion, "_blank_profile", broken)
    done = await post(browser, "/deletion", {"confirm": True})
    assert done.json()["status"] == "pending_deletion"
    # The rows are back after the rollback, and the token still works.
    assert await count(db_session, CustomerAppleToken) == 1
    assert apple.revoked == []


async def test_a_restore_that_waited_for_the_lock_checks_its_token_again(
    browser, other, runtime, db_session, monkeypatch
):
    await email_sign_in(browser, runtime)
    await request_deletion(browser)
    waiting = await email_sign_in(other, runtime)
    assert waiting.json()["status"] == "pending_deletion"
    locked = customer_deletion._locked

    async def after_another_request(db, account_id):
        # Another restore and a new deletion request ended every token during the wait.
        await db.execute(update(CustomerSession).values(revoked=True))
        return await locked(db, account_id)

    monkeypatch.setattr(customer_deletion, "_locked", after_another_request)
    assert (await post(other, "/restore", {})).status_code == 401
    monkeypatch.undo()
    account = (await db_session.scalars(select(PersonalAccount))).one()
    assert account.status == "pending_deletion"


async def test_a_restore_token_that_expires_in_the_wait_for_the_lock_is_refused(
    browser, runtime, clock, db_session, monkeypatch
):
    await email_sign_in(browser, runtime)
    await request_deletion(browser)
    await email_sign_in(browser, runtime)
    locked = customer_deletion._locked

    async def slow(db, account_id):
        account = await locked(db, account_id)
        clock["offset"] = RESTORE_TTL + 1
        return account

    monkeypatch.setattr(customer_deletion, "_locked", slow)
    assert (await post(browser, "/restore", {})).status_code == 401
    account = (await db_session.scalars(select(PersonalAccount))).one()
    assert account.status == "pending_deletion"


async def test_a_text_code_sign_in_shows_the_phone_app_only_a_masked_address(
    browser, other, runtime, db_session
):
    await account_with_phone(browser, runtime)
    await sms_flow(other, runtime)
    for client, expected in ((other, EMAIL[0] + "…@" + EMAIL.split("@")[1]), (browser, None)):
        if expected is None:
            await email_sign_in(client, runtime)
        page = await client.get(
            "/auth/mobile/authorize",
            params={"code_challenge": mobile._challenge(VERIFIER), "state": "s" * 43,
                    "code_challenge_method": "S256"},
        )
        assert page.status_code == 200, page.text
        assert (EMAIL in page.text) is (expected is None)
        if expected:
            assert expected in page.text


async def test_deletion_needs_a_confirmation_and_csrf(browser, runtime):
    await email_sign_in(browser, runtime)
    assert (await post(browser, "/deletion", {})).status_code == 422
    assert (await post(browser, "/deletion", {"confirm": False})).status_code == 422
    assert (await browser.post(BASE + "/deletion", json={"confirm": True})).status_code == 403


# --- Deletion in the phone app ---------------------------------------------


async def test_the_phone_deletes_an_account_with_a_new_apple_result(
    other, runtime, apple, db_session
):
    _, finished = await native(other, apple)
    headers = await phone_headers(other, finished.json()["code"])
    account = await other.get("/api/customer/account", headers=headers)
    assert account.json()["proof_methods"] == ["apple"]
    assert account.json()["owner_proof"] is False
    started = await other.post(
        "/api/customer/deletion/start", json={"method": "apple"}, headers=headers
    )
    assert started.status_code == 200, started.text
    old = apple.token(BUNDLE_ID)
    apple.nonce = started.json()["nonce"]
    body = {"intent_id": started.json()["intent_id"]}
    for wrong in (old, apple.token(BUNDLE_ID, sub="someone-else")):
        refused = await other.post(
            "/api/customer/deletion/confirm", json={**body, "identity_token": wrong},
            headers=headers,
        )
        # Not 401: the phone client signs out on a 401.
        assert refused.status_code == 403
    # A deletion result never signs in.
    crossed = await other.post(
        BASE + "/apple/native/finish",
        json={
            **body, "identity_token": apple.token(BUNDLE_ID), "authorization_code": "c",
            "code_challenge": mobile._challenge(VERIFIER),
        },
    )
    assert crossed.status_code == 401
    done = await other.post(
        "/api/customer/deletion/confirm",
        json={**body, "identity_token": apple.token(BUNDLE_ID)},
        headers=headers,
    )
    assert done.status_code == 200, done.text
    assert (await other.get("/api/me", headers=headers)).status_code == 401

    # A native sign-in during the grace period can restore the account.
    _, waiting = await native(other, apple)
    assert waiting.json()["status"] == "pending_deletion"
    restored = await other.post(
        BASE + "/apple/native/restore",
        json={
            "restore_token": waiting.json()["restore_token"],
            "code_challenge": mobile._challenge(VERIFIER),
        },
    )
    assert restored.status_code == 200, restored.text
    # The phone holds only Bootstrap's credential, so no browser session stays open.
    live = select(func.count()).select_from(CustomerSession).where(~CustomerSession.revoked)
    assert await db_session.scalar(live) == 0
    headers = await phone_headers(other, restored.json()["code"])
    assert (await other.get("/api/me", headers=headers)).status_code == 200


async def test_the_phone_deletes_an_account_with_an_email_code(
    browser, other, runtime, db_session
):
    account = await email_sign_in(browser, runtime)
    code = await mobile.issue_code(
        db_session, challenge=mobile._challenge(VERIFIER), actor=account.json()["owner_id"],
        email=EMAIL, subject_kind=mobile.SUBJECT_CUSTOMER,
    )
    headers = await phone_headers(other, code)
    refused = await other.post(
        "/api/customer/deletion/start", json={"method": "apple"}, headers=headers
    )
    assert refused.status_code == 409
    started = await other.post(
        "/api/customer/deletion/start", json={"method": "email"}, headers=headers
    )
    message = runtime.sender.messages[-1]
    assert message["recipient"] == EMAIL
    assert message["intent_id"] == started.json()["intent_id"] + ":delete"
    body = {"intent_id": started.json()["intent_id"], "code": message["code"]}
    # The code does not sign in, and a browser session cannot use this route.
    assert (await post(browser, "/email/verify", body)).status_code == 401
    assert (
        await browser.post("/api/customer/deletion/confirm", json=body)
    ).status_code == 403
    wrong = await other.post(
        "/api/customer/deletion/confirm", json={**body, "code": "00000000"}, headers=headers
    )
    assert wrong.status_code == 403
    done = await other.post("/api/customer/deletion/confirm", json=body, headers=headers)
    assert done.status_code == 200, done.text
    assert (await browser.get("/api/me")).status_code == 401


# --- Operator --------------------------------------------------------------


async def agent_headers(client, db_session, *, write):
    scopes = ["read", "write"] if write else ["read"]
    started = await client.post("/auth/cli/start", json={"scopes": scopes})
    assert await cli_login_service.approve(
        db_session, started.json()["user_code"], approver_sub=google_fake.OWNER_ID,
        approver_email=google_fake.OWNER_EMAIL, grant_write=write,
    )
    issued = await client.post(
        "/auth/cli/token", json={"device_code": started.json()["device_code"]}
    )
    return {
        "Authorization": f"Bearer {issued.json()['key']}",
        ACTOR_SUB_HEADER: google_fake.OWNER_ID,
    }


async def test_a_legal_hold_pauses_permanent_deletion(
    browser, other, runtime, db_session, clock
):
    account = await account_with_phone(browser, runtime)
    await email_sign_in(browser, runtime)
    headers = await agent_headers(other, db_session, write=True)
    for contact in (EMAIL.upper(), PHONE):
        found = await other.post(
            "/api/customer-accounts/lookup", json={"contact": contact}, headers=headers
        )
        assert found.status_code == 200, found.text
        assert [a["account_id"] for a in found.json()["accounts"]] == [account["account_id"]]
        assert EMAIL not in found.text and PHONE not in found.text
    path = f"/api/customer-accounts/{account['account_id']}"
    held = await other.put(path + "/legal-hold", json={"legal_hold": True}, headers=headers)
    assert held.status_code == 200 and held.json()["legal_hold"] is True
    await request_deletion(browser)
    clock["offset"] = 30 * DAY + 5
    assert await customer_deletion.delete_due_accounts(app, runtime) == 0
    assert await count(db_session, PersonalAccount) == 1
    await other.put(path + "/legal-hold", json={"legal_hold": False}, headers=headers)
    assert await customer_deletion.delete_due_accounts(app, runtime) == 1
    assert (await other.get(path, headers=headers)).status_code == 404


async def test_only_an_agent_key_with_write_scope_sets_a_hold(
    browser, other, runtime, db_session, google
):
    account = (await email_sign_in(browser, runtime)).json()
    path = f"/api/customer-accounts/{account['account_id']}"
    body = {"legal_hold": True}
    session = await browser.get(BASE + "/session")
    csrf = {"X-CSRF-Token": session.json()["csrf_token"], "Origin": google_fake.BASE_URL}
    assert (await browser.get(path)).status_code == 403
    assert (await browser.put(path + "/legal-hold", json=body, headers=csrf)).status_code == 403
    assert (await other.put(path + "/legal-hold", json=body)).status_code == 401
    reader = await agent_headers(other, db_session, write=False)
    assert (await other.get(path, headers=reader)).status_code == 200
    assert (
        await other.put(path + "/legal-hold", json=body, headers=reader)
    ).status_code == 403


async def test_the_customer_cookie_holds_no_account_after_deletion(browser, runtime):
    await email_sign_in(browser, runtime)
    await request_deletion(browser)
    assert (await browser.get(BASE + "/session")).json()["account_id"] is None


def test_the_cli_commands_match_the_api_and_are_not_mcp_tools():
    from app.cli import operations
    from app.cli.main import app as cli  # noqa: F401 -- registers the operations

    paths = app.openapi()["paths"]
    for name in ("customer_account_lookup", "customer_account_get", "customer_account_legal_hold"):
        operation = operations.OPERATIONS[name]
        assert operation.mcp_tool is False
        assert paths[operation.path][operation.method.lower()]["operationId"] == name
    assert operations.OPERATIONS["customer_account_legal_hold"].access == "write"


async def test_a_small_clock_difference_with_apple_is_accepted(browser, runtime, apple):
    apple.claims = {**apple.claims, "iat": int(time.time()) + 5}
    assert (await apple_sign_in(browser, apple)).status_code in {200, 303}


async def test_apple_may_leave_out_the_refresh_token_for_a_known_person(
    browser, other, runtime, apple, db_session
):
    apple.gives_refresh_token = False
    assert (await apple_sign_in(browser, apple)).status_code == 401
    assert await count(db_session, PersonalAccount) == 0
    apple.gives_refresh_token = True
    first = await apple_sign_in(browser, apple)
    apple.gives_refresh_token = False
    assert (await apple_sign_in(other, apple)).json() == first.json()
    assert await count(db_session, CustomerAppleToken) == 1


async def test_no_text_goes_to_an_account_after_the_grace_period(
    browser, other, runtime, db_session
):
    await account_with_phone(browser, runtime)
    await email_sign_in(browser, runtime)
    await request_deletion(browser)
    sent = len(texts(runtime))
    assert (await post(other, "/sms/start", {"phone": PHONE})).status_code == 202
    assert len(texts(runtime)) == sent + 1  # The grace period: a text can restore.
    await db_session.execute(update(PersonalAccount).values(delete_after=1, legal_hold=True))
    await db_session.commit()
    assert (await post(other, "/sms/start", {"phone": PHONE})).status_code == 202
    assert len(texts(runtime)) == sent + 1


async def test_used_up_sign_in_texts_do_not_show_in_a_link(browser, other, runtime):
    """A link to a number of another account must answer as for any other number."""
    await account_with_phone(browser, runtime)
    runtime.sms.per_number = runtime.sms.per_ip = 2
    sent = len(texts(runtime))
    for _ in range(3):
        await post(other, "/sms/start", {"phone": PHONE})
    assert len(texts(runtime)) == sent + 2  # The sign-in caps are used up.
    await email_sign_in(other, runtime, "attacker@example.com")
    link = await post(other, "/sms/start", {"phone": PHONE, "purpose": "link"})
    assert link.status_code == 202, link.text


async def test_a_method_that_is_off_cannot_confirm_a_deletion(browser, other, runtime, db_session):
    account = await email_sign_in(browser, runtime)
    code = await mobile.issue_code(
        db_session, challenge=mobile._challenge(VERIFIER), actor=account.json()["owner_id"],
        email=EMAIL, subject_kind=mobile.SUBJECT_CUSTOMER,
    )
    headers = await phone_headers(other, code)
    runtime.methods = runtime.methods - {"email"}
    shown = (await other.get("/api/customer/account", headers=headers)).json()
    assert shown["proof_methods"] == []
    refused = await other.post(
        "/api/customer/deletion/start", json={"method": "email"}, headers=headers
    )
    assert (refused.status_code, refused.json()) == (404, {"detail": "method_disabled"})


@pytest.mark.parametrize("method", ["email", "apple"])
async def test_a_method_turned_off_after_the_start_cannot_confirm_a_deletion(
    other, runtime, apple, db_session, method
):
    _, finished = await native(other, apple)
    headers = await phone_headers(other, finished.json()["code"])
    account = (await db_session.scalars(select(PersonalAccount))).one()
    if method == "email":
        db_session.add(
            CustomerIdentity(
                issuer="email-code", subject=EMAIL, account_id=account.id, contact_email=EMAIL
            )
        )
        await db_session.commit()
    started = await other.post(
        "/api/customer/deletion/start", json={"method": method}, headers=headers
    )
    assert started.status_code == 200, started.text
    body = {"intent_id": started.json()["intent_id"]}
    if method == "email":
        body["code"] = runtime.sender.messages[-1]["code"]
        runtime.methods = runtime.methods - {"email"}
    else:
        apple.nonce = started.json()["nonce"]
        body["identity_token"] = apple.token(BUNDLE_ID)
        runtime.apple.bundle_id = ""  # Apple stays on for the website only.
    refused = await other.post("/api/customer/deletion/confirm", json=body, headers=headers)
    assert (refused.status_code, refused.json()) == (404, {"detail": "method_disabled"})
    await db_session.refresh(account)
    assert account.status == "active"


async def test_a_method_turned_off_after_the_sign_in_proves_no_owner(
    browser, runtime, db_session
):
    await email_sign_in(browser, runtime)
    assert (await browser.get("/api/customer/account")).json()["owner_proof"] is True
    runtime.methods = runtime.methods - {"email"}
    shown = (await browser.get("/api/customer/account")).json()
    assert (shown["owner_proof"], shown["proof_methods"]) == (False, [])
    for path, body in (
        ("/deletion", {"confirm": True}),
        ("/sms/start", {"phone": PHONE, "purpose": "link"}),
    ):
        refused = await post(browser, path, body)
        assert (refused.status_code, refused.json()) == (403, {"detail": "owner_proof_required"})
    account = (await db_session.scalars(select(PersonalAccount))).one()
    assert account.status == "active"


@pytest.mark.parametrize("missing", [{"email": ""}, {"email_verified": "false"}])
async def test_a_known_apple_person_needs_no_email_in_the_token(
    browser, other, runtime, apple, db_session, missing
):
    first = await apple_sign_in(browser, apple)
    apple.claims.update(missing)
    assert (await apple_sign_in(other, apple)).json() == first.json()
    identity = (await db_session.scalars(select(CustomerIdentity))).one()
    assert identity.contact_email == "person@example.com"  # The stored address stays.
    async with new_client() as phone:
        _, finished = await native(phone, apple)
        assert finished.status_code == 200, finished.text
        headers = await phone_headers(phone, finished.json()["code"])
        started = await phone.post(
            "/api/customer/deletion/start", json={"method": "apple"}, headers=headers
        )
        apple.nonce = started.json()["nonce"]
        done = await phone.post(
            "/api/customer/deletion/confirm",
            json={
                "intent_id": started.json()["intent_id"],
                "identity_token": apple.token(BUNDLE_ID),
            },
            headers=headers,
        )
        assert done.status_code == 200, done.text


async def test_logout_ends_a_restore_offer(browser, runtime, db_session):
    await email_sign_in(browser, runtime)
    await request_deletion(browser)
    assert (await email_sign_in(browser, runtime)).json()["status"] == "pending_deletion"
    copied = dict(browser.cookies)
    csrf = (await browser.get(BASE + "/session")).json()["csrf_token"]
    assert (await post(browser, "/logout", {})).status_code == 204
    async with new_client() as thief:
        thief.cookies.update(copied)
        refused = await thief.post(
            BASE + "/restore", json={}, headers={"Origin": runtime.origin, "X-CSRF-Token": csrf}
        )
    assert refused.status_code == 401


async def test_a_google_customer_adds_an_email_only_after_google(
    browser, runtime, google, clock
):
    """A text code never adds an email to an account that has Google."""
    account = (await google_sign_in(browser, google)).json()
    assert (await sms_flow(browser, runtime, "link")).status_code == 200
    # The link made the text code the last sign-in.
    link = {"email": EMAIL, "purpose": "link"}
    refused = await post(browser, "/email/start", link)
    assert (refused.status_code, refused.json()) == (403, {"detail": "owner_proof_required"})
    assert (await google_sign_in(browser, google)).json() == account
    assert (await post(browser, "/email/start", link)).json()["owner_verified"] is True


async def test_an_apple_only_customer_cannot_add_an_email(browser, runtime, apple):
    await apple_sign_in(browser, apple)
    refused = await post(browser, "/email/start", {"email": EMAIL, "purpose": "link"})
    assert refused.status_code == 401


async def test_an_email_link_after_apple_says_that_it_needs_google(
    browser, runtime, google, apple
):
    """A fresh Apple sign-in is an owner proof, so a plain `owner_proof_required` misleads."""
    account = (await google_sign_in(browser, google)).json()
    await apple_sign_in(browser, apple, "link")
    shown = (await browser.get("/api/customer/account")).json()
    assert (shown["owner_proof"], shown["proof_methods"]) == (True, ["apple", "google"])
    link = {"email": EMAIL, "purpose": "link"}
    refused = await post(browser, "/email/start", link)
    assert (refused.status_code, refused.json()) == (403, {"detail": "google_proof_required"})
    assert (await google_sign_in(browser, google)).json() == account
    assert (await post(browser, "/email/start", link)).json()["owner_verified"] is True


@pytest.mark.parametrize("only", ["google", "apple"])
async def test_a_customer_without_an_email_cannot_link_google(
    browser, runtime, google, apple, only
):
    first = await (
        google_sign_in(browser, google) if only == "google" else apple_sign_in(browser, apple)
    )
    assert first.status_code == 200, first.text
    refused = await post(browser, "/google/start", {"purpose": "link"})
    assert refused.status_code == 401, refused.text
    assert runtime.sender.messages == []


async def test_a_host_google_session_proves_no_customer(
    browser, other, runtime, google, monkeypatch
):
    runtime.mode = "public"
    monkeypatch.setattr(customer_settings, "mode", "public")
    # The customer account with only this Google account is open in another browser.
    assert (await google_sign_in(other, google)).status_code == 200
    await google_fake.sign_in(browser, google)
    refused = await post(browser, "/email/start", {"email": EMAIL, "purpose": "link"})
    assert refused.status_code == 401, refused.text
    assert runtime.sender.messages == []


async def test_google_proof_cannot_take_the_email_of_another_account(
    browser, other, runtime, google
):
    await email_sign_in(other, runtime)
    account = (await google_sign_in(browser, google)).json()
    started = await post(browser, "/email/start", {"email": EMAIL, "purpose": "link"})
    assert started.status_code == 202, started.text
    body = {
        "intent_id": started.json()["intent_id"], "code": runtime.sender.messages[-1]["code"],
    }
    assert (await post(browser, "/email/verify", body)).status_code == 401
    assert (await methods(browser)).keys() == {"google"}
    assert (await browser.get("/api/me")).json()["user_id"] == account["owner_id"]


# --- Races and limits ------------------------------------------------------


async def test_a_session_that_ends_in_the_email_link_start_is_a_plain_refusal(
    browser, runtime, google, monkeypatch
):
    await google_sign_in(browser, google)
    linked = flow.linked_identities

    async def ended(db, account_id):
        await db.execute(update(CustomerSession).values(revoked=True))
        return await linked(db, account_id)

    monkeypatch.setattr(flow, "linked_identities", ended)
    refused = await post(browser, "/email/start", {"email": EMAIL, "purpose": "link"})
    assert (refused.status_code, refused.json()) == (401, {"detail": "verification_failed"})


async def test_a_number_of_an_account_deleted_in_the_start_looks_unlinked(
    browser, runtime, monkeypatch
):
    unlinked = await post(browser, "/sms/start", {"phone": OTHER_PHONE})

    async def stale(db, number):
        return CustomerIdentity(issuer="phone", subject=number, account_id="deleted-just-now")

    monkeypatch.setattr(sms, "phone_identity", stale)
    started = await post(browser, "/sms/start", {"phone": PHONE})
    assert started.status_code == unlinked.status_code == 202
    assert started.json()["message"] == unlinked.json()["message"]
    assert started.json().keys() == unlinked.json().keys()
    assert texts(runtime) == []


async def test_a_link_to_a_number_after_its_grace_period_sends_no_text(
    browser, other, runtime, db_session
):
    await account_with_phone(browser, runtime)
    await email_sign_in(browser, runtime)
    await request_deletion(browser)
    await db_session.execute(update(PersonalAccount).values(delete_after=1, legal_hold=True))
    await db_session.commit()
    await email_sign_in(other, runtime, "second@example.com")
    sent = len(texts(runtime))
    silent = await post(other, "/sms/start", {"phone": PHONE, "purpose": "link"})
    assert len(texts(runtime)) == sent
    normal = await post(other, "/sms/start", {"phone": OTHER_PHONE, "purpose": "link"})
    assert len(texts(runtime)) == sent + 1
    assert silent.status_code == normal.status_code == 202
    assert silent.json()["message"] == normal.json()["message"]
    assert silent.json().keys() == normal.json().keys()


async def test_the_background_text_checks_the_account_again(
    browser, other, runtime, db_session, monkeypatch
):
    await account_with_phone(browser, runtime)
    await email_sign_in(browser, runtime)
    await request_deletion(browser)
    sent = len(texts(runtime))
    send = sms.send_text

    async def after_the_grace_period(*args):
        await db_session.execute(update(PersonalAccount).values(delete_after=1))
        await db_session.commit()
        return await send(*args)

    monkeypatch.setattr(sms, "send_text", after_the_grace_period)
    started = await post(other, "/sms/start", {"phone": PHONE})
    assert started.status_code == 202
    assert len(texts(runtime)) == sent
    db_session.expire_all()
    intent = await db_session.get(CustomerIntent, started.json()["intent_id"])
    assert intent.consumed is True and intent.provider_ref is None


@pytest.mark.parametrize("purpose", ["signin", "link"])
async def test_a_grace_period_that_ends_in_the_last_read_sends_no_text(
    browser, other, runtime, clock, db_session, monkeypatch, purpose
):
    await account_with_phone(browser, runtime)
    await email_sign_in(browser, runtime)
    await request_deletion(browser)
    if purpose == "link":
        await email_sign_in(other, runtime, "second@example.com")
    sent = len(texts(runtime))
    send, get = sms.send_text, AsyncSession.get
    reads = []

    async def slow_get(self, entity, *args, **kwargs):
        row = await get(self, entity, *args, **kwargs)
        if entity is PersonalAccount:
            reads.append(entity)
            clock["offset"] = (runtime.grace_days + 1) * DAY
        return row

    async def dispatch(*args):
        # The start let the text through. Only the reads of the dispatch are slow.
        with monkeypatch.context() as patch:
            patch.setattr(AsyncSession, "get", slow_get)
            return await send(*args)

    monkeypatch.setattr(sms, "send_text", dispatch)
    started = await post(other, "/sms/start", {"phone": PHONE, "purpose": purpose})
    assert started.status_code == 202, started.text
    assert reads and len(texts(runtime)) == sent
    intent = await db_session.get(CustomerIntent, started.json()["intent_id"])
    assert intent.consumed is True and intent.provider_ref is None


async def test_a_full_app_cap_does_not_show_in_a_link(browser, other, runtime):
    await account_with_phone(browser, runtime)
    await email_sign_in(other, runtime, "second@example.com")
    runtime.sms.per_day = 2
    replies = []
    for number in (OTHER_PHONE, OTHER_PHONE, PHONE):
        replies.append(await post(other, "/sms/start", {"phone": number, "purpose": "link"}))
    # The first link uses the last text of the day. The other two send nothing.
    assert len(texts(runtime)) == 2
    assert {reply.status_code for reply in replies} == {202}
    assert len({reply.json()["message"] for reply in replies}) == 1


# --- An app without phone sign-in ------------------------------------------


def test_the_recipe_imports_without_customer_mobile(tmp_path):
    """RECIPE.md, step 8: an app without phone sign-in does not copy the file."""
    root = Path(__file__).resolve().parents[2]
    shutil.copytree(
        root / "app", tmp_path / "app",
        ignore=shutil.ignore_patterns("customer_mobile.py", "__pycache__"),
    )
    shutil.copytree(root / "config", tmp_path / "config")
    names = "app.routes.customer_auth, app.routes.customer_account, app.cli.commands.customers"
    code = (
        f"import {names}\n"
        "from app.services import customer_deletion as deletion\n"
        "assert deletion.__file__.startswith(sys.argv[1]), deletion.__file__\n"
        "assert deletion.end_phone_sessions is deletion.delete_phone_rows is None\n"
    )
    done = subprocess.run(
        [sys.executable, "-c", "import sys\nsys.path.insert(0, sys.argv[1])\n" + code,
         str(tmp_path.resolve())],
        cwd=tmp_path, capture_output=True, text=True, timeout=60, check=False,
    )
    assert done.returncode == 0, done.stderr


async def test_deletion_works_without_customer_mobile(browser, runtime, db_session, monkeypatch):
    monkeypatch.setattr(customer_deletion, "end_phone_sessions", None)
    monkeypatch.setattr(customer_deletion, "delete_phone_rows", None)
    runtime.grace_days = 0
    await email_sign_in(browser, runtime)
    assert (await post(browser, "/deletion", {"confirm": True})).json()["status"] == "deleted"
    assert await count(db_session, PersonalAccount) == 0

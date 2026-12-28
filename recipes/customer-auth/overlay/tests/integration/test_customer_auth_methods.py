"""Phone and Apple sign-in, owner proof, and account deletion, with test providers only."""

import asyncio
import importlib.util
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
from sqlalchemy import delete, event, func, select, update
from sqlalchemy.exc import IntegrityError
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
from app.routes import customer_account
from app.routes import mobile_auth as mobile_routes
from app.services import cli_login_service, customer_deletion
from app.services.customer_identity import (
    DAY,
    FRESH_SECONDS,
    RESTORE_TTL,
    AccountPendingDeletion,
    CustomerRuntime,
    CustomerSettings,
    RecordingEmailSender,
    account_for_owner,
    customer_settings,
    digest,
    normalized_email,
    proof_methods,
    receipt_address,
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
    # The phone field says that a text code creates an account only when the server does.
    signup = bool(config.get("sms_signup", defaults["sms_signup"].default))
    assert f"SMS_SIGNUP = {str(signup).lower()};" in source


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
    # The email sign-in is still the owner proof: a finished link does not renew it.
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


async def test_a_google_and_phone_account_confirms_with_a_fresh_text_code(
    browser, other, runtime, google, apple, db_session
):
    """A text code proves the owner, as every linked method does."""
    account = (await google_sign_in(browser, google)).json()
    assert (await sms_flow(browser, runtime, "link")).status_code == 200
    # A new browser signs in with the text code only.
    assert (await sms_flow(other, runtime)).json() == account
    shown = (await other.get("/api/customer/account")).json()
    assert shown["proof_methods"] == ["google", "sms"] and shown["owner_proof"] is True
    # Linking: an email, and Apple.
    started = await post(other, "/email/start", {"email": EMAIL, "purpose": "link"})
    assert started.status_code == 202, started.text
    (message,) = runtime.sender.messages
    assert message["recipient"] == EMAIL
    body = {"intent_id": started.json()["intent_id"], "code": message["code"]}
    assert (await post(other, "/email/verify", body)).json() == account
    # A finished link keeps the time of the sign-in. A new text code sign-in comes first.
    assert (await sms_flow(other, runtime, "reauth")).json() == account
    assert (await apple_sign_in(other, apple, "link")).json() == account
    assert (await methods(other)).keys() == {"google", "sms", "email", "apple"}
    # Deletion, after one more text code sign-in.
    assert (await sms_flow(other, runtime, "reauth")).json() == account
    await request_deletion(other)
    row = (await db_session.scalars(select(PersonalAccount))).one()
    assert row.status == "pending_deletion"


async def test_a_text_code_account_without_an_email_adds_google_and_an_email(
    browser, other, runtime, google, apple
):
    """Changed in 0.9: an account with no email code used to have no way to add one.

    Every account starts with email, Google, or Apple. Here it has Apple and a phone, and the
    customer signs in with the text code only.
    """
    account = (await apple_sign_in(browser, apple)).json()
    assert (await sms_flow(browser, runtime, "link")).status_code == 200
    assert (await sms_flow(other, runtime)).json() == account
    assert (await google_sign_in(other, google, "link")).json() == account
    assert (await sms_flow(other, runtime, "reauth")).json() == account
    started = await post(other, "/email/start", {"email": EMAIL, "purpose": "link"})
    body = {"intent_id": started.json()["intent_id"], "code": runtime.sender.messages[-1]["code"]}
    assert (await post(other, "/email/verify", body)).json() == account
    assert (await methods(other)).keys() == {"apple", "sms", "google", "email"}
    # One code went out: to the new address. No code went to an existing address.
    assert [m["recipient"] for m in runtime.sender.messages] == [EMAIL]


async def test_every_linked_method_counts_as_owner_proof(browser, runtime, db_session):
    account = await account_with_phone(browser, runtime)
    assert await proof_methods(db_session, account["account_id"]) == {"email", "sms"}


@pytest.mark.parametrize(
    ("seconds", "valid"), [(59, False), (60, True), (3600, True), (3601, False)]
)
def test_the_owner_proof_window_is_one_to_sixty_minutes(
    google, apple, configured, seconds, valid
):
    if valid:
        assert full_runtime(google, apple, fresh_seconds=seconds).fresh_seconds == seconds
    else:
        with pytest.raises(ValueError):
            full_runtime(google, apple, fresh_seconds=seconds)


@pytest.mark.parametrize(("minutes", "valid"), [(15, True), (20, True), (0, False), (61, False)])
def test_the_owner_proof_window_comes_from_config(configured, monkeypatch, minutes, valid):
    assert CustomerSettings.model_fields["owner_proof_minutes"].default == 15
    assert FRESH_SECONDS == 15 * 60
    config = CustomerSettings(
        mode="public",
        origin="https://fixture.example",
        customer_auth_pepper="synthetic-factory-pepper-only-32-bytes",
        methods=["email"],
        owner_proof_minutes=minutes,
    )
    monkeypatch.setattr("app.services.customer_identity.customer_settings", config)
    if valid:
        made = CustomerRuntime.from_config(sender=RecordingEmailSender())
        assert made.fresh_seconds == minutes * 60
    else:
        with pytest.raises(ValueError):
            CustomerRuntime.from_config(sender=RecordingEmailSender())


@pytest.mark.parametrize("methods", [["google"], ["google", "sms"]])
def test_a_setup_without_email_needs_no_mail_sender(configured, monkeypatch, methods):
    config = CustomerSettings(
        mode="public",
        origin="https://fixture.example",
        customer_auth_pepper="synthetic-factory-pepper-only-32-bytes",
        methods=methods,
        sms_verify_service_sid="VA" + "0" * 32,
        twilio_api_key_sid="SK-fixture",
        twilio_api_key_secret="fixture-secret",
    )
    monkeypatch.setattr("app.services.customer_identity.customer_settings", config)
    made = CustomerRuntime.from_config()
    assert made.sender is None and made.methods == frozenset(methods)
    # With email on, the runtime still needs a sender.
    monkeypatch.setattr(config, "methods", [*methods, "email"])
    with pytest.raises(ValueError):
        CustomerRuntime.from_config()


def test_synthetic_mode_without_email_needs_no_recording_sender(google, apple, configured):
    runtime = full_runtime(google, apple, sender=None, methods=frozenset({"google", "sms"}))
    assert runtime.sender is None
    with pytest.raises(ValueError):
        full_runtime(google, apple, sender=None)


async def test_owner_proof_ends_one_second_after_the_window(browser, runtime):
    now = int(time.time())
    runtime.clock = lambda: now
    await email_sign_in(browser, runtime)
    signed_in_at = now
    now = signed_in_at + runtime.fresh_seconds
    shown = (await browser.get("/api/customer/account")).json()
    assert (shown["owner_proof"], shown["owner_proof_expires_at"]) == (
        True, signed_in_at + runtime.fresh_seconds,
    )
    assert shown["owner_proof_seconds_left"] == 0
    now += 1
    shown = (await browser.get("/api/customer/account")).json()
    assert (
        shown["owner_proof"], shown["owner_proof_expires_at"], shown["owner_proof_seconds_left"]
    ) == (False, None, None)
    for path, body in (
        ("/sms/start", {"phone": PHONE, "purpose": "link"}),
        ("/email/start", {"email": "added@example.com", "purpose": "link"}),
        ("/google/start", {"purpose": "link"}),
        ("/apple/start", {"purpose": "link"}),
        ("/deletion", {"confirm": True}),
    ):
        refused = await post(browser, path, body)
        assert (refused.status_code, refused.json()) == (403, {"detail": "owner_proof_required"})
    assert texts(runtime) == [] and len(runtime.sender.messages) == 1


async def test_a_link_must_finish_within_the_window_after_its_start(browser, runtime):
    # Five minutes, shorter than the ten minutes of an intent, so the window decides.
    runtime.fresh_seconds = 300
    now = int(time.time())
    runtime.clock = lambda: now
    account = (await email_sign_in(browser, runtime)).json()
    now += 300  # The last second of the owner proof.
    code = await text_code(browser, runtime, "link")
    now += 301
    late = await post(browser, "/sms/verify", code)
    assert late.status_code == 401
    assert (await methods(browser)).keys() == {"email"}
    assert (await email_sign_in(browser, runtime)).json() == account
    code = await text_code(browser, runtime, "link")
    now += 300
    assert (await post(browser, "/sms/verify", code)).json() == account


async def test_a_finished_link_does_not_renew_the_owner_proof(browser, runtime, db_session):
    """The owner proof counts from the last sign-in. A link is no sign-in."""
    now = int(time.time())
    runtime.clock = lambda: now
    signed_in_at = now
    account = (await email_sign_in(browser, runtime)).json()
    now += 14 * 60
    assert (await sms_flow(browser, runtime, "link")).json() == account
    shown = (await browser.get("/api/customer/account")).json()
    assert (shown["owner_proof"], shown["owner_proof_expires_at"]) == (
        True, signed_in_at + runtime.fresh_seconds,
    )
    # The rotated session keeps the method and the time of the sign-in.
    session = (
        await db_session.scalars(select(CustomerSession).where(CustomerSession.revoked.is_(False)))
    ).one()
    assert (session.method, session.authenticated_at) == ("email", signed_in_at)
    now = signed_in_at + runtime.fresh_seconds + 1
    refused = {"detail": "owner_proof_required"}
    for path, body in (("/deletion", {"confirm": True}), ("/google/start", {"purpose": "link"})):
        reply = await post(browser, path, body)
        assert (reply.status_code, reply.json()) == (403, refused), path


async def test_the_account_response_says_when_owner_proof_ends(
    browser, other, runtime, google
):
    now = int(time.time())
    runtime.clock = lambda: now
    await email_sign_in(browser, runtime)
    shown = (await browser.get("/api/customer/account")).json()
    assert shown["owner_proof_expires_at"] == now + runtime.fresh_seconds
    assert shown["owner_proof_seconds_left"] == runtime.fresh_seconds
    runtime.fresh_seconds = 60
    now += 20
    shown = (await browser.get("/api/customer/account")).json()
    # The server counts the seconds that are left, so a wrong device clock does not matter.
    assert (shown["owner_proof_expires_at"], shown["owner_proof_seconds_left"]) == (
        now - 20 + 60, 40,
    )
    # A host Google session is no customer sign-in, so it has no owner proof.
    await google_fake.sign_in(other, google)
    shown = (await other.get("/api/customer/account")).json()
    assert (
        shown["owner_proof"], shown["owner_proof_expires_at"], shown["owner_proof_seconds_left"]
    ) == (False, None, None)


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


# --- One method of each kind -------------------------------------------------

ALREADY_LINKED = (409, {"detail": "method_already_linked"})


async def test_a_second_email_cannot_be_linked(browser, runtime, db_session):
    await email_sign_in(browser, runtime)
    # The server decides, not only the account screen. The reply does not read the address.
    for email in ("second@example.com", EMAIL, "not-an-email"):
        refused = await post(browser, "/email/start", {"email": email, "purpose": "link"})
        assert (refused.status_code, refused.json()) == ALREADY_LINKED
    assert len(runtime.sender.messages) == 1
    assert await count(db_session, CustomerIntent) == 1


async def test_a_second_or_the_same_google_identity_cannot_be_linked(
    browser, runtime, google, db_session
):
    account = (await google_sign_in(browser, google)).json()
    # The start refuses by kind, before Google names the identity.
    refused = await post(browser, "/google/start", {"purpose": "link"})
    assert (refused.status_code, refused.json()) == ALREADY_LINKED
    assert await count(db_session, CustomerIntent) == 1
    assert (await methods(browser)).keys() == {"google"}
    assert (await browser.get("/api/me")).json()["user_id"] == account["owner_id"]


async def test_a_second_or_the_same_apple_identity_cannot_be_linked(browser, runtime, apple):
    await apple_sign_in(browser, apple)
    refused = await post(browser, "/apple/start", {"purpose": "link"})
    assert (refused.status_code, refused.json()) == ALREADY_LINKED
    assert (await methods(browser)).keys() == {"apple"}


async def test_a_phone_keeps_its_own_already_linked_code(browser, runtime):
    await account_with_phone(browser, runtime)
    for phone in (PHONE, OTHER_PHONE):
        refused = await post(browser, "/sms/start", {"phone": phone, "purpose": "link"})
        assert (refused.status_code, refused.json()) == (409, {"detail": "phone_already_linked"})


async def test_two_open_links_of_one_kind_add_one_method(
    browser, other, runtime, google, apple
):
    """A link that started before another link of its kind finished is refused at its finish."""
    account = (await apple_sign_in(browser, apple)).json()
    assert (await apple_sign_in(other, apple)).json() == account
    first = await post(browser, "/email/start", {"email": "first@example.com", "purpose": "link"})
    first_code = runtime.sender.messages[-1]["code"]
    second = await post(other, "/email/start", {"email": "second@example.com", "purpose": "link"})
    second_code = runtime.sender.messages[-1]["code"]
    body = {"intent_id": second.json()["intent_id"], "code": second_code}
    assert (await post(other, "/email/verify", body)).json() == account
    body = {"intent_id": first.json()["intent_id"], "code": first_code}
    late = await post(browser, "/email/verify", body)
    assert (late.status_code, late.json()) == ALREADY_LINKED
    # The same for Google: the same identity again, and a second identity, are refused.
    async with new_client() as third:
        assert (await apple_sign_in(third, apple)).json() == account
        clients = (browser, third)
        starts = [await post(client, "/google/start", {"purpose": "link"}) for client in clients]
        assert (await google_sign_in(other, google, "link")).json() == account
        for client, started, subject in zip(
            clients, starts, (google_fake.OWNER_SUB, "another-google-subject"), strict=True
        ):
            google.claim_overrides["sub"] = subject
            query = parse_qs(urlsplit(started.json()["authorization_url"]).query)
            google.authorize_params = {k: v[0] for k, v in query.items()}
            late = await client.get(
                BASE + "/google/callback", params={"state": query["state"][0], "code": "fake"}
            )
            assert (late.status_code, late.json()) == ALREADY_LINKED
    shown = (await other.get("/api/customer/account")).json()["methods"]
    assert sorted(item["kind"] for item in shown) == ["apple", "email", "google"]


async def test_a_late_email_link_spends_its_intent(browser, other, runtime, apple, db_session):
    """The refused code counts as an attempt and cannot be used again."""
    account = (await apple_sign_in(browser, apple)).json()
    assert (await apple_sign_in(other, apple)).json() == account
    first = await post(browser, "/email/start", {"email": "first@example.com", "purpose": "link"})
    body = {"intent_id": first.json()["intent_id"], "code": runtime.sender.messages[-1]["code"]}
    second = await post(other, "/email/start", {"email": "second@example.com", "purpose": "link"})
    other_body = {
        "intent_id": second.json()["intent_id"], "code": runtime.sender.messages[-1]["code"],
    }
    assert (await post(other, "/email/verify", other_body)).json() == account
    late = await post(browser, "/email/verify", body)
    assert (late.status_code, late.json()) == ALREADY_LINKED
    db_session.expire_all()
    intent = await db_session.get(CustomerIntent, body["intent_id"])
    assert (intent.consumed, intent.attempts) == (True, 1)
    again = await post(browser, "/email/verify", body)
    assert (again.status_code, again.json()) == (401, {"detail": "verification_failed"})


@pytest.mark.parametrize("deadline", ["intent", "owner_proof"])
async def test_a_link_that_waits_past_its_deadline_for_the_account_lock_fails(
    browser, runtime, apple, clock, monkeypatch, deadline
):
    """The route checks the deadlines before the account lock. The lock can wait long."""
    await apple_sign_in(browser, apple)
    if deadline == "owner_proof":
        # Shorter than the intent's ten minutes, so the owner proof ends first.
        monkeypatch.setattr(runtime, "fresh_seconds", 60)
    started = await post(browser, "/email/start", {"email": "late@example.com", "purpose": "link"})
    body = {"intent_id": started.json()["intent_id"], "code": runtime.sender.messages[-1]["code"]}
    real_lock = flow.lock_account

    async def slow_lock(db, account_id):
        # The account row was busy until after the deadline.
        clock["offset"] += 601 if deadline == "intent" else 61
        return await real_lock(db, account_id)

    monkeypatch.setattr(flow, "lock_account", slow_lock)
    late = await post(browser, "/email/verify", body)
    assert (late.status_code, late.json()) == (401, {"detail": "verification_failed"})
    # The link changed nothing: the browser keeps its session, and the account its methods.
    shown = await browser.get("/api/customer/account")
    assert shown.status_code == 200, shown.text
    assert [item["kind"] for item in shown.json()["methods"]] == ["apple"]


@pytest.mark.parametrize("deadline", ["intent", "owner_proof", "session"])
async def test_a_link_that_waits_past_a_deadline_for_its_session_row_fails(
    browser, runtime, apple, clock, monkeypatch, db_session, deadline
):
    """The revoke of the old session can wait for another transaction, also past a deadline."""
    await apple_sign_in(browser, apple)
    if deadline == "owner_proof":
        monkeypatch.setattr(runtime, "fresh_seconds", 60)
    started = await post(browser, "/email/start", {"email": "late@example.com", "purpose": "link"})
    body = {"intent_id": started.json()["intent_id"], "code": runtime.sender.messages[-1]["code"]}
    real_revoke = flow.revoke_live_session

    async def slow_revoke(db, account_id, token, *rest):
        if deadline == "session":
            # The session ends one second from now, before the intent and the owner proof.
            await db.execute(
                update(CustomerSession)
                .where(CustomerSession.token_hash == digest(token))
                .values(expires_at=int(runtime.now()) + 1)
            )
        found = await real_revoke(db, account_id, token, *rest)
        # The session row was busy until after the deadline.
        clock["offset"] += {"intent": 601, "owner_proof": 61, "session": 2}[deadline]
        return found

    monkeypatch.setattr(flow, "revoke_live_session", slow_revoke)
    late = await post(browser, "/email/verify", body)
    assert (late.status_code, late.json()) == (401, {"detail": "verification_failed"})
    db_session.expire_all()
    intent = await db_session.get(CustomerIntent, body["intent_id"])
    assert intent.consumed is True
    assert await count(db_session, CustomerIdentity) == 1
    if deadline != "session":
        # The savepoint undid the revoke, so the browser keeps its session.
        shown = await browser.get("/api/customer/account")
        assert shown.status_code == 200, shown.text
        assert [item["kind"] for item in shown.json()["methods"]] == ["apple"]


@pytest.mark.parametrize("success_path", [None, "/home"])
@pytest.mark.parametrize("provider", ["google", "apple"])
async def test_a_late_provider_link_of_a_linked_kind_says_so(
    browser, other, runtime, google, apple, monkeypatch, provider, success_path
):
    """JSON mode returns 409. A browser flow returns to the account screen with a message."""
    account = (await email_sign_in(browser, runtime)).json()
    assert (await email_sign_in(other, runtime)).json() == account
    monkeypatch.setattr(runtime, "success_path", success_path)
    if provider == "google":
        started = await post(browser, "/google/start", {"purpose": "link"})
        query = parse_qs(urlsplit(started.json()["authorization_url"]).query)
        await google_sign_in(other, google, "link")
        google.authorize_params = {k: v[0] for k, v in query.items()}
        late = await browser.get(
            BASE + "/google/callback", params={"state": query["state"][0], "code": "fake"}
        )
    else:
        state = await apple_start(browser, apple, "link")
        nonce = apple.nonce
        await apple_sign_in(other, apple, "link")
        apple.nonce = nonce
        late = await apple_return(browser, state)
    if success_path is None:
        assert (late.status_code, late.json()) == ALREADY_LINKED
    else:
        assert (late.status_code, late.headers["location"]) == (
            303, "/account?error=signin_failed",
        )
    assert sorted(await methods(other)) == sorted(["email", provider])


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
    assert (page.status_code, page.headers["location"]) == (303, "/login?error=signin_failed")
    # A cancelled link returns to the account screen.
    await email_sign_in(browser, runtime)
    state = await apple_start(browser, apple, "link")
    page = await browser.get(f"{BASE}/apple/callback?state={state}")
    assert (page.status_code, page.headers["location"]) == (303, "/account?error=signin_failed")


async def test_a_refused_apple_callback_returns_to_a_page_with_a_message(
    browser, runtime, apple, monkeypatch
):
    monkeypatch.setattr(runtime, "success_path", "/home")
    state = await apple_start(browser, apple)
    apple.claims["aud"] = "another.app"
    page = await apple_return(browser, state)
    assert (page.status_code, page.headers["location"]) == (303, "/login?error=signin_failed")


async def test_a_refused_apple_callback_without_success_path_stays_json(browser, runtime, apple):
    state = await apple_start(browser, apple)
    apple.claims["aud"] = "another.app"
    page = await apple_return(browser, state)
    assert (page.status_code, page.json()) == (401, {"detail": "verification_failed"})


@pytest.mark.parametrize("body", [b"state=x", b"\xff", b"", b"state=" + b"a" * 20000])
async def test_apple_form_post_refuses_other_input(browser, body):
    refused = await browser.post(BASE + "/apple/callback", content=body)
    assert refused.status_code in {400, 413}


@pytest.mark.parametrize(
    ("body", "status"),
    [
        (b"state=x", 303),
        (b"", 303),
        (b"code=abc", 303),
        (b"\xff", 400),
        (b"state=" + b"a" * 20000, 413),
    ],
)
async def test_apple_form_post_with_a_bad_state_returns_to_a_page_in_a_browser_flow(
    browser, runtime, monkeypatch, body, status
):
    monkeypatch.setattr(runtime, "success_path", "/home")
    posted = await browser.post(BASE + "/apple/callback", content=body)
    assert posted.status_code == status
    if status == 303:
        # The state is not echoed. The GET route has the cookie and picks the page.
        assert posted.headers["location"] == BASE + "/apple/callback"
        page = await browser.get(posted.headers["location"])
        assert (page.status_code, page.headers["location"]) == (303, "/login?error=signin_failed")


@pytest.mark.parametrize("success_path", [None, "/home"])
async def test_an_old_apple_account_is_refused_in_both_modes(
    browser, other, runtime, apple, db_session, monkeypatch, success_path
):
    account = (await apple_sign_in(browser, apple)).json()
    await db_session.execute(
        update(PersonalAccount)
        .where(PersonalAccount.id == account["account_id"])
        .values(owner_id=google_fake.OWNER_ID)
    )
    await db_session.commit()
    monkeypatch.setattr(runtime, "success_path", success_path)
    again = await apple_sign_in(other, apple)
    if success_path is None:
        assert (again.status_code, again.json()) == (
            401, {"detail": "customer_account_upgrade_required"},
        )
    else:
        assert (again.status_code, again.headers["location"]) == (
            303, "/login?error=signin_failed",
        )
    assert (await other.get(BASE + "/session")).json()["account_id"] is None


async def test_a_redirect_link_returns_to_the_account_screen(
    browser, runtime, apple, google, monkeypatch
):
    monkeypatch.setattr(runtime, "success_path", "/home")
    await email_sign_in(browser, runtime)
    linked = await apple_sign_in(browser, apple, "link")
    assert linked.headers["location"] == "/account"
    again = await apple_sign_in(browser, apple, "reauth")
    assert again.headers["location"] == "/account"
    # Every link kind returns there, Google too.
    assert (await google_sign_in(browser, google, "link")).headers["location"] == "/account"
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


async def phone_deletion(browser, other, runtime, db_session):
    """A phone credential and the body of a checked email-code deletion."""
    account = await email_sign_in(browser, runtime)
    code = await mobile.issue_code(
        db_session, challenge=mobile._challenge(VERIFIER), actor=account.json()["owner_id"],
        email=EMAIL, subject_kind=mobile.SUBJECT_CUSTOMER,
    )
    headers = await phone_headers(other, code)
    started = await other.post(
        "/api/customer/deletion/start", json={"method": "email"}, headers=headers
    )
    body = {"intent_id": started.json()["intent_id"], "code": runtime.sender.messages[-1]["code"]}
    return account.json()["owner_id"].removeprefix("customer:"), headers, body


async def test_the_phone_deletion_locks_the_account_before_it_uses_the_intent(
    browser, other, runtime, db_session, monkeypatch
):
    """The deletion purge locks the account before the intent rows, so the deletion does too."""
    account_id, headers, body = await phone_deletion(browser, other, runtime, db_session)
    order = []
    real_lock, real_consume = customer_account.lock_account, flow.consume_intent

    async def lock(db, locked_id):
        order.append("account")
        return await real_lock(db, locked_id)

    async def consume(db, config, intent_id, binding):
        order.append("intent")
        return await real_consume(db, config, intent_id, binding)

    monkeypatch.setattr(customer_account, "lock_account", lock)
    monkeypatch.setattr(flow, "consume_intent", consume)
    done = await other.post("/api/customer/deletion/confirm", json=body, headers=headers)
    assert done.status_code == 200, done.text
    assert order == ["account", "intent"]
    account = await db_session.get(PersonalAccount, account_id, populate_existing=True)
    assert account.status == "pending_deletion"


@pytest.mark.parametrize("change", ["expired", "requested"])
async def test_a_phone_deletion_checks_again_after_the_account_lock(
    browser, other, runtime, db_session, clock, monkeypatch, change
):
    """The account lock can wait long. The intent and the account are checked after it."""
    account_id, headers, body = await phone_deletion(browser, other, runtime, db_session)
    real_lock = customer_account.lock_account

    async def slow_lock(db, locked_id):
        if change == "expired":
            # The account row was busy until after the intent's ten minutes.
            clock["offset"] += 601
        else:
            # The website asked for the deletion while the phone waited.
            await customer_deletion.request_deletion(db, app, runtime, locked_id)
        return await real_lock(db, locked_id)

    monkeypatch.setattr(customer_account, "lock_account", slow_lock)
    late = await other.post("/api/customer/deletion/confirm", json=body, headers=headers)
    if change == "expired":
        assert (late.status_code, late.json()) == (403, {"detail": "verification_failed"})
        account = await db_session.get(PersonalAccount, account_id, populate_existing=True)
        assert account.status == "active"
    else:
        assert (late.status_code, late.json()) == (409, {"detail": "deletion_already_requested"})


async def test_a_phone_deletion_stops_after_a_request_and_a_restore(
    browser, other, runtime, db_session, monkeypatch
):
    """A deletion request and a restore while the code is checked leave the account active.

    The request used up the deletion intent, so the waiting confirm stops with 409.
    """
    account_id, headers, body = await phone_deletion(browser, other, runtime, db_session)
    real_lock = customer_account.lock_account

    async def slow_lock(db, locked_id):
        # The website asked for the deletion. Then a sign-in restored the account, as
        # `customer_deletion.restore` does: the account looks as before the request.
        await customer_deletion.request_deletion(db, app, runtime, locked_id)
        restored = await db.get(PersonalAccount, locked_id)
        restored.status = "active"
        restored.deletion_requested_at = restored.delete_after = None
        await db.flush()
        return await real_lock(db, locked_id)

    monkeypatch.setattr(customer_account, "lock_account", slow_lock)
    late = await other.post("/api/customer/deletion/confirm", json=body, headers=headers)
    assert (late.status_code, late.json()) == (409, {"detail": "deletion_already_requested"})
    account = await db_session.get(PersonalAccount, account_id, populate_existing=True)
    assert account.status == "active"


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


async def test_a_google_customer_adds_an_email_after_a_text_code(browser, runtime, google):
    """Changed in 0.9: a text code is an owner proof, as every linked method is."""
    account = (await google_sign_in(browser, google)).json()
    assert (await sms_flow(browser, runtime, "link")).status_code == 200
    # A sign-in with the text code is the owner proof. The link itself is none.
    assert (await sms_flow(browser, runtime)).json() == account
    started = await post(browser, "/email/start", {"email": EMAIL, "purpose": "link"})
    assert started.status_code == 202, started.text
    body = {"intent_id": started.json()["intent_id"], "code": runtime.sender.messages[-1]["code"]}
    assert (await post(browser, "/email/verify", body)).json() == account


async def test_an_apple_customer_adds_an_email_and_google(browser, runtime, google, apple):
    """Changed in 0.9: an account with only Apple used to have no way to add these."""
    account = (await apple_sign_in(browser, apple)).json()
    started = await post(browser, "/email/start", {"email": EMAIL, "purpose": "link"})
    assert started.status_code == 202, started.text
    body = {"intent_id": started.json()["intent_id"], "code": runtime.sender.messages[-1]["code"]}
    assert (await post(browser, "/email/verify", body)).json() == account
    assert (await google_sign_in(browser, google, "link")).json() == account
    assert (await methods(browser)).keys() == {"apple", "email", "google"}
    # One code, to the new address only.
    assert [m["recipient"] for m in runtime.sender.messages] == [EMAIL]


async def test_a_host_google_session_proves_no_customer(
    browser, other, runtime, google, monkeypatch
):
    runtime.mode = "public"
    monkeypatch.setattr(customer_settings, "mode", "public")
    # The customer account with only this Google account is open in another browser.
    assert (await google_sign_in(other, google)).status_code == 200
    await google_fake.sign_in(browser, google)
    refused = {"detail": "owner_proof_required"}
    for path, body in (
        ("/email/start", {"email": EMAIL, "purpose": "link"}),
        ("/google/start", {"purpose": "link"}),
        ("/sms/start", {"phone": PHONE, "purpose": "link"}),
        ("/deletion", {"confirm": True}),
    ):
        reply = await post(browser, path, body)
        assert (reply.status_code, reply.json()) == (403, refused), path
    assert runtime.sender.messages == [] and texts(runtime) == []


async def test_a_phone_link_from_a_host_session_without_an_account_needs_owner_proof(
    browser, runtime, google, db_session, monkeypatch
):
    """Every link start gives the same answer to a host Google session, the text code too."""
    runtime.mode = "public"
    monkeypatch.setattr(customer_settings, "mode", "public")
    await google_fake.sign_in(browser, google)
    reply = await post(browser, "/sms/start", {"phone": PHONE, "purpose": "link"})
    assert (reply.status_code, reply.json()) == (403, {"detail": "owner_proof_required"})
    assert await count(db_session, PersonalAccount) == 0
    assert texts(runtime) == []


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


# --- Sign-up with a text code ----------------------------------------------

THIRD_PHONE = "+14155552673"
FOURTH_PHONE = "+14155552674"


@pytest.fixture
def signup(runtime):
    """The runtime with `sms_signup` on."""
    runtime.sms.signup = True
    return runtime


async def phone_app_sign_in(browser, phone, label):
    """Confirm phone sign-in from a signed-in browser. Return the phone app's headers."""
    for limiter in (mobile_routes.token_limiter, mobile_routes.approve_limiter):
        limiter.reset()
    query = {"code_challenge": mobile._challenge(VERIFIER), "state": "s" * 43}
    consent = await browser.get("/auth/mobile/authorize", params=query)
    assert consent.status_code == 200, consent.text
    assert label in consent.text
    csrf = (await browser.get("/auth/session")).json()["csrf_token"]
    subject = consent.text.split('name="subject" value="')[1][:32]
    approved = await browser.post(
        "/auth/mobile/authorize",
        data={**query, "csrf": csrf, "subject": subject},
        headers={"Origin": "null", "Sec-Fetch-Site": "same-origin"},
    )
    assert approved.status_code == 303, approved.text
    code = parse_qs(urlsplit(approved.headers["location"]).query)["code"][0]
    return await phone_headers(phone, code)


async def test_a_text_code_signs_up_a_phone_only_account(browser, other, signup, db_session):
    events = []

    async def registered(event):
        events.append(event)

    signup.on_registered = registered
    created = await sms_flow(browser, signup)
    assert created.status_code == 200, created.text
    account = created.json()
    assert account["owner_id"] == "customer:" + account["account_id"]
    identities = (await db_session.scalars(select(CustomerIdentity))).all()
    assert [(i.issuer, i.subject, i.contact_email) for i in identities] == [("phone", PHONE, None)]
    profile = await browser.get("/api/me")
    assert profile.status_code == 200 and profile.json()["user_id"] == account["owner_id"]
    session = (await browser.get("/auth/session")).json()
    assert (session["user_id"], session["email"]) == (account["owner_id"], None)
    shown = (await browser.get("/api/customer/account")).json()
    assert shown["methods"] == [{"kind": "sms", "label": "Phone ending in 71"}]
    assert (shown["proof_methods"], shown["owner_proof"]) == (["sms"], True)
    # The registration event names the method. Its receipt has no email address.
    (event,) = events
    assert (event.account_id, event.owner_id, event.method) == (
        account["account_id"], account["owner_id"], "sms",
    )
    receipt = (await db_session.scalars(select(CustomerRegistration))).one()
    assert (receipt.recipient_ref, receipt.recipient_email) == (event.recipient_ref, "")
    # A second text code signs in to the same account. That is no new registration.
    assert (await sms_flow(other, signup)).json() == account
    assert len(events) == 1 and await count(db_session, PersonalAccount) == 1


async def test_an_email_sign_up_event_names_its_method(browser, runtime, db_session):
    events = []

    async def registered(event):
        events.append(event)

    runtime.on_registered = registered
    await email_sign_in(browser, runtime)
    assert [event.method for event in events] == ["email"]
    receipt = (await db_session.scalars(select(CustomerRegistration))).one()
    assert receipt.recipient_email == EMAIL


async def test_sign_up_keeps_one_start_reply_for_every_number(browser, other, signup):
    """Known, new, and refused numbers get the same reply. Only the texts differ."""
    await account_with_phone(browser, signup)
    signup.sms.per_signup = 1
    replies = [
        await post(other, "/sms/start", {"phone": number})
        # A number with an account, a new number, and a new number over the sign-up cap.
        for number in (PHONE, OTHER_PHONE, THIRD_PHONE)
    ]
    # A number of another country is refused the same way for everyone, with or without an
    # account, so its 422 shows nothing about accounts.
    replies.append(await post(other, "/sms/start", {"phone": "+44 7400 123456"}))
    signup.sms.signup = False
    replies.append(await post(other, "/sms/start", {"phone": FOURTH_PHONE}))
    assert [reply.status_code for reply in replies] == [202, 202, 202, 422, 202]
    generic = [reply for reply in replies if reply.status_code == 202]
    assert len({reply.json()["message"] for reply in generic}) == 1
    assert len({tuple(sorted(reply.json())) for reply in generic}) == 1
    # The link text, the sign-in text, and one sign-up text.
    assert [text["number"] for text in texts(signup)] == [PHONE, PHONE, OTHER_PHONE]


async def test_without_sign_up_a_text_code_creates_no_account(browser, runtime, db_session):
    started = await post(browser, "/sms/start", {"phone": PHONE})
    assert started.status_code == 202 and texts(runtime) == []
    # Sign-up turned off between the start and the code also creates nothing.
    runtime.sms.signup = True
    body = await text_code(browser, runtime)
    runtime.sms.signup = False
    refused = await post(browser, "/sms/verify", body)
    assert (refused.status_code, refused.json()) == (401, {"detail": "verification_failed"})
    assert await count(db_session, PersonalAccount) == 0


def test_text_code_only_needs_sign_up(google, apple, configured):
    only_sms = frozenset({"sms"})
    with pytest.raises(ValueError, match="sms_signup"):
        full_runtime(google, apple, methods=only_sms)
    signup = sms.SmsProvider(sms.FakeSmsVerifier(), failure_seconds=0, signup=True)
    assert full_runtime(google, apple, methods=only_sms, sms=signup).sms.signup is True
    with pytest.raises(ValueError):
        sms.SmsProvider(sms.FakeSmsVerifier(), signup=True, per_signup=0)


@pytest.mark.parametrize("signup", [False, True])
def test_text_code_only_without_sign_up_fails_at_startup(configured, monkeypatch, signup):
    defaults = CustomerSettings.model_fields
    assert (defaults["sms_signup"].default, defaults["sms_daily_signups"].default) == (False, 50)
    config = CustomerSettings(
        mode="public",
        origin="https://fixture.example",
        customer_auth_pepper="synthetic-factory-pepper-only-32-bytes",
        methods=["sms"],
        sms_verify_service_sid="VA" + "0" * 32,
        twilio_api_key_sid="SK-synthetic",
        twilio_api_key_secret="synthetic-secret",
        sms_signup=signup,
    )
    monkeypatch.setattr("app.services.customer_identity.customer_settings", config)
    if signup:
        made = CustomerRuntime.from_config(sender=RecordingEmailSender())
        assert (made.methods, made.sms.signup, made.sms.per_signup) == (
            frozenset({"sms"}), True, 50,
        )
    else:
        with pytest.raises(ValueError, match="sms_signup"):
            CustomerRuntime.from_config(sender=RecordingEmailSender())


@pytest.mark.parametrize(
    ("methods", "approved", "valid"),
    [
        # "Text code only" needs the approved number, and no email or Google subject.
        (["sms"], {"allowed_phone_number": PHONE}, True),
        (["sms"], {}, False),
        (["sms"], {"allowed_phone_number": "4155552671"}, False),
        (["sms"], {"allowed_email": EMAIL, "allowed_google_subject": "sub"}, False),
        # Email without Google needs the email only.
        (["email", "sms"], {"allowed_email": EMAIL, "allowed_phone_number": PHONE}, True),
        (["email", "sms"], {"allowed_email": EMAIL}, False),
        # A Google sign-in must match the approved email too.
        (["google", "sms"], {"allowed_google_subject": "sub", "allowed_phone_number": PHONE},
         False),
        (["google", "sms"],
         {"allowed_email": EMAIL, "allowed_google_subject": "sub", "allowed_phone_number": PHONE},
         True),
        (["email", "google"], {"allowed_email": EMAIL, "allowed_google_subject": "sub"}, True),
    ],
)
def test_sandbox_needs_the_approved_principal_of_each_enabled_method(
    configured, monkeypatch, methods, approved, valid
):
    config = CustomerSettings(
        mode="sandbox",
        origin="https://fixture.example",
        customer_auth_pepper="synthetic-factory-pepper-only-32-bytes",
        methods=methods,
        sms_verify_service_sid="VA" + "0" * 32,
        twilio_api_key_sid="SK-synthetic",
        twilio_api_key_secret="synthetic-secret",
        sms_signup=True,
        **approved,
    )
    monkeypatch.setattr("app.services.customer_identity.customer_settings", config)
    if valid:
        assert CustomerRuntime.from_config(sender=RecordingEmailSender()).mode == "sandbox"
    else:
        with pytest.raises(ValueError, match="Sandbox requires"):
            CustomerRuntime.from_config(sender=RecordingEmailSender())


async def test_the_sign_up_cap_stops_new_numbers_only(browser, other, signup, clock, db_session):
    await account_with_phone(browser, signup)
    signup.sms.per_signup = 1
    sent = len(texts(signup))
    assert (await sms_flow(other, signup, phone=OTHER_PHONE)).status_code == 200
    capped = await post(other, "/sms/start", {"phone": THIRD_PHONE})
    assert capped.status_code == 202 and len(texts(signup)) == sent + 1
    # A customer who has an account still gets a text.
    async with new_client() as third:
        assert (await sms_flow(third, signup)).status_code == 200
    assert len(texts(signup)) == sent + 2
    # The refused sign-up text used no part of the app cap: the link, the sign-up, the sign-in.
    db_session.expire_all()
    day = int(time.time()) // DAY
    assert (await db_session.get(CustomerRate, signup.mac(f"day:{day}:sms"))).count == 3
    clock["offset"] = DAY
    await post(other, "/sms/start", {"phone": THIRD_PHONE})
    assert len(texts(signup)) == sent + 3
    assert await count(db_session, PersonalAccount) == 2


async def caller_counts(db_session, runtime, number) -> tuple[int, int]:
    """The caller's sign-in counters of today: this IP address and this number."""
    db_session.expire_all()
    day = int(time.time()) // DAY
    rows = [
        await db_session.get(CustomerRate, runtime.mac(f"day:{day}:{dimension}"))
        for dimension in ("sms-ip:127.0.0.1", f"sms-number:{number}")
    ]
    return tuple(row.count if row else 0 for row in rows)


@pytest.mark.parametrize("full", ["sms-signup", "sms"])
async def test_a_full_app_cap_does_not_show_which_numbers_have_an_account(
    browser, other, signup, db_session, full
):
    """With the sign-up cap or the app cap full, the caller pays the same for every number."""
    await account_with_phone(browser, signup)
    if full == "sms-signup":
        signup.sms.per_signup = 0
    else:
        signup.sms.per_day = 1
    sent = len(texts(signup))
    before = {
        number: await caller_counts(db_session, signup, number) for number in (PHONE, OTHER_PHONE)
    }
    replies = {
        number: await post(other, "/sms/start", {"phone": number})
        for number in (PHONE, OTHER_PHONE)
    }
    assert {reply.status_code for reply in replies.values()} == {202}
    assert len({reply.json()["message"] for reply in replies.values()}) == 1
    after = {number: await caller_counts(db_session, signup, number) for number in replies}
    # Each start used one place of the IP cap and one of its number's cap.
    assert after[PHONE][1] - before[PHONE][1] == after[OTHER_PHONE][1] - before[OTHER_PHONE][1]
    assert after[OTHER_PHONE][0] - before[PHONE][0] == 2
    # The linked number still gets its text when only the sign-up cap is full.
    expected = [PHONE] if full == "sms-signup" else []
    assert [text["number"] for text in texts(signup)[sent:]] == expected


async def test_the_app_cap_keeps_the_phone_deletion_caller_caps_used(
    browser, signup, db_session
):
    """A deletion start uses the caller caps by the sign-in rule, also with the app cap full."""
    await sms_flow(browser, signup)
    async with new_client() as phone:
        headers = await phone_app_sign_in(browser, phone, "the phone number ending in 71")
        signup.sms.per_day = 1
        before = await caller_counts(db_session, signup, PHONE)
        refused = await phone.post(
            "/api/customer/deletion/start", json={"method": "sms"}, headers=headers
        )
    assert (refused.status_code, refused.json()) == (429, {"detail": "try_later"})
    after = await caller_counts(db_session, signup, PHONE)
    assert (after[0] - before[0], after[1] - before[1]) == (1, 1)
    assert len(texts(signup)) == 1


async def text_counts(db_session, runtime) -> tuple[int, int]:
    """Today's sign-up cap and app cap counters."""
    db_session.expire_all()
    day = int(time.time()) // DAY
    rows = [
        await db_session.get(CustomerRate, runtime.mac(f"day:{day}:{dimension}"))
        for dimension in ("sms-signup", "sms")
    ]
    return tuple(row.count if row else 0 for row in rows)


@pytest.mark.parametrize("outcome", ["refused", "timeout", "sent"])
async def test_a_sign_up_text_after_a_provider_call_keeps_its_places(
    other, signup, db_session, monkeypatch, outcome
):
    """The caps count admitted sign-up texts. After a provider call, nothing comes back."""
    real_start = signup.sms.verifier.start

    async def start(number):
        if outcome == "refused":
            raise RuntimeError("Twilio Verify refused the text (400)")
        if outcome == "timeout":
            raise TimeoutError
        return await real_start(number)

    monkeypatch.setattr(signup.sms.verifier, "start", start)
    started = await post(other, "/sms/start", {"phone": PHONE})
    assert started.status_code == 202
    assert await text_counts(db_session, signup) == (1, 1)


async def test_refused_sign_ups_use_no_more_than_the_sign_up_cap(
    browser, signup, db_session, monkeypatch
):
    """Provider refusals of many sign-up texts leave the rest of the app cap to customers."""
    await account_with_phone(browser, signup)
    signup.sms.per_signup, signup.sms.per_day = 2, 4
    real_start = signup.sms.verifier.start
    # Twilio's own client, with a reply that refuses each request.
    twilio = sms.TwilioVerify(
        "VA" + "0" * 32, "SKkey", "secret",
        httpx2.MockTransport(lambda request: httpx2.Response(400, json={"code": 60200})),
    )
    monkeypatch.setattr(signup.sms.verifier, "start", twilio.start)
    for last in range(5, 10):
        async with new_client() as caller:
            await post(caller, "/sms/start", {"phone": f"+141555526{last}0"})
    # Two sign-up texts were admitted. The link and those two use three of the four places.
    assert await text_counts(db_session, signup) == (2, 3)
    monkeypatch.setattr(signup.sms.verifier, "start", real_start)
    sent = len(texts(signup))
    async with new_client() as customer:
        assert (await sms_flow(customer, signup)).status_code == 200
    assert len(texts(signup)) == sent + 1


async def test_a_skipped_sign_up_text_gives_back_its_places(
    other, signup, db_session, monkeypatch
):
    """The recheck after the reply can skip the text before any provider call. Then the
    sign-up place and the app cap place both come back.
    """
    real_deadline = sms.text_deadline
    calls = []

    async def deadline(db, number, purpose, *, signup=False):
        calls.append(number)
        # The start sees a live deadline. The recheck in the background sees none.
        return await real_deadline(db, number, purpose, signup=signup) if len(calls) == 1 else 0.0

    monkeypatch.setattr(sms, "text_deadline", deadline)
    started = await post(other, "/sms/start", {"phone": PHONE})
    assert started.status_code == 202 and len(calls) == 2
    assert texts(signup) == []
    assert await text_counts(db_session, signup) == (0, 0)


async def test_a_failed_check_before_the_send_gives_back_both_places(
    other, signup, db_session, monkeypatch, caplog
):
    """A database error in the recheck stops the text before any provider call."""
    real_deadline = sms.text_deadline
    calls = []

    async def deadline(db, number, purpose, *, signup=False):
        calls.append(number)
        if len(calls) == 1:
            return await real_deadline(db, number, purpose, signup=signup)
        raise ConnectionError("database unavailable")

    monkeypatch.setattr(sms, "text_deadline", deadline)
    with caplog.at_level("WARNING", logger=sms.logger.name):
        started = await post(other, "/sms/start", {"phone": PHONE})
    assert started.status_code == 202 and len(calls) == 2
    assert texts(signup) == []
    assert await text_counts(db_session, signup) == (0, 0)
    lines = [record.getMessage() for record in caplog.records]
    assert "SMS check before the send failed: ConnectionError" in lines
    assert not any(PHONE[1:] in line for line in lines)


async def test_a_full_cap_is_logged_once_a_day_with_no_personal_data(
    other, signup, caplog, clock
):
    sms._reported_caps.clear()
    signup.sms.per_signup = 0
    with caplog.at_level("WARNING", logger=sms.logger.name):
        for number in (PHONE, OTHER_PHONE):
            await post(other, "/sms/start", {"phone": number})
        clock["offset"] = DAY
        await post(other, "/sms/start", {"phone": PHONE})
    lines = [record.getMessage() for record in caplog.records]
    events = [line for line in lines if "cap_reached" in line]
    assert events == ['{"event": "customer_sms_cap_reached", "cap": "sms-signup"}'] * 2
    for record in caplog.records:
        for private in (PHONE, PHONE[1:], OTHER_PHONE[1:], "127.0.0.1", EMAIL):
            assert private not in record.getMessage()


def test_a_cap_of_the_previous_day_is_not_logged_after_the_new_day(caplog):
    """A request that read its day before UTC midnight can finish after the new day's log."""
    sms._reported_caps.clear()
    with caplog.at_level("WARNING", logger=sms.logger.name):
        sms.cap_reached(100, "sms")
        sms.cap_reached(101, "sms")
        sms.cap_reached(100, "sms")
        sms.cap_reached(100, "sms-signup")
    lines = [record.getMessage() for record in caplog.records]
    events = [line for line in lines if "cap_reached" in line]
    assert events == ['{"event": "customer_sms_cap_reached", "cap": "sms"}'] * 2
    sms._reported_caps.clear()


async def test_a_sign_up_race_at_the_code_uses_up_the_intent(
    browser, signup, db_session, monkeypatch
):
    """Another sign-up of the number finished first. The intent cannot be tried again."""
    body = await text_code(browser, signup)
    real_finish = flow.finish

    async def lost(*args, **kwargs):
        raise IntegrityError("insert", {}, Exception("duplicate"))

    monkeypatch.setattr(flow, "finish", lost)
    refused = await post(browser, "/sms/verify", body)
    assert (refused.status_code, refused.json()) == (409, {"detail": "phone_in_use"})
    monkeypatch.setattr(flow, "finish", real_finish)
    intent = await db_session.get(CustomerIntent, body["intent_id"], populate_existing=True)
    assert intent.consumed is True
    again = await post(browser, "/sms/verify", body)
    assert again.status_code == 401


async def test_sandbox_lets_only_the_approved_number_sign_up(
    browser, other, signup, monkeypatch, db_session
):
    signup.mode = "sandbox"
    signup.allowed_email = google_fake.OWNER_EMAIL
    signup.allowed_google_subject = google_fake.OWNER_SUB
    signup.allowed_phone_number = PHONE
    monkeypatch.setattr(customer_settings, "mode", "sandbox")
    monkeypatch.setitem(app.state._state, "customer_email_admission", lambda request: True)
    refused = await post(other, "/sms/start", {"phone": OTHER_PHONE})
    approved = await post(browser, "/sms/start", {"phone": PHONE})
    assert refused.status_code == approved.status_code == 202
    assert refused.json()["message"] == approved.json()["message"]
    assert [text["number"] for text in texts(signup)] == [PHONE]
    body = {"intent_id": approved.json()["intent_id"], "code": texts(signup)[-1]["code"]}
    assert (await post(browser, "/sms/verify", body)).status_code == 200
    # The sandbox admits the account by its approved number, and only while it is approved.
    assert (await browser.get("/api/me")).status_code == 200
    signup.allowed_phone_number = OTHER_PHONE
    assert (await browser.get("/api/me")).status_code == 401
    assert await count(db_session, PersonalAccount) == 1


async def test_a_phone_only_account_signs_in_and_deletes_in_the_phone_app(
    browser, signup, db_session
):
    account = (await sms_flow(browser, signup)).json()
    async with new_client() as phone:
        headers = await phone_app_sign_in(browser, phone, "the phone number ending in 71")
        profile = await phone.get("/api/me", headers=headers)
        assert profile.json()["user_id"] == account["owner_id"]
        shown = (await phone.get("/api/customer/account", headers=headers)).json()
        assert (shown["methods"], shown["proof_methods"]) == (
            [{"kind": "sms", "label": "Phone ending in 71"}], ["sms"],
        )
        for method in ("email", "apple"):
            refused = await phone.post(
                "/api/customer/deletion/start", json={"method": method}, headers=headers
            )
            assert (refused.status_code, refused.json()) == (409, {"detail": "method_not_linked"})
        sent = len(texts(signup))
        started = await phone.post(
            "/api/customer/deletion/start", json={"method": "sms"}, headers=headers
        )
        assert started.status_code == 200, started.text
        assert len(texts(signup)) == sent + 1 and texts(signup)[-1]["number"] == PHONE
        body = {"intent_id": started.json()["intent_id"], "code": texts(signup)[-1]["code"]}
        # The code does not sign in, and a browser session cannot use this route.
        assert (await post(browser, "/sms/verify", body)).status_code == 401
        assert (await browser.post("/api/customer/deletion/confirm", json=body)).status_code == 403
        wrong = await phone.post(
            "/api/customer/deletion/confirm", json={**body, "code": "000000"}, headers=headers
        )
        assert wrong.status_code == 403
        done = await phone.post("/api/customer/deletion/confirm", json=body, headers=headers)
        assert done.status_code == 200, done.text
        assert done.json()["status"] == "pending_deletion"
        assert (await phone.get("/api/me", headers=headers)).status_code == 401
    assert (await browser.get("/api/me")).status_code == 401
    # A text code restores the account during the grace period.
    waiting = await sms_flow(browser, signup)
    assert waiting.json()["status"] == "pending_deletion"
    restored = await post(browser, "/restore")
    assert restored.json() == account
    assert (await browser.get("/api/me")).status_code == 200


async def test_a_text_code_deletion_counts_against_the_daily_caps(browser, signup):
    await sms_flow(browser, signup)
    signup.sms.per_number = 1
    async with new_client() as phone:
        headers = await phone_app_sign_in(browser, phone, "the phone number ending in 71")
        refused = await phone.post(
            "/api/customer/deletion/start", json={"method": "sms"}, headers=headers
        )
    assert (refused.status_code, refused.json()) == (429, {"detail": "try_later"})
    assert len(texts(signup)) == 1


@pytest.mark.parametrize("methods", [{"email", "google", "sms"}, {"sms"}])
async def test_a_phone_deletion_with_a_wrong_intent_is_a_wrong_proof(
    browser, other, signup, db_session, methods
):
    """In every setup, also with email or Apple off, a missing or wrong intent is 403, not 404.

    This holds for a code and for an Apple result.
    """
    signup.methods = frozenset(methods)
    await sms_flow(browser, signup)
    async with new_client() as phone:
        headers = await phone_app_sign_in(browser, phone, "the phone number ending in 71")
        # The intent of another credential: a browser sign-in of the same number.
        foreign = await post(other, "/sms/start", {"phone": PHONE})
        for intent_id in (
            "00000000-0000-4000-8000-000000000000", foreign.json()["intent_id"]
        ):
            for proof in ({"code": "123456"}, {"identity_token": "apple-result"}):
                refused = await phone.post(
                    "/api/customer/deletion/confirm",
                    json={"intent_id": intent_id, **proof},
                    headers=headers,
                )
                assert (refused.status_code, refused.json()) == (
                    403, {"detail": "verification_failed"}
                ), proof
    assert (await browser.get("/api/me")).status_code == 200


async def test_a_phone_deletion_of_a_method_turned_off_after_its_start_is_404(
    browser, signup, db_session
):
    """Only an intent that matches the deletion gets 404 when its method is now off."""
    await sms_flow(browser, signup)
    async with new_client() as phone:
        headers = await phone_app_sign_in(browser, phone, "the phone number ending in 71")
        started = await phone.post(
            "/api/customer/deletion/start", json={"method": "sms"}, headers=headers
        )
        signup.methods = frozenset({"email", "google"})
        body = {"intent_id": started.json()["intent_id"], "code": texts(signup)[-1]["code"]}
        refused = await phone.post("/api/customer/deletion/confirm", json=body, headers=headers)
    assert (refused.status_code, refused.json()) == (404, {"detail": "method_disabled"})


async def test_a_refused_phone_restore_leaves_the_account_waiting(
    other, runtime, apple, db_session
):
    """With no label for the phone session, the restore is refused and changes nothing."""
    _, finished = await native(other, apple)
    headers = await phone_headers(other, finished.json()["code"])
    started = await other.post(
        "/api/customer/deletion/start", json={"method": "apple"}, headers=headers
    )
    apple.nonce = started.json()["nonce"]
    done = await other.post(
        "/api/customer/deletion/confirm",
        json={"intent_id": started.json()["intent_id"], "identity_token": apple.token(BUNDLE_ID)},
        headers=headers,
    )
    assert done.status_code == 200, done.text
    _, waiting = await native(other, apple)
    assert waiting.json()["status"] == "pending_deletion", waiting.text
    # No stored email and no number: nothing can label the phone session.
    await db_session.execute(update(CustomerIdentity).values(contact_email=None))
    await db_session.commit()
    refused = await other.post(
        BASE + "/apple/native/restore",
        json={
            "restore_token": waiting.json()["restore_token"],
            "code_challenge": mobile._challenge(VERIFIER),
        },
    )
    assert (refused.status_code, refused.json()) == (401, {"detail": "verification_failed"})
    account = (await db_session.scalars(select(PersonalAccount))).one()
    await db_session.refresh(account)
    assert account.status == "pending_deletion"


async def test_the_phone_app_restores_an_account_with_no_stored_email(
    browser, other, signup, apple, db_session
):
    """A restore of an account with no stored email gives the masked number as the label.

    Each Apple identity stores an email today, so this protects against a stored identity
    without one. Without the label, Bootstrap's code insert failed with a server error.
    """
    await sms_flow(browser, signup)
    linked = await apple_sign_in(browser, apple, "link")
    assert linked.status_code == 200, linked.text
    await request_deletion(browser)
    _, waiting = await native(other, apple)
    assert waiting.json()["status"] == "pending_deletion", waiting.text
    await db_session.execute(update(CustomerIdentity).values(contact_email=None))
    await db_session.commit()
    restored = await other.post(
        BASE + "/apple/native/restore",
        json={
            "restore_token": waiting.json()["restore_token"],
            "code_challenge": mobile._challenge(VERIFIER),
        },
    )
    assert restored.status_code == 200, restored.text
    headers = await phone_headers(other, restored.json()["code"])
    assert (await other.get("/api/me", headers=headers)).status_code == 200
    # The phone session shows the masked number, as after a text-code sign-in.
    label = await db_session.scalar(select(MobileSession.email))
    assert label == "the phone number ending in 71"


async def test_a_phone_deletion_start_without_a_number_is_refused(
    browser, signup, db_session, monkeypatch
):
    """An unlink or a deletion in another request can remove the number after the check."""
    await sms_flow(browser, signup)

    async def gone(db, account_id):
        return None

    monkeypatch.setattr(customer_account, "account_phone", gone)
    async with new_client() as phone:
        headers = await phone_app_sign_in(browser, phone, "the phone number ending in 71")
        refused = await phone.post(
            "/api/customer/deletion/start", json={"method": "sms"}, headers=headers
        )
    assert (refused.status_code, refused.json()) == (409, {"detail": "method_not_linked"})
    assert len(texts(signup)) == 1


@pytest.mark.parametrize(
    ("change", "detail"),
    [("requested", "deletion_already_requested"), ("unlinked", "method_not_linked")],
)
async def test_a_phone_deletion_start_checks_the_account_before_its_intent(
    browser, signup, db_session, monkeypatch, change, detail
):
    """A deletion request or an unlink can commit after the route read the number."""
    account = (await sms_flow(browser, signup)).json()
    real_attempt = sms.allow_attempt

    async def late_change(db, config, ip, number, *, now):
        allowed = await real_attempt(db, config, ip, number, now=now)
        if change == "requested":
            await customer_deletion.request_deletion(db, app, signup, account["account_id"])
        else:
            await db.execute(delete(CustomerIdentity).where(CustomerIdentity.issuer == "phone"))
        return allowed

    async with new_client() as phone:
        headers = await phone_app_sign_in(browser, phone, "the phone number ending in 71")
        monkeypatch.setattr(sms, "allow_attempt", late_change)
        callers = await caller_counts(db_session, signup, PHONE)
        app_count = (await text_counts(db_session, signup))[1]
        refused = await phone.post(
            "/api/customer/deletion/start", json={"method": "sms"}, headers=headers
        )
    assert (refused.status_code, refused.json()) == (409, {"detail": detail})
    assert len(texts(signup)) == 1
    intents = (await db_session.scalars(select(CustomerIntent))).all()
    assert [intent.purpose for intent in intents] == ["signin"]
    # The counters committed before the account check, and a refusal gives nothing back.
    after = await caller_counts(db_session, signup, PHONE)
    assert (after[0] - callers[0], after[1] - callers[1]) == (1, 1)
    assert (await text_counts(db_session, signup))[1] - app_count == 1


async def test_a_phone_deletion_start_commits_its_counts_before_the_account_lock(
    browser, signup, monkeypatch
):
    """The start must not hold the shared rate rows while it waits for the account lock."""
    await sms_flow(browser, signup)
    steps = []
    real_attempt, real_text, real_lock = sms.allow_attempt, sms.allow_text, sms.lock_account

    async def attempt(db, *args, **options):
        event.listen(db.sync_session, "after_commit", lambda _session: steps.append("commit"))
        return await real_attempt(db, *args, **options)

    async def counted(db, *args, **options):
        steps.append("count")
        return await real_text(db, *args, **options)

    async def locked(db, account_id):
        steps.append("lock")
        return await real_lock(db, account_id)

    async with new_client() as phone:
        headers = await phone_app_sign_in(browser, phone, "the phone number ending in 71")
        monkeypatch.setattr(sms, "allow_attempt", attempt)
        monkeypatch.setattr(sms, "allow_text", counted)
        monkeypatch.setattr(sms, "lock_account", locked)
        started = await phone.post(
            "/api/customer/deletion/start", json={"method": "sms"}, headers=headers
        )
    assert started.status_code == 200, started.text
    assert steps == ["count", "count", "commit", "lock", "commit"]
    assert len(texts(signup)) == 2


async def test_a_phone_only_account_adds_google_and_an_email(browser, signup, google, clock):
    account = (await sms_flow(browser, signup)).json()
    # Without a fresh sign-in, no method can be added.
    clock["offset"] = signup.fresh_seconds + 1
    for path, body in (
        ("/google/start", {"purpose": "link"}),
        ("/email/start", {"email": EMAIL, "purpose": "link"}),
    ):
        refused = await post(browser, path, body)
        assert (refused.status_code, refused.json()) == (403, {"detail": "owner_proof_required"})
    # A fresh text-code sign-in proves the owner.
    assert (await sms_flow(browser, signup, "reauth")).json() == account
    assert (await google_sign_in(browser, google, "link")).json() == account
    assert (await sms_flow(browser, signup, "reauth")).json() == account
    started = await post(browser, "/email/start", {"email": EMAIL, "purpose": "link"})
    body = {"intent_id": started.json()["intent_id"], "code": signup.sender.messages[-1]["code"]}
    assert (await post(browser, "/email/verify", body)).json() == account
    assert (await methods(browser)).keys() == {"sms", "google", "email"}


@pytest.mark.parametrize(
    "value", ["a\u200b@example.com", "a@exa\u202emple.com", "a\u00ad@example.com"]
)
def test_a_receipt_refuses_an_address_that_does_not_print(value):
    """Sign-in accepts such an address, as in 0.10. The lifecycle-email recipe refuses it, so
    a receipt never gets it."""
    assert normalized_email(value) == value
    assert not receipt_address(value)
    assert receipt_address(normalized_email(" Jose\u00e9@Example.com "))


async def test_an_email_sign_up_with_an_address_that_does_not_print_leaves_the_receipt_empty(
    browser, runtime, db_session
):
    signed_in = await email_sign_in(browser, runtime, "a\u200b@example.com")
    assert signed_in.status_code == 200, signed_in.text
    receipt = await receipt_of(db_session)
    assert receipt.recipient_email == ""


async def link_email(client, runtime, email=EMAIL):
    started = await post(client, "/email/start", {"email": email, "purpose": "link"})
    body = {"intent_id": started.json()["intent_id"], "code": runtime.sender.messages[-1]["code"]}
    return await post(client, "/email/verify", body)


async def receipt_of(db_session):
    db_session.expire_all()
    return (await db_session.scalars(select(CustomerRegistration))).one()


@pytest.mark.parametrize(
    ("method", "address"),
    [
        ("google", EMAIL),
        ("email", "second@example.com"),
        ("apple", "person@example.com"),
        ("apple-relay", "abc@privaterelay.example"),
    ],
)
async def test_the_first_linked_email_of_a_phone_only_account_fills_its_receipt(
    browser, signup, google, apple, db_session, clock, method, address
):
    """The receipt gets the address and the link time. Its IDs stay. No new event fires."""
    events = []

    async def registered(event):
        events.append(event)

    signup.on_registered = registered
    account = (await sms_flow(browser, signup)).json()
    empty = await receipt_of(db_session)
    signed_up = (empty.event_id, empty.recipient_ref, empty.recipient_email, empty.verified_at)
    clock["offset"] = 60
    before = int(time.time() + 60)
    if method == "google":
        linked = await google_sign_in(browser, google, "link")
    elif method == "email":
        linked = await link_email(browser, signup, address)
    else:
        if method == "apple-relay":
            apple.claims.update(email=address, is_private_email=True)
        linked = await apple_sign_in(browser, apple, "link")
    after = int(time.time() + 60)
    assert linked.json() == account, linked.text
    receipt = await receipt_of(db_session)
    assert (receipt.event_id, receipt.recipient_ref) == signed_up[:2]
    assert receipt.recipient_email == address and signed_up[2] == ""
    assert before <= receipt.verified_at <= after and receipt.verified_at > signed_up[3]
    # The registration callback fired once, at the sign-up, and not for the link.
    assert len(events) == 1


async def test_a_link_skips_an_address_that_does_not_print(
    browser, signup, google, db_session, clock
):
    """The link succeeds, but the receipt stays empty. The next usable address fills it."""
    await sms_flow(browser, signup)
    linked = await link_email(browser, signup, "a\u200b@example.com")
    assert linked.status_code == 200, linked.text
    assert (await receipt_of(db_session)).recipient_email == ""
    clock["offset"] = 60
    assert (await google_sign_in(browser, google, "link")).status_code == 200
    assert (await receipt_of(db_session)).recipient_email == EMAIL


async def test_a_later_linked_email_does_not_change_the_receipt(
    browser, signup, google, apple, db_session, clock
):
    await sms_flow(browser, signup)
    assert (await apple_sign_in(browser, apple, "link")).status_code == 200
    first = await receipt_of(db_session)
    kept = (first.recipient_email, first.verified_at)
    clock["offset"] = 60
    assert (await link_email(browser, signup)).status_code == 200
    assert (await google_sign_in(browser, google, "link")).status_code == 200
    receipt = await receipt_of(db_session)
    assert (receipt.recipient_email, receipt.verified_at) == kept == (
        "person@example.com", first.verified_at,
    )


async def test_an_account_that_signed_up_with_an_email_keeps_its_receipt(
    browser, signup, google, apple, db_session, clock
):
    await account_with_phone(browser, signup)
    first = await receipt_of(db_session)
    kept = (first.event_id, first.recipient_ref, first.recipient_email, first.verified_at)
    clock["offset"] = 60
    assert (await apple_sign_in(browser, apple, "link")).status_code == 200
    receipt = await receipt_of(db_session)
    assert (
        receipt.event_id, receipt.recipient_ref, receipt.recipient_email, receipt.verified_at
    ) == kept
    assert kept[2] == EMAIL


async def test_a_refused_link_leaves_the_receipt_empty(
    browser, signup, db_session, monkeypatch
):
    """The link writes the identity and the receipt, then fails: both roll back."""
    await sms_flow(browser, signup)
    signed_up = (await receipt_of(db_session)).verified_at

    async def ended(db, account_id, token):
        return None  # A sign-in in another tab or a logout ended the session first.

    monkeypatch.setattr(flow, "revoke_live_session", ended)
    refused = await link_email(browser, signup)
    assert refused.status_code == 401, refused.text
    receipt = await receipt_of(db_session)
    assert (receipt.recipient_email, receipt.verified_at) == ("", signed_up)
    assert await count(db_session, CustomerIdentity) == 1


async def test_a_link_of_another_account_s_identity_leaves_the_receipt_empty(
    browser, other, signup, google, db_session
):
    google_account = (await google_sign_in(other, google)).json()
    account = (await sms_flow(browser, signup)).json()
    receipts = (await db_session.scalars(select(CustomerRegistration))).all()
    phone_receipt = next(r for r in receipts if r.account_id == account["account_id"])
    event_id, signed_up = phone_receipt.event_id, phone_receipt.verified_at
    refused = await google_sign_in(browser, google, "link")
    assert refused.status_code != 200 or refused.json() != account, refused.text
    db_session.expire_all()
    phone_receipt = await db_session.get(CustomerRegistration, event_id)
    assert (phone_receipt.recipient_email, phone_receipt.verified_at) == ("", signed_up)
    assert (await methods(browser)).keys() == {"sms"}
    assert google_account["account_id"] != account["account_id"]


async def test_permanent_deletion_removes_a_receipt_that_a_link_filled(
    browser, signup, db_session, clock
):
    await sms_flow(browser, signup)
    assert (await link_email(browser, signup)).status_code == 200
    assert (await receipt_of(db_session)).recipient_email == EMAIL
    await browser.get("/api/me")
    await request_deletion(browser)
    clock["offset"] = 30 * DAY + 5
    assert await customer_deletion.delete_due_accounts(app, signup) == 1
    assert await count(db_session, CustomerRegistration) == 0


def receipts_migration():
    """The data-only revision `recipe_customer_v4`, loaded from its file."""
    path = (
        Path(__file__).resolve().parents[2]
        / "app/db/migrations/versions/recipe_customer_receipts.py"
    )
    spec = importlib.util.spec_from_file_location("recipe_customer_receipts", path)
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    return module


async def fill_receipts(db_session, now) -> int:
    migration = receipts_migration()
    filled = await db_session.run_sync(
        lambda session: migration.fill_receipts(session.connection(), now)
    )
    await db_session.commit()
    db_session.expire_all()
    return filled


async def test_the_receipts_migration_fills_the_receipts_of_links_from_0_10(
    browser, other, signup, apple, db_session
):
    """Under 0.10, a link left the receipt empty. Revision `recipe_customer_v4` fills it."""
    # A phone-only account that added an email code and Apple under 0.10.
    filled = (await sms_flow(browser, signup)).json()["account_id"]
    assert (await apple_sign_in(browser, apple, "link")).status_code == 200
    assert (await link_email(browser, signup, "second@example.com")).status_code == 200
    # A phone-only account with no other method, and an email sign-up.
    phone_only = (await sms_flow(other, signup, phone=OTHER_PHONE)).json()["account_id"]
    async with new_client() as third:
        by_email = (await email_sign_in(third, signup, "third@example.com")).json()["account_id"]
    # A phone-only account that added an email under 0.10 and then asked for deletion.
    async with new_client() as fourth:
        waiting = (await sms_flow(fourth, signup, phone=THIRD_PHONE)).json()["account_id"]
        assert (await link_email(fourth, signup, "fourth@example.com")).status_code == 200
        await request_deletion(fourth)
    # Two phone-only accounts with an address that the lifecycle-email recipe refuses. One
    # also has a usable Apple address, which comes after it in issuer order.
    async with new_client() as fifth:
        mixed = (await sms_flow(fifth, signup, phone=FOURTH_PHONE)).json()["account_id"]
    async with new_client() as sixth:
        unusable = (await sms_flow(sixth, signup, phone="+14155552675")).json()["account_id"]
    for account_id, issuer, subject, address in (
        (mixed, "email-code", "mixed\u200b@example.com", "mixed\u200b@example.com"),
        (mixed, "https://appleid.apple.com", "mixed-apple", "mixed@example.com"),
        (unusable, "email-code", "bad\u00ad@example.com", "bad\u00ad@example.com"),
    ):
        db_session.add(
            CustomerIdentity(
                issuer=issuer, subject=subject, account_id=account_id, contact_email=address
            )
        )
    await db_session.execute(
        update(CustomerRegistration)
        .where(CustomerRegistration.account_id.in_([filled, waiting]))
        .values(recipient_email="", verified_at=1)
    )
    await db_session.commit()
    before = {
        r.account_id: (r.event_id, r.recipient_ref, r.recipient_email, r.verified_at)
        for r in (await db_session.scalars(select(CustomerRegistration))).all()
    }
    now = int(time.time())
    assert await fill_receipts(db_session, now) == 2
    after = {
        r.account_id: (r.event_id, r.recipient_ref, r.recipient_email, r.verified_at)
        for r in (await db_session.scalars(select(CustomerRegistration))).all()
    }
    # The email code sorts before Apple, so its address wins. The IDs stay.
    assert after[filled] == (*before[filled][:2], "second@example.com", now)
    # An address that the feed cannot build is skipped. The next usable address wins.
    assert after[mixed] == (*before[mixed][:2], "mixed@example.com", now)
    for account_id in (phone_only, by_email, waiting, unusable):
        assert after[account_id] == before[account_id]
    assert before[phone_only][2] == "" and before[by_email][2] == "third@example.com"
    assert before[waiting][2] == "" and before[unusable][2] == ""
    # A second run changes nothing.
    assert await fill_receipts(db_session, now + 60) == 0
    again = {
        r.account_id: (r.event_id, r.recipient_ref, r.recipient_email, r.verified_at)
        for r in (await db_session.scalars(select(CustomerRegistration))).all()
    }
    assert again == after


async def test_a_restore_fills_the_receipt_that_the_migration_skipped(
    browser, signup, db_session
):
    """An account that waited for deletion during the migration gets its receipt at restore."""
    account = (await sms_flow(browser, signup)).json()
    assert (await link_email(browser, signup)).status_code == 200
    await request_deletion(browser)
    # As under 0.10: the link left the receipt empty. The migration skips the account.
    await db_session.execute(
        update(CustomerRegistration).values(recipient_email="", verified_at=1)
    )
    await db_session.commit()
    assert await fill_receipts(db_session, int(time.time())) == 0
    waiting = await sms_flow(browser, signup)
    assert waiting.json()["status"] == "pending_deletion"
    restored_from = int(time.time())
    assert (await post(browser, "/restore")).json() == account
    receipt = await receipt_of(db_session)
    assert receipt.recipient_email == EMAIL and receipt.verified_at >= restored_from


async def lifecycle_customer_signups(db, since: int, limit: int):
    """The feed for customer sign-in in lifecycle-email RECIPE.md, "Signups", as written."""
    from app.db.lifecycle_models import LifecycleSignup, LifecycleSignupRejection
    from app.services.lifecycle_email import VerifiedSignup

    event_id = CustomerRegistration.event_id
    rows = await db.scalars(
        select(CustomerRegistration)
        .where(
            CustomerRegistration.verified_at >= since,
            CustomerRegistration.recipient_email != "",
            ~select(LifecycleSignup.event_id).where(LifecycleSignup.event_id == event_id).exists(),
            ~select(LifecycleSignupRejection.event_id)
            .where(LifecycleSignupRejection.event_id == event_id)
            .exists(),
        )
        .order_by(CustomerRegistration.verified_at)
        .limit(limit)
    )
    return [
        VerifiedSignup(
            event_id=row.event_id,
            account_id=row.account_id,
            recipient_ref=row.recipient_ref,
            recipient_email=row.recipient_email,
            verified_at=row.verified_at,
        )
        for row in rows
    ]


async def test_the_lifecycle_feed_enrolls_a_phone_only_account_at_its_email_link(
    browser, signup, google, db_session, clock
):
    """Runs only in an app that also has lifecycle-email."""
    pytest.importorskip("app.services.lifecycle_sequence")
    from app.db.lifecycle_models import (
        LIFECYCLE_TABLES,
        LifecycleEnrollment,
        LifecycleSend,
        LifecycleSignup,
        LifecycleSignupRejection,
    )
    from app.db.models import Base
    from app.services.lifecycle_email import LifecycleSettings, LifecycleStep, VerifiedSignup
    from app.services.lifecycle_sequence import (
        LifecycleRuntime,
        enroll_new_signups,
        grant_consent,
        record_signup,
        sync_signups,
    )
    from app.services.lifecycle_unsubscribe import derive_key

    await db_session.run_sync(
        lambda session: Base.metadata.create_all(
            session.connection(), tables=list(LIFECYCLE_TABLES)
        )
    )
    await db_session.commit()
    step = LifecycleStep(key="welcome", delay_seconds=0, subject="Welcome", text="Hello.")
    lifecycle = LifecycleRuntime(
        settings=LifecycleSettings(steps=[step]),
        origin="http://localhost:8000",
        unsubscribe_key=derive_key(b"synthetic-host-secret-for-tests-only!"),
        allowed_recipients=frozenset(),
        signup_feed=lifecycle_customer_signups,
        clock=lambda: time.time() + clock["offset"],
    )
    await sms_flow(browser, signup)
    # The phone-only receipt has no address: the feed skips it.
    assert await sync_signups(db_session, lifecycle) == 0
    await db_session.commit()
    # An hour later, the customer proves the number again and adds an email.
    clock["offset"] = 3600
    assert (await sms_flow(browser, signup, "reauth")).status_code == 200
    linked_from = int(time.time() + 3600)
    assert (await link_email(browser, signup)).status_code == 200
    assert await sync_signups(db_session, lifecycle) == 1
    await db_session.commit()
    receipt = await receipt_of(db_session)
    recorded = (await db_session.scalars(select(LifecycleSignup))).one()
    assert (
        recorded.event_id, recorded.recipient_ref, recorded.recipient_email, recorded.verified_at
    ) == (receipt.event_id, receipt.recipient_ref, EMAIL, receipt.verified_at)
    # The signup time is the link time.
    assert receipt.verified_at >= linked_from
    # The feed returns it once. The same signup again is a repeat, not a conflict.
    assert await lifecycle_customer_signups(db_session, 0, 10) == []
    assert await sync_signups(db_session, lifecycle) == 0
    same = VerifiedSignup(
        event_id=receipt.event_id, account_id=receipt.account_id,
        recipient_ref=receipt.recipient_ref, recipient_email=EMAIL,
        verified_at=receipt.verified_at,
    )
    assert await record_signup(db_session, same, now=receipt.verified_at) is False
    account_id, signed_up_at = receipt.account_id, receipt.verified_at
    # A second link after the sync changes nothing: no conflict and no rejection.
    assert (await google_sign_in(browser, google, "link")).status_code == 200
    assert await sync_signups(db_session, lifecycle) == 0
    await db_session.commit()
    assert (await receipt_of(db_session)).recipient_email == EMAIL
    assert await count(db_session, LifecycleSignupRejection) == 0
    # The enrollment waits for consent from the signup time, which is the link time.
    assert await enroll_new_signups(db_session, lifecycle) == 1
    await db_session.commit()
    enrollment = (await db_session.scalars(select(LifecycleEnrollment))).one()
    assert (enrollment.state, enrollment.signed_up_at) == ("awaiting_consent", signed_up_at)
    assert await count(db_session, LifecycleSend) == 0
    # Seven days after the sign-up, a window that started then would be closed. The window
    # starts at the link, so the opt-in still counts, and the sequence starts at the opt-in.
    window = lifecycle.settings.consent_window_seconds
    clock["offset"] = 3600 + window - 60
    opted_in_from = int(time.time() + clock["offset"])
    assert await grant_consent(db_session, lifecycle, account_id) == "started"
    await db_session.commit()
    send = (await db_session.scalars(select(LifecycleSend))).one()
    assert send.step_key == "welcome" and send.due_at >= opted_in_from


async def test_the_operator_finds_a_phone_only_account_by_number(
    browser, other, signup, db_session
):
    account = (await sms_flow(browser, signup)).json()
    headers = await agent_headers(other, db_session, write=True)
    found = await other.post(
        "/api/customer-accounts/lookup", json={"contact": PHONE}, headers=headers
    )
    assert [a["account_id"] for a in found.json()["accounts"]] == [account["account_id"]]
    assert PHONE not in found.text


async def test_permanent_deletion_removes_a_phone_only_account(
    browser, other, signup, db_session, clock
):
    account = (await sms_flow(browser, signup)).json()
    await browser.get("/api/me")
    await request_deletion(browser)
    clock["offset"] = 30 * DAY + 5
    assert await customer_deletion.delete_due_accounts(app, signup) == 1
    for table in (PersonalAccount, CustomerIdentity, CustomerRegistration, CustomerSession):
        assert await count(db_session, table) == 0
    intents = (await db_session.scalars(select(CustomerIntent))).all()
    assert PHONE not in {intent.phone for intent in intents}
    assert await db_session.get(UserProfile, account["owner_id"]) is None
    # The number is free again. A new sign-up makes a new account.
    fresh = await sms_flow(other, signup)
    assert fresh.status_code == 200 and fresh.json()["account_id"] != account["account_id"]

"""Public enrollment and linking with recorded email, fake Google, and host auth."""

import copy
import time
from urllib.parse import parse_qs, urlsplit

import httpx2
import pytest
from httpx import ASGITransport, AsyncClient
from sqlalchemy import func, select, update

from app.auth.middleware import ACTOR_SUB_HEADER
from app.config import auth_settings
from app.customer_methods.google import GoogleExternal
from app.db.customer_models import (
    CustomerIdentity,
    CustomerIntent,
    CustomerSession,
    PersonalAccount,
)
from app.db.models import UserProfile
from app.main import app
from app.services import cli_login_service
from app.services.customer_identity import (
    CODE_TTL,
    CustomerRuntime,
    CustomerSettings,
    RecordingEmailSender,
    customer_settings,
)
from tests import google_fake

BASE = "/auth/customer"
PROFILE = "/api/me"
OPERATOR_TIMEZONE = "America/Los_Angeles"
CUSTOMER_TIMEZONE = "Asia/Tokyo"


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
    monkeypatch.setattr(app.state, "customer_runtime", config, raising=False)
    return config


async def headers(client):
    response = await client.get(BASE + "/session")
    assert response.status_code == 200, response.text
    return {"X-CSRF-Token": response.json()["csrf_token"], "Origin": google_fake.BASE_URL}


async def start_email(client, email="new@example.com", purpose="signin"):
    auth = await headers(client)
    response = await client.post(
        BASE + "/email/start", json={"email": email, "purpose": purpose}, headers=auth
    )
    assert response.status_code == 202, response.text
    return response, auth


async def enroll(client, runtime, email="new@example.com", purpose="signin"):
    response, auth = await start_email(client, email, purpose)
    code = runtime.sender.messages[-1]["code"]
    return await client.post(
        BASE + "/email/verify",
        json={
            "intent_id": response.json()["intent_id"],
            "code": code,
        },
        headers=auth,
    )


async def host_link_email(client, google, runtime, email):
    """Link an email from a host Google session.

    The host session proves no customer, so the link start is refused. A Google reauth
    opens a fresh customer session, which is the owner proof.
    """
    refused = await client.post(
        BASE + "/email/start", json={"email": email, "purpose": "link"},
        headers=await headers(client),
    )
    assert (refused.status_code, refused.json()) == (403, {"detail": "owner_proof_required"})
    reauth = await google_signin(client, google, "reauth")
    assert reauth.status_code == 200, reauth.text
    return await enroll(client, runtime, email, "link")


async def start_google(client, google, purpose="signin", *, mobile_return=None):
    payload = {"purpose": purpose}
    if mobile_return is not None:
        payload["mobile_return"] = mobile_return
    response = await client.post(
        BASE + "/google/start", json=payload, headers=await headers(client)
    )
    assert response.status_code == 200, response.text
    params = {
        k: v[0] for k, v in parse_qs(urlsplit(response.json()["authorization_url"]).query).items()
    }
    google.authorize_params = params
    assert params["code_challenge_method"] == "S256" and params["scope"] == "openid email"
    assert "max_age" not in params
    assert params["redirect_uri"] == google_fake.BASE_URL + BASE + "/google/callback"
    return params


async def google_signin(client, google, purpose="signin", *, mobile_return=None):
    params = await start_google(client, google, purpose, mobile_return=mobile_return)
    return await client.get(
        BASE + "/google/callback", params={"state": params["state"], "code": "fake"}
    )


async def test_public_email_signup_profile_hashes_and_replay(
    customer_runtime, google_client, db_session
):
    started, auth = await start_email(google_client)
    intent_id = started.json()["intent_id"]
    code = customer_runtime.sender.messages[-1]["code"]
    assert "code" not in started.json() and code not in started.text
    intent = await db_session.get(CustomerIntent, intent_id)
    assert intent.code_hash != code and len(intent.code_hash) == 64
    assert intent.email == "new@example.com"
    old_cookie = dict(google_client.cookies)
    await db_session.rollback()
    body = {"intent_id": intent_id, "code": code}
    result = await google_client.post(BASE + "/email/verify", json=body, headers=auth)
    assert result.status_code == 200, result.text
    assert result.json()["owner_id"] == "customer:" + result.json()["account_id"]
    await update_profile(google_client, result.json()["owner_id"])
    await assert_profile(google_client, result.json()["owner_id"], CUSTOMER_TIMEZONE)
    async with AsyncClient(
        transport=ASGITransport(app=app), base_url=google_fake.BASE_URL, cookies=old_cookie
    ) as replay:
        assert (
            await replay.post(BASE + "/email/verify", json=body, headers=auth)
        ).status_code == 401
    assert await db_session.scalar(select(func.count()).select_from(PersonalAccount)) == 1
    sessions = (await db_session.scalars(select(CustomerSession))).all()
    assert len(sessions) == 1 and len(sessions[0].token_hash) == 64


async def seed_operator_profile(db_session):
    db_session.add(UserProfile(user_id=google_fake.OWNER_ID, timezone=OPERATOR_TIMEZONE))
    await db_session.commit()


async def assert_operator_profile_unchanged(db_session):
    db_session.expire_all()
    operator = await db_session.get(UserProfile, google_fake.OWNER_ID)
    assert operator.timezone == OPERATOR_TIMEZONE


async def assert_profile(client, owner_id, timezone):
    response = await client.get(PROFILE)
    assert response.status_code == 200, response.text
    assert response.json()["user_id"] == owner_id
    assert response.json()["timezone"] == timezone


async def update_profile(client, owner_id):
    response = await client.patch(
        PROFILE, json={"timezone": CUSTOMER_TIMEZONE}, headers=await headers(client)
    )
    assert response.status_code == 200, response.text
    assert response.json()["user_id"] == owner_id
    assert response.json()["timezone"] == CUSTOMER_TIMEZONE


async def assert_customer_profile_isolated(client, owner_id):
    await assert_profile(client, owner_id, "UTC")
    await update_profile(client, owner_id)
    await assert_profile(client, owner_id, CUSTOMER_TIMEZONE)


async def test_google_signup_with_the_operator_account_sees_no_operator_data(
    customer_runtime, google, google_client, db_session
):
    await seed_operator_profile(db_session)
    # The customer signs in with the operator's own Google account.
    result = await google_signin(google_client, google)
    assert result.status_code == 200, result.text
    assert result.json()["owner_id"] == "customer:" + result.json()["account_id"]
    await assert_customer_profile_isolated(google_client, result.json()["owner_id"])
    await assert_operator_profile_unchanged(db_session)
    # Google External admits a verified person absent from the old allowlist.
    google.claim_overrides.update(sub="public-sub", email="outside@example.com")
    other = await google_signin(google_client, google)
    assert other.status_code == 200
    assert other.json()["owner_id"] == "customer:" + other.json()["account_id"]
    assert other.json()["account_id"] != result.json()["account_id"]
    await assert_profile(google_client, other.json()["owner_id"], "UTC")


async def test_email_signup_with_the_operator_email_sees_no_operator_data(
    customer_runtime, google_client, db_session
):
    await seed_operator_profile(db_session)
    result = await enroll(google_client, customer_runtime, google_fake.OWNER_EMAIL)
    assert result.status_code == 200, result.text
    assert result.json()["owner_id"] == "customer:" + result.json()["account_id"]
    await assert_customer_profile_isolated(google_client, result.json()["owner_id"])
    await assert_operator_profile_unchanged(db_session)


async def test_email_contact_match_does_not_merge_google_account(
    customer_runtime, google, google_client
):
    first = await enroll(google_client, customer_runtime, google_fake.OWNER_EMAIL)
    assert first.status_code == 200
    second = await google_signin(google_client, google)
    assert second.status_code == 200
    assert first.json()["account_id"] != second.json()["account_id"]
    assert first.json()["owner_id"] != second.json()["owner_id"]


async def test_signed_in_link_retains_account_and_profile(customer_runtime, google, google_client):
    first = await enroll(google_client, customer_runtime)
    await update_profile(google_client, first.json()["owner_id"])
    linked = await google_signin(google_client, google, "link")
    assert linked.status_code == 200, linked.text
    assert linked.json() == first.json()
    # New sign-in proves only the newly linked Google method.
    async with AsyncClient(
        transport=ASGITransport(app=app), base_url=google_fake.BASE_URL
    ) as other:
        result = await google_signin(other, google)
        assert result.json() == first.json()
        await assert_profile(other, first.json()["owner_id"], CUSTOMER_TIMEZONE)


async def test_host_google_session_links_email_to_a_separate_customer_account(
    customer_runtime, google, google_client, db_session, monkeypatch
):
    sandbox(customer_runtime, monkeypatch)
    await seed_operator_profile(db_session)
    await google_fake.sign_in(google_client, google)
    linked = await host_link_email(
        google_client, google, customer_runtime, google_fake.OWNER_EMAIL
    )
    assert linked.status_code == 200, linked.text
    assert linked.json()["owner_id"] == "customer:" + linked.json()["account_id"]
    async with AsyncClient(
        transport=ASGITransport(app=app), base_url=google_fake.BASE_URL
    ) as other:
        again = await enroll(other, customer_runtime, google_fake.OWNER_EMAIL)
        assert again.json() == linked.json()
        await assert_profile(other, linked.json()["owner_id"], "UTC")
        # Customer Google sign-in with the same Google account finds the same account.
        assert (await google_signin(other, google)).json() == linked.json()
        await assert_profile(other, linked.json()["owner_id"], "UTC")
    await assert_operator_profile_unchanged(db_session)
    async with AsyncClient(
        transport=ASGITransport(app=app), base_url=google_fake.BASE_URL
    ) as operator:
        await google_fake.sign_in(operator, google)
        await assert_profile(operator, google_fake.OWNER_ID, OPERATOR_TIMEZONE)


async def test_customer_session_cannot_list_or_revoke_cli_keys(
    customer_runtime, google, google_client, db_session, monkeypatch
):
    # The operator links an email code to their customer account. That account's
    # owner ID is not the operator's, and the CLI key routes refuse the customer
    # session anyway. The keys stay with the operator's Google session and the keys.
    sandbox(customer_runtime, monkeypatch)
    started = await google_client.post("/auth/cli/start", json={"scopes": ["read"]})
    assert started.status_code == 200, started.text
    assert await cli_login_service.approve(
        db_session, started.json()["user_code"], approver_sub=google_fake.OWNER_ID,
        approver_email=google_fake.OWNER_EMAIL, grant_write=False,
    )
    issued = await google_client.post(
        "/auth/cli/token", json={"device_code": started.json()["device_code"]}
    )
    assert issued.status_code == 200, issued.text
    key_id = issued.json()["key_id"]
    await google_fake.sign_in(google_client, google)
    linked = await host_link_email(
        google_client, google, customer_runtime, google_fake.OWNER_EMAIL
    )
    customer_owner = linked.json()["owner_id"]
    assert customer_owner == "customer:" + linked.json()["account_id"]
    refused = {"detail": "customer_session_not_allowed"}
    async with AsyncClient(
        transport=ASGITransport(app=app), base_url=google_fake.BASE_URL
    ) as other:
        assert (await enroll(other, customer_runtime, google_fake.OWNER_EMAIL)).status_code == 200
        session = (await other.get("/auth/session")).json()
        assert (session["auth_method"], session["user_id"]) == ("customer", customer_owner)
        listed = await other.get("/auth/cli/keys")
        assert (listed.status_code, listed.json()) == (403, refused)
        revoked = await other.delete(f"/auth/cli/keys/{key_id}", headers=await headers(other))
        assert (revoked.status_code, revoked.json()) == (403, refused)
        # The HTML key pages also need the Google session.
        page = await other.get("/auth/cli/keys/manage")
        assert page.status_code == 302
        assert page.headers["location"] == "/auth/login?next=/auth/cli/keys/manage"
        form = await other.post("/auth/cli/keys/manage/revoke", data={"key_id": key_id})
        assert form.status_code == 401
        # An agent key keeps its access, and its header wins over the customer cookie.
        bearer = {
            "Authorization": f"Bearer {issued.json()['key']}",
            ACTOR_SUB_HEADER: google_fake.OWNER_ID,
        }
        by_key = await other.get("/auth/cli/keys", headers=bearer)
        assert [key["key_id"] for key in by_key.json()["keys"]] == [key_id]
    async with AsyncClient(
        transport=ASGITransport(app=app), base_url=google_fake.BASE_URL
    ) as operator:
        await google_fake.sign_in(operator, google)
        keys = (await operator.get("/auth/cli/keys")).json()["keys"]
        assert [key["key_id"] for key in keys] == [key_id]


async def test_linking_the_operator_google_account_moves_no_operator_data(
    customer_runtime, google, google_client, db_session
):
    await seed_operator_profile(db_session)
    original = await enroll(google_client, customer_runtime)
    linked = await google_signin(google_client, google, "link")
    assert linked.status_code == 200, linked.text
    assert linked.json() == original.json()
    identity = await db_session.scalar(
        select(CustomerIdentity).where(CustomerIdentity.issuer.like("https:%"))
    )
    assert identity.account_id == original.json()["account_id"]
    await assert_profile(google_client, original.json()["owner_id"], "UTC")
    await assert_operator_profile_unchanged(db_session)


async def test_link_conflict_and_stale_link_require_fresh_existing_proof(
    customer_runtime, google, google_client, db_session
):
    first = await google_signin(google_client, google)
    async with AsyncClient(
        transport=ASGITransport(app=app), base_url=google_fake.BASE_URL
    ) as other:
        await enroll(other, customer_runtime, "second@example.com")
    failed = await enroll(google_client, customer_runtime, "second@example.com", "link")
    assert failed.status_code == 401
    assert (await google_client.get(BASE + "/session")).json()["account_id"] == first.json()[
        "account_id"
    ]
    started, auth = await start_email(google_client, "third@example.com", "link")
    method_code = customer_runtime.sender.messages[-1]["code"]
    await db_session.execute(
        update(CustomerIntent)
        .where(CustomerIntent.id == started.json()["intent_id"])
        .values(step_up_verified_at=int(time.time()) - customer_runtime.fresh_seconds - 1)
    )
    await db_session.commit()
    response = await google_client.post(
        BASE + "/email/verify",
        headers=auth,
        json={
            "intent_id": started.json()["intent_id"],
            "code": method_code,
        },
    )
    assert response.status_code == 401
    linked = await enroll(google_client, customer_runtime, "third@example.com", "link")
    assert linked.status_code == 200 and linked.json() == first.json()


async def test_code_expiry_attempt_limit_binding_and_generic_responses(
    customer_runtime, google_client, db_session
):
    start, auth = await start_email(google_client)
    body = {
        "intent_id": start.json()["intent_id"],
        "code": customer_runtime.sender.messages[-1]["code"],
    }
    async with AsyncClient(
        transport=ASGITransport(app=app), base_url=google_fake.BASE_URL
    ) as other:
        failed = await other.post(BASE + "/email/verify", json=body, headers=await headers(other))
        assert failed.status_code == 401
    for _ in range(5):
        bad = await google_client.post(
            BASE + "/email/verify", json=body | {"code": "bad"}, headers=auth
        )
        assert bad.status_code == 401 and bad.json() == {"detail": "verification_failed"}
    assert (
        await google_client.post(BASE + "/email/verify", json=body, headers=auth)
    ).status_code == 401
    start, auth = await start_email(google_client, "expires@example.com")
    body = {
        "intent_id": start.json()["intent_id"],
        "code": customer_runtime.sender.messages[-1]["code"],
    }
    await db_session.execute(update(CustomerIntent).values(expires_at=int(time.time()) - 1))
    await db_session.commit()
    assert (
        await google_client.post(BASE + "/email/verify", json=body, headers=auth)
    ).status_code == 401


async def test_rate_limit_is_generic_and_sender_has_no_code_endpoint(
    customer_runtime, google_client
):
    responses = []
    for _ in range(7):
        response, _ = await start_email(google_client, "rate@example.com")
        responses.append(response.json()["message"])
    assert len(customer_runtime.sender.messages) == 5
    assert len(set(responses)) == 1
    missing = await google_client.get(BASE + "/codes")
    # A built web app can respond with its static page for an unknown path.
    assert missing.status_code == 404 or (
        missing.status_code == 200 and missing.headers["content-type"].startswith("text/html")
    )
    assert all(message["code"] not in missing.text for message in customer_runtime.sender.messages)


async def test_one_ip_cannot_spend_the_global_email_budget(
    customer_runtime, google_client, db_session
):
    from app.db.customer_models import CustomerRate

    # Hold the clock so the test cannot cross a ten-minute window boundary.
    start = customer_runtime.now()
    customer_runtime.clock = lambda: start

    async def global_count():
        window = customer_runtime.now() // CODE_TTL
        key = customer_runtime.mac(f"{window}:global")
        count = await db_session.scalar(select(CustomerRate.count).where(CustomerRate.key == key))
        await db_session.rollback()
        return count

    # The per-IP limit is 20 and the global limit is 100 per window. Refused
    # attempts from this address must leave the global budget for others.
    for number in range(120):
        await start_email(google_client, f"flood{number}@example.com")
    assert len(customer_runtime.sender.messages) == 20
    assert await global_count() == 20
    async with AsyncClient(
        transport=ASGITransport(app=app, client=("203.0.113.9", 4000)),
        base_url=google_fake.BASE_URL,
    ) as other:
        # An attempt over the per-address limit also gives back its global count.
        for _ in range(7):
            await start_email(other, "other@example.com")
    assert [m["recipient"] for m in customer_runtime.sender.messages[20:]] == [
        "other@example.com"
    ] * 5
    assert await global_count() == 25


async def test_global_email_budget_still_refuses_many_addresses(customer_runtime, db_session):
    from app.db.customer_models import CustomerRate

    # Hold the clock so the test cannot cross a ten-minute window boundary.
    start = customer_runtime.now()
    customer_runtime.clock = lambda: start
    for host in range(1, 7):
        async with AsyncClient(
            transport=ASGITransport(app=app, client=(f"198.51.100.{host}", 4000)),
            base_url=google_fake.BASE_URL,
        ) as client:
            for number in range(20):
                await start_email(client, f"many{host}-{number}@example.com")
    # Five addresses fill the budget of 100. The sixth address sends nothing.
    assert len(customer_runtime.sender.messages) == 100
    assert {m["recipient"] for m in customer_runtime.sender.messages[80:]} == {
        f"many5-{number}@example.com" for number in range(20)
    }
    window = start // CODE_TTL
    global_key = customer_runtime.mac(f"{window}:global")
    assert await db_session.scalar(
        select(CustomerRate.count).where(CustomerRate.key == global_key)
    ) == 100
    # A full budget adds no rows: one global, five per-IP, and 100 per-address rows.
    assert await db_session.scalar(select(func.count()).select_from(CustomerRate)) == 106
    await db_session.rollback()

    async with AsyncClient(
        transport=ASGITransport(app=app, client=("198.51.100.50", 4000)),
        base_url=google_fake.BASE_URL,
    ) as client:
        # The next window keeps these rows for a request that read the old window late.
        customer_runtime.clock = lambda: (window + 1) * CODE_TTL
        await start_email(client, "next-window@example.com")
        rows = await db_session.scalar(select(func.count()).select_from(CustomerRate))
        assert rows == 106 + 3
        await db_session.rollback()
        # One window later they are deleted. The previous window's 3 rows stay.
        customer_runtime.clock = lambda: (window + 2) * CODE_TTL
        await start_email(client, "later-window@example.com")
        assert await db_session.scalar(select(func.count()).select_from(CustomerRate)) == 6


async def test_link_intent_rejects_session_switch(customer_runtime, google, google_client):
    first = await google_signin(google_client, google)
    started, old_auth = await start_email(google_client, "new-method@example.com", "link")
    old_message = copy.deepcopy(customer_runtime.sender.messages[-1])
    await enroll(google_client, customer_runtime, "other-account@example.com")
    result = await google_client.post(
        BASE + "/email/verify",
        headers=await headers(google_client),
        json={
            "intent_id": started.json()["intent_id"],
            "code": old_message["code"],
        },
    )
    assert result.status_code == 401
    assert (await google_client.get(BASE + "/session")).json()["account_id"] != first.json()[
        "account_id"
    ]


@pytest.mark.parametrize(
    "claims",
    [
        {"aud": "wrong"},
        {"iss": "https://wrong.example"},
        {"email_verified": False},
        {"exp": 1},
        {"nonce": "wrong"},
    ],
)
async def test_bad_google_proof_fails(customer_runtime, google, google_client, claims):
    google.claim_overrides.update(claims)
    result = await google_signin(google_client, google)
    assert result.status_code == 401
    assert result.json() == {"detail": "verification_failed"}


async def test_google_callback_replay_and_wrong_state(customer_runtime, google, google_client):
    params = await start_google(google_client, google)
    before = dict(google_client.cookies)
    result = await google_client.get(
        BASE + "/google/callback", params={"state": "wrong", "code": "fake"}
    )
    assert result.status_code == 401
    result = await google_client.get(
        BASE + "/google/callback", params={"state": params["state"], "code": "fake"}
    )
    assert result.status_code == 200
    async with AsyncClient(
        transport=ASGITransport(app=app), base_url=google_fake.BASE_URL, cookies=before
    ) as replay:
        result = await replay.get(
            BASE + "/google/callback", params={"state": params["state"], "code": "fake"}
        )
        assert result.status_code == 401


async def test_fail_closed_opt_out_legacy_and_bearer_boundaries(
    customer_runtime, google, google_client, monkeypatch
):
    await enroll(google_client, customer_runtime)
    auth = await headers(google_client)
    for token in ("agk.fake.secret", "mbl1.fake", "invalid"):
        rejected = await google_client.get(
            PROFILE, headers={"Authorization": f"Bearer {token}"}
        )
        assert rejected.status_code == 401 or (
            token.startswith("mbl1.")
            and rejected.status_code == 503
            and rejected.json() == {"detail": "mobile_auth_not_configured"}
        )
        assert (
            await google_client.get(BASE + "/session", headers={"Authorization": f"Bearer {token}"})
        ).status_code == 403
    monkeypatch.setattr(customer_settings, "mode", "")
    async with AsyncClient(
        transport=ASGITransport(app=app), base_url=google_fake.BASE_URL,
        cookies=dict(google_client.cookies),
    ) as parallel_browser:
        assert (await parallel_browser.post(BASE + "/logout", headers=auth)).status_code == 204
    signed_out = await google_client.get(PROFILE)
    assert signed_out.status_code == 401
    assert google_client.cookies.get("session") is None
    # Existing host auth still works with customer enrollment disabled.
    await google_fake.sign_in(google_client, google)
    assert (await google_client.get(PROFILE)).status_code == 200


async def test_csrf_and_logout_revocation(customer_runtime, google_client):
    await enroll(google_client, customer_runtime)
    auth = await headers(google_client)
    copied = dict(google_client.cookies)
    rejected = await google_client.patch(PROFILE, json={"timezone": CUSTOMER_TIMEZONE})
    assert rejected.status_code == 403
    assert (
        await google_client.post(
            BASE + "/logout", headers=auth | {"Origin": "https://foreign.example"}
        )
    ).status_code == 403
    assert (await google_client.post(BASE + "/logout", headers=auth)).status_code == 204
    async with AsyncClient(
        transport=ASGITransport(app=app), base_url=google_fake.BASE_URL, cookies=copied
    ) as replay:
        assert (await replay.get(PROFILE)).status_code == 401


async def test_optional_stripe_grants_survive_login_link(
    customer_runtime, google, google_client, monkeypatch, db_session
):
    pytest.importorskip("app.services.checkout")
    from app.db.checkout_models import CheckoutAccount, CheckoutOrder
    from app.routes.checkout import checkout_db
    from app.services.checkout import CatalogItem, MockCheckout
    from app.services.customer_identity import CUSTOMER_OWNER_PREFIX, account_for_owner
    from tests.conftest import override_get_db
    from tests.integration.test_checkout_recipe import SECRET, completed, event, signed

    async def resolver(db, owner_id):
        # The `billing_account` resolver from the stripe-checkout guide.
        binding = await db.get(CheckoutAccount, owner_id)
        if binding:
            return binding.account_id
        if owner_id.startswith(CUSTOMER_OWNER_PREFIX):
            return (await account_for_owner(db, owner_id)).id
        return owner_id

    provider = MockCheckout(
        {"pilot_once": CatalogItem("price_mock_once", "payment", 101, "usd", "pilot_premium")},
        SECRET,
        account_resolver=resolver,
    )
    from app.routes.checkout import checkout_settings

    monkeypatch.setattr(checkout_settings, "mode", "mock")
    monkeypatch.setattr(app.state, "checkout_mock", provider, raising=False)
    monkeypatch.setitem(app.dependency_overrides, checkout_db, override_get_db)
    first = await enroll(google_client, customer_runtime)
    checkout = await google_client.post(
        "/api/billing/checkout",
        json={"item_key": "pilot_once", "request_key": "first"},
        headers=await headers(google_client),
    )
    assert checkout.status_code == 201, checkout.text
    order = await db_session.scalar(select(CheckoutOrder))
    payload = event("checkout.session.completed", completed(order), created=int(time.time()))
    await db_session.rollback()
    body, signature = signed(payload, int(time.time()))
    paid = await google_client.post(
        "/api/billing/webhook", content=body, headers={"Stripe-Signature": signature}
    )
    assert paid.status_code == 200, paid.text
    linked = await google_signin(google_client, google, "link")
    assert linked.status_code == 200 and linked.json() == first.json()
    access = await google_client.get("/api/billing/access")
    assert access.json()["account_id"] == first.json()["account_id"]
    assert access.json()["entitlements"] == ["pilot_premium"]
    # The host user with the same Google account has a separate billing account.
    async with new_browser() as host:
        await google_fake.sign_in(host, google)
        host_checkout = await host.post(
            "/api/billing/checkout",
            json={"item_key": "pilot_once", "request_key": "host-first"},
            headers={
                "X-CSRF-Token": await google_fake.csrf_token(host),
                "Origin": google_fake.BASE_URL,
            },
        )
        assert host_checkout.status_code == 201, host_checkout.text
        host_access = (await host.get("/api/billing/access")).json()
        assert host_access["account_id"] == google_fake.OWNER_ID
        assert host_access["entitlements"] == []
    assert (await google_client.get("/api/billing/access")).json() == access.json()


async def test_host_browser_session_contract_and_logout(customer_runtime, google_client):
    enrolled = await enroll(google_client, customer_runtime)
    session = await google_client.get("/auth/session")
    assert session.status_code == 200
    assert session.json()["user_id"] == enrolled.json()["owner_id"]
    assert session.json()["csrf_token"]
    copied = dict(google_client.cookies)
    logout = await google_client.post(
        "/auth/logout",
        headers={
            "X-CSRF-Token": session.json()["csrf_token"],
            "Origin": google_fake.BASE_URL,
        },
    )
    assert logout.status_code == 204
    async with AsyncClient(
        transport=ASGITransport(app=app), base_url=google_fake.BASE_URL, cookies=copied
    ) as replay:
        assert (await replay.get(PROFILE)).status_code == 401


async def test_host_logout_ends_a_restore_offer(customer_runtime, google_client):
    """The browser holds only the restore cookie, and no session."""
    await enroll(google_client, customer_runtime)
    auth = await headers(google_client)
    asked = await google_client.post(BASE + "/deletion", json={"confirm": True}, headers=auth)
    assert asked.status_code == 200, asked.text
    assert (await enroll(google_client, customer_runtime)).json()["status"] == "pending_deletion"
    auth = await headers(google_client)
    copied = dict(google_client.cookies)
    logout = await google_client.post("/auth/logout", headers=auth)
    assert logout.status_code == 204, logout.text
    async with AsyncClient(
        transport=ASGITransport(app=app), base_url=google_fake.BASE_URL, cookies=copied
    ) as thief:
        assert (await thief.post(BASE + "/restore", json={}, headers=auth)).status_code == 401


async def test_invalid_google_signature_and_delivery_failure(
    customer_runtime, google, google_client, monkeypatch, db_session
):
    google.signing_key = google_fake._new_private_key()
    assert (await google_signin(google_client, google)).status_code == 401

    async def failure(**kwargs):
        raise RuntimeError("synthetic sender failure")

    monkeypatch.setattr(customer_runtime.sender, "send_code", failure)
    started, auth = await start_email(google_client, "failure@example.com")
    assert started.status_code == 202
    intent = await db_session.get(CustomerIntent, started.json()["intent_id"])
    assert intent.consumed


async def test_untrusted_email_and_code_text_fail_generically(customer_runtime, google_client):
    start, auth = await start_email(google_client, "null\x00@example.com")
    assert start.status_code == 202 and customer_runtime.sender.messages == []
    start, auth = await start_email(google_client)
    result = await google_client.post(
        BASE + "/email/verify",
        headers=auth,
        json={
            "intent_id": start.json()["intent_id"],
            "code": "not digits",
        },
    )
    assert result.status_code == 401


async def test_cached_google_without_auth_time_signs_in_and_can_add_an_email(
    customer_runtime, google, google_client
):
    google.claim_overrides.pop("auth_time")
    signed_in = await google_signin(google_client, google)
    assert signed_in.status_code == 200, signed_in.text
    # Google sends no `auth_time`, so the time of this sign-in counts.
    started = await google_client.post(
        BASE + "/email/start",
        headers=await headers(google_client),
        json={"email": "new-method@example.com", "purpose": "link"},
    )
    assert started.status_code == 202, started.text
    assert [m["recipient"] for m in customer_runtime.sender.messages] == ["new-method@example.com"]


def sandbox(runtime, monkeypatch):
    runtime.mode = "sandbox"
    runtime.allowed_email = google_fake.OWNER_EMAIL
    runtime.allowed_google_subject = google_fake.OWNER_SUB
    monkeypatch.setattr(customer_settings, "mode", "sandbox")
    monkeypatch.setitem(app.state._state, "customer_email_admission", lambda request: True)


@pytest.mark.parametrize(
    "claims",
    [
        {"sub": "foreign-sub", "email": google_fake.OWNER_EMAIL},
        {"sub": google_fake.OWNER_SUB, "email": "unapproved@example.com"},
    ],
)
async def test_sandbox_rejects_email_before_send_and_google_before_account_mutation(
    customer_runtime, google, google_client, db_session, monkeypatch, claims
):
    sandbox(customer_runtime, monkeypatch)
    started, _ = await start_email(google_client, "unapproved@example.com")
    assert started.status_code == 202
    assert customer_runtime.sender.messages == []
    google.claim_overrides.update(claims)
    refused = await google_signin(google_client, google)
    assert refused.status_code == 401
    assert await db_session.scalar(select(func.count()).select_from(PersonalAccount)) == 0
    assert await db_session.scalar(select(func.count()).select_from(CustomerIdentity)) == 0
    assert await db_session.scalar(select(func.count()).select_from(CustomerSession)) == 0


async def test_registration_callback_only_after_first_commit(customer_runtime, google_client):
    from tests.conftest import TestSessionLocal

    events = []

    async def registered(event):
        async with TestSessionLocal() as db:
            assert await db.get(PersonalAccount, event.account_id) is not None
            assert await db.scalar(select(func.count()).select_from(CustomerSession)) == 1
        events.append(event)

    customer_runtime.on_registered = registered
    first = await enroll(google_client, customer_runtime)
    assert first.status_code == 200
    assert len(events) == 1
    assert events[0].account_id == first.json()["account_id"]
    assert events[0].owner_id == first.json()["owner_id"]
    assert events[0].event_id and events[0].recipient_ref and events[0].verified_at
    assert (await enroll(google_client, customer_runtime)).status_code == 200
    assert len(events) == 1


@pytest.mark.parametrize("asynchronous", [False, True])
async def test_host_email_admission_precedes_sends_and_rate_counters(
    customer_runtime, google_client, db_session, monkeypatch, asynchronous
):
    from app.db.customer_models import CustomerRate

    seen = []

    def guard(request):
        seen.append(request.url.path)
        return False

    async def async_guard(request):
        return guard(request)

    monkeypatch.setitem(
        app.state._state, "customer_email_admission", async_guard if asynchronous else guard
    )
    response, _ = await start_email(google_client)
    assert response.status_code == 202
    assert seen == [BASE + "/email/start"]
    assert customer_runtime.sender.messages == []
    assert await db_session.scalar(select(func.count()).select_from(CustomerRate)) == 0
    assert await db_session.scalar(select(func.count()).select_from(CustomerIntent)) == 0


async def test_a_fresh_google_sign_in_adds_an_email(customer_runtime, google, google_client):
    first = await google_signin(google_client, google)
    assert first.status_code == 200
    started, auth = await start_email(google_client, "new@example.com", "link")
    # One code, to the new address. Google's contact address gets nothing and proves nothing.
    (message,) = customer_runtime.sender.messages
    assert message["recipient"] == "new@example.com"
    body = {"intent_id": started.json()["intent_id"], "code": message["code"]}
    linked = await google_client.post(BASE + "/email/verify", headers=auth, json=body)
    assert linked.status_code == 200 and linked.json() == first.json()
    async with new_browser() as other:
        assert (await enroll(other, customer_runtime)).json() == first.json()


async def test_an_old_google_sign_in_adds_no_email(customer_runtime, google, google_client):
    now = int(time.time())
    customer_runtime.clock = lambda: now
    assert (await google_signin(google_client, google)).status_code == 200
    started, auth = await start_email(google_client, "new@example.com", "link")
    code = customer_runtime.sender.messages[-1]["code"]
    now += customer_runtime.fresh_seconds + 1
    late = await google_client.post(
        BASE + "/email/verify", headers=auth,
        json={"intent_id": started.json()["intent_id"], "code": code},
    )
    assert late.status_code == 401
    # The reply is the same for every address, also one that is not valid.
    for email in ("new@example.com", "not-an-email"):
        refused = await google_client.post(
            BASE + "/email/start", headers=auth, json={"email": email, "purpose": "link"}
        )
        assert (refused.status_code, refused.json()) == (403, {"detail": "owner_proof_required"})
    assert len(customer_runtime.sender.messages) == 1


async def test_an_open_link_keeps_its_own_owner_proof(customer_runtime, google, google_client):
    """Each link records its own owner proof. Sign-ins in another browser do not end it.

    The account has one email, so a second open email link fails at its finish.
    """
    first = await google_signin(google_client, google)
    open_link, auth = await start_email(google_client, "second@example.com", "link")
    open_code = customer_runtime.sender.messages[-1]["code"]
    async with new_browser() as other:
        assert (await google_signin(other, google)).status_code == 200
        assert (await google_signin(other, google, "reauth")).status_code == 200
        other_link, other_auth = await start_email(other, "first@example.com", "link")
        other_code = customer_runtime.sender.messages[-1]["code"]
        done = await google_client.post(
            BASE + "/email/verify", headers=auth,
            json={"intent_id": open_link.json()["intent_id"], "code": open_code},
        )
        assert done.status_code == 200 and done.json() == first.json()
        late = await other.post(
            BASE + "/email/verify", headers=other_auth,
            json={"intent_id": other_link.json()["intent_id"], "code": other_code},
        )
        assert (late.status_code, late.json()) == (409, {"detail": "method_already_linked"})
    # Each link sent one code, to its own new address.
    assert [m["recipient"] for m in customer_runtime.sender.messages] == [
        "second@example.com", "first@example.com",
    ]


async def test_a_link_code_is_bound_to_its_browser_and_intent(
    customer_runtime, google, google_client
):
    await google_signin(google_client, google)
    started, auth = await start_email(google_client, "added@example.com", "link")
    intent_id = started.json()["intent_id"]
    method = customer_runtime.sender.messages[-1]
    # One code for the link, to the new address. No code goes to the account's own email.
    assert (method["recipient"], method["intent_id"]) == ("added@example.com", intent_id)
    async with new_browser() as other:
        rejected = await other.post(
            BASE + "/email/verify",
            headers=await headers(other),
            json={"intent_id": intent_id, "code": method["code"]},
        )
        assert rejected.status_code == 401
    second, _ = await start_email(google_client, "another@example.com", "link")
    rejected = await google_client.post(
        BASE + "/email/verify",
        headers=auth,
        json={"intent_id": second.json()["intent_id"], "code": method["code"]},
    )
    assert rejected.status_code == 401
    verified = await google_client.post(
        BASE + "/email/verify", headers=auth, json={"intent_id": intent_id, "code": method["code"]}
    )
    assert verified.status_code == 200


async def test_sandbox_google_first_adds_the_approved_inbox_with_one_code(
    customer_runtime, google, google_client, monkeypatch
):
    sandbox(customer_runtime, monkeypatch)
    google.claim_overrides.pop("auth_time")
    first = await google_signin(google_client, google)
    assert first.status_code == 200
    # Another address gets the generic reply and no code.
    await start_email(google_client, "alternate@example.com", "link")
    assert customer_runtime.sender.messages == []
    linked = await enroll(google_client, customer_runtime, google_fake.OWNER_EMAIL, "link")
    assert linked.json() == first.json()
    assert [m["recipient"] for m in customer_runtime.sender.messages] == [google_fake.OWNER_EMAIL]


async def test_a_google_link_needs_a_fresh_sign_in(customer_runtime, google, google_client):
    now = int(time.time())
    customer_runtime.clock = lambda: now
    first = await enroll(google_client, customer_runtime)
    now += customer_runtime.fresh_seconds + 1
    refused = await google_client.post(
        BASE + "/google/start", headers=await headers(google_client), json={"purpose": "link"}
    )
    assert (refused.status_code, refused.json()) == (403, {"detail": "owner_proof_required"})
    # A new email-code sign-in is the owner proof. No other code is needed.
    assert (await enroll(google_client, customer_runtime)).json() == first.json()
    linked = await google_signin(google_client, google, "link")
    assert linked.status_code == 200 and linked.json() == first.json()


async def test_a_refused_google_callback_returns_to_a_page_with_a_message(
    customer_runtime, google, google_client, caplog
):
    """A browser flow never ends on a raw JSON page."""
    customer_runtime.success_path = "/home"
    google.claim_overrides["email_verified"] = False
    refused = await google_signin(google_client, google)
    assert (refused.status_code, refused.headers["location"]) == (
        303, "/login?error=signin_failed",
    )
    # A state that is no intent of this browser goes to the login screen too.
    wrong = await google_client.get(
        BASE + "/google/callback", params={"state": "0" * 36, "code": "fake"}
    )
    assert (wrong.status_code, wrong.headers["location"]) == (303, "/login?error=signin_failed")
    # A refused link or reauthentication returns to the account screen.
    google.claim_overrides["email_verified"] = True
    await enroll(google_client, customer_runtime)
    google.claim_overrides["email_verified"] = False
    for purpose in ("link", "reauth"):
        refused = await google_signin(google_client, google, purpose)
        assert (refused.status_code, refused.headers["location"]) == (
            303, "/account?error=signin_failed",
        )
    assert "customer_callback_refused method=google reason=proof_refused" in caplog.text
    assert "new@example.com" not in caplog.text


async def test_a_refusal_without_an_intent_of_this_browser_logs_at_info(
    customer_runtime, google, google_client, caplog
):
    """A stray or replayed callback logs at info. A refusal of this browser's intent warns."""
    caplog.set_level("INFO", logger="app.customer_methods.flow")
    customer_runtime.success_path = "/home"
    for state in ("not-an-intent", "0" * 36):
        await google_client.get(BASE + "/google/callback", params={"state": state, "code": "fake"})
    google.claim_overrides["email_verified"] = False
    await google_signin(google_client, google)
    levels = [
        (record.levelname, record.getMessage().split(" ")[2])
        for record in caplog.records
        if record.getMessage().startswith("customer_callback_refused")
    ]
    assert levels == [
        ("INFO", "reason=bad_state"),
        ("INFO", "reason=intent_refused"),
        ("WARNING", "reason=proof_refused"),
    ]


async def test_a_google_account_of_another_customer_returns_to_the_account_screen(
    customer_runtime, google, google_client
):
    customer_runtime.success_path = "/home"
    async with new_browser() as other:
        assert (await google_signin(other, google)).status_code == 303
    await enroll(google_client, customer_runtime)
    refused = await google_signin(google_client, google, "link")
    assert (refused.status_code, refused.headers["location"]) == (
        303, "/account?error=signin_failed",
    )


async def test_denied_google_step_up_and_missing_sandbox_guard_do_not_mutate_rates(
    customer_runtime, google, google_client, db_session, monkeypatch
):
    from app.db.customer_models import CustomerRate

    await enroll(google_client, customer_runtime)
    before = (await db_session.scalars(select(CustomerRate.count))).all()
    await db_session.rollback()
    monkeypatch.setitem(app.state._state, "customer_email_admission", lambda request: False)
    rejected = await google_client.post(
        BASE + "/google/start", headers=await headers(google_client), json={"purpose": "link"}
    )
    assert rejected.status_code == 401
    assert (await db_session.scalars(select(CustomerRate.count))).all() == before
    await db_session.rollback()
    sandbox(customer_runtime, monkeypatch)
    monkeypatch.setitem(app.state._state, "customer_email_admission", None)
    # Start a separate unauthenticated browser: no hidden session dependency on admission.
    async with AsyncClient(
        transport=ASGITransport(app=app), base_url=google_fake.BASE_URL
    ) as other:
        started, _ = await start_email(other, google_fake.OWNER_EMAIL)
        assert started.status_code == 202
    assert len(customer_runtime.sender.messages) == 1
    assert (await db_session.scalars(select(CustomerRate.count))).all() == before


async def test_google_registration_callback_replay_returning_and_link_emit_no_duplicate(
    customer_runtime, google, google_client
):
    events = []

    async def registered(event):
        events.append(event)

    customer_runtime.on_registered = registered
    params = await start_google(google_client, google)
    cookies = dict(google_client.cookies)
    result = await google_client.get(
        BASE + "/google/callback", params={"state": params["state"], "code": "fake"}
    )
    assert result.status_code == 200 and len(events) == 1
    assert events[0].account_id == result.json()["account_id"]
    async with AsyncClient(
        transport=ASGITransport(app=app), base_url=google_fake.BASE_URL, cookies=cookies
    ) as replay:
        result = await replay.get(
            BASE + "/google/callback", params={"state": params["state"], "code": "fake"}
        )
        assert result.status_code == 401
    assert (await google_signin(google_client, google)).status_code == 200
    assert len(events) == 1
    await enroll(google_client, customer_runtime)
    assert len(events) == 2
    google.claim_overrides["sub"] = "unused-link-sub"
    assert (await google_signin(google_client, google, "link")).status_code == 200
    assert len(events) == 2


async def test_callback_failure_keeps_committed_receipt_and_login(
    customer_runtime, google_client, db_session
):
    from app.db.customer_models import CustomerRegistration

    events = []

    async def fail(event):
        events.append(event)
        raise RuntimeError("host failed")

    customer_runtime.on_registered = fail
    assert (await enroll(google_client, customer_runtime)).status_code == 200
    receipt = await db_session.scalar(select(CustomerRegistration))
    assert receipt.event_id == events[0].event_id
    assert receipt.recipient_ref == events[0].recipient_ref
    assert receipt.recipient_email == "new@example.com"
    assert (await google_client.get(PROFILE)).status_code == 200
    assert (await enroll(google_client, customer_runtime)).status_code == 200
    assert len(events) == 1


@pytest.mark.parametrize("missing", ["allowed_email", "allowed_google_subject"])
async def test_missing_sandbox_configuration_is_disabled(
    customer_runtime, google_client, monkeypatch, missing
):
    sandbox(customer_runtime, monkeypatch)
    setattr(customer_runtime, missing, None)
    assert (await google_client.get(BASE + "/session")).status_code == 503
    assert customer_runtime.sender.messages == []


async def test_callback_redirect_is_host_owned_local_path(customer_runtime, google, google_client):
    customer_runtime.success_path = "/account"
    result = await google_signin(google_client, google)
    assert result.status_code == 303
    assert result.headers["location"] == "/account"
    for path in (
        "//foreign.example",
        "https://foreign.example",
        "/%2f%2fforeign",
        "/\\foreign",
        "/?next=foreign",
    ):
        customer_runtime.success_path = path
        with pytest.raises(ValueError):
            customer_runtime.validate()


@pytest.mark.parametrize(
    "missing",
    ("mode", "origin", "customer_auth_pepper", "allowed_email", "allowed_google_subject",
     "google_client_id", "google_client_secret"),
)
def test_live_factory_rejects_missing_settings_before_transport(
    configured, monkeypatch, missing,
):
    config = CustomerSettings(
        mode="sandbox",
        origin="https://fixture.example",
        customer_auth_pepper="synthetic-factory-pepper-only-32-bytes",
        allowed_email=google_fake.OWNER_EMAIL,
        allowed_google_subject=google_fake.OWNER_SUB,
    )
    monkeypatch.setattr("app.services.customer_identity.customer_settings", config)
    if missing.startswith("google_"):
        monkeypatch.setattr(auth_settings, missing, "")
    elif missing == "customer_auth_pepper":
        monkeypatch.setattr(config, missing, type(config.customer_auth_pepper)(""))
    else:
        monkeypatch.setattr(config, missing, "")
    with pytest.raises(ValueError):
        CustomerRuntime.from_config(sender=RecordingEmailSender())


async def test_host_google_user_first_customer_sign_in_registers_once(
    customer_runtime, google, google_client, db_session
):
    """A host user who first signs in as a customer gets a new customer account."""
    events = []

    async def registered(event):
        events.append(event)

    customer_runtime.on_registered = registered
    db_session.add(UserProfile(user_id=google_fake.OWNER_ID))
    await db_session.commit()
    first = await google_signin(google_client, google)
    assert first.status_code == 200
    assert [event.owner_id for event in events] == [first.json()["owner_id"]]
    assert events[0].owner_id.startswith("customer:")
    assert (await google_signin(google_client, google)).json() == first.json()
    assert len(events) == 1


UPGRADE_REQUIRED = (401, {"detail": "customer_account_upgrade_required"})


async def make_legacy(db_session, account_id):
    """Give an account the host owner ID, as a Google-first account had before 0.6.0."""
    await db_session.execute(
        update(PersonalAccount)
        .where(PersonalAccount.id == account_id)
        .values(owner_id=google_fake.OWNER_ID)
    )
    await db_session.commit()


async def row_counts(db_session):
    db_session.expire_all()
    return [
        await db_session.scalar(select(func.count()).select_from(model))
        for model in (PersonalAccount, CustomerIdentity, CustomerSession)
    ]


def new_browser():
    return AsyncClient(transport=ASGITransport(app=app), base_url=google_fake.BASE_URL)


async def test_account_from_before_disjoint_ids_is_refused_with_a_clear_error(
    customer_runtime, google_client, db_session
):
    """A pre-0.6.0 session with a host owner ID reaches no route."""
    await seed_operator_profile(db_session)
    enrolled = await enroll(google_client, customer_runtime)
    # Take the write headers while the session is valid: the session route
    # clears an old session, and the write must carry the old cookie.
    auth = await headers(google_client)
    await make_legacy(db_session, enrolled.json()["account_id"])
    refused = await google_client.get(PROFILE)
    assert (refused.status_code, refused.json()) == UPGRADE_REQUIRED
    written = await google_client.patch(PROFILE, json={"timezone": CUSTOMER_TIMEZONE}, headers=auth)
    assert (written.status_code, written.json()) == UPGRADE_REQUIRED
    # The session route clears the old session and offers a new sign-in.
    session = await google_client.get(BASE + "/session")
    assert session.status_code == 200 and session.json()["account_id"] is None
    await assert_operator_profile_unchanged(db_session)


async def test_old_account_cannot_sign_in_again_by_email(
    customer_runtime, google_client, db_session
):
    await seed_operator_profile(db_session)
    enrolled = await enroll(google_client, customer_runtime, google_fake.OWNER_EMAIL)
    await make_legacy(db_session, enrolled.json()["account_id"])
    before = await row_counts(db_session)
    async with new_browser() as browser:
        again = await enroll(browser, customer_runtime, google_fake.OWNER_EMAIL)
        assert (again.status_code, again.json()) == UPGRADE_REQUIRED
        assert (await browser.get(BASE + "/session")).json()["account_id"] is None
    assert await row_counts(db_session) == before
    await assert_operator_profile_unchanged(db_session)


async def test_old_account_cannot_sign_in_again_by_google(
    customer_runtime, google, google_client, db_session
):
    await seed_operator_profile(db_session)
    first = await google_signin(google_client, google)
    await make_legacy(db_session, first.json()["account_id"])
    before = await row_counts(db_session)
    async with new_browser() as browser:
        again = await google_signin(browser, google)
        assert (again.status_code, again.json()) == UPGRADE_REQUIRED
        assert (await browser.get(BASE + "/session")).json()["account_id"] is None
    # A browser flow returns to the login screen with a message, not to a JSON page.
    customer_runtime.success_path = "/home"
    async with new_browser() as browser:
        again = await google_signin(browser, google)
        assert (again.status_code, again.headers["location"]) == (
            303, "/login?error=signin_failed",
        )
        assert (await browser.get(BASE + "/session")).json()["account_id"] is None
    assert await row_counts(db_session) == before


@pytest.mark.parametrize("kind", ["email", "google"])
async def test_host_session_cannot_link_to_an_old_account(
    customer_runtime, google, google_client, db_session, monkeypatch, kind
):
    """The host session keeps working, and the old account gains no method.

    A host session proves no customer, so the link start stops before it reads the account.
    """
    sandbox(customer_runtime, monkeypatch)
    await seed_operator_profile(db_session)
    async with new_browser() as customer_browser:
        first = await google_signin(customer_browser, google)
    await make_legacy(db_session, first.json()["account_id"])
    before = await row_counts(db_session)
    await google_fake.sign_in(google_client, google)
    auth = await headers(google_client)
    if kind == "email":
        body = {"email": google_fake.OWNER_EMAIL, "purpose": "link"}
        started = await google_client.post(BASE + "/email/start", json=body, headers=auth)
    else:
        started = await google_client.post(
            BASE + "/google/start", json={"purpose": "link"}, headers=auth
        )
    assert (started.status_code, started.json()) == (403, {"detail": "owner_proof_required"})
    assert await row_counts(db_session) == before
    # A reauthentication, which would give the owner proof, reads the account and is refused.
    reauth = await google_client.post(
        BASE + "/google/start", json={"purpose": "reauth"}, headers=auth
    )
    assert (reauth.status_code, reauth.json()) == UPGRADE_REQUIRED
    assert await row_counts(db_session) == before
    session = await google_client.get("/auth/session")
    assert session.status_code == 200 and session.json()["auth_method"] == "session"
    await assert_profile(google_client, google_fake.OWNER_ID, OPERATOR_TIMEZONE)


async def test_account_for_owner_never_returns_a_host_owner_account(
    customer_runtime, google, google_client, db_session
):
    from app.services.customer_identity import AccountUpgradeRequired, account_for_owner

    with pytest.raises(LookupError):
        await account_for_owner(db_session, google_fake.OWNER_ID)
    with pytest.raises(LookupError):
        await account_for_owner(db_session, "admin:1")
    with pytest.raises(LookupError):
        await account_for_owner(db_session, "google:", email=google_fake.OWNER_EMAIL)
    created = await account_for_owner(
        db_session, google_fake.OWNER_ID, email=google_fake.OWNER_EMAIL
    )
    assert created.owner_id == "customer:" + created.id
    await db_session.commit()
    assert (await account_for_owner(db_session, google_fake.OWNER_ID)).id == created.id
    assert (await account_for_owner(db_session, created.owner_id)).id == created.id
    # Customer Google sign-in with the same Google account reaches the same account.
    assert (await google_signin(google_client, google)).json()["account_id"] == created.id
    await make_legacy(db_session, created.id)
    with pytest.raises(AccountUpgradeRequired):
        await account_for_owner(db_session, google_fake.OWNER_ID)


async def test_account_that_a_host_session_created_is_no_registration(
    customer_runtime, google, google_client, db_session
):
    """A later first customer sign-in to that account is a returning login."""
    from app.services.customer_identity import account_for_owner

    events = []

    async def registered(event):
        events.append(event)

    customer_runtime.on_registered = registered
    created = await account_for_owner(
        db_session, google_fake.OWNER_ID, email=google_fake.OWNER_EMAIL
    )
    await db_session.commit()
    signed_in = await google_signin(google_client, google)
    assert signed_in.json()["account_id"] == created.id
    assert events == []


async def test_refused_link_start_from_a_host_session_creates_no_account(
    customer_runtime, google, google_client, db_session, monkeypatch
):
    await google_fake.sign_in(google_client, google)
    # A host session is no customer sign-in, so it has no owner proof.
    refused = (403, {"detail": "owner_proof_required"})
    body = {"email": "added@example.com", "purpose": "link"}
    started = await google_client.post(
        BASE + "/email/start", json=body, headers=await headers(google_client)
    )
    assert (started.status_code, started.json()) == refused
    assert await row_counts(db_session) == [0, 0, 0]
    # The same refusal for a Google link start.
    started = await google_client.post(
        BASE + "/google/start", json={"purpose": "link"}, headers=await headers(google_client)
    )
    assert (started.status_code, started.json()) == refused
    assert await row_counts(db_session) == [0, 0, 0]
    # Sandbox mode: every address gets the same refusal, also an invalid or unapproved one.
    sandbox(customer_runtime, monkeypatch)
    for email in ["not-an-email", "someone-else@example.com", google_fake.OWNER_EMAIL]:
        body = {"email": email, "purpose": "link"}
        started = await google_client.post(
            BASE + "/email/start", json=body, headers=await headers(google_client)
        )
        assert (started.status_code, started.json()) == refused
    assert await row_counts(db_session) == [0, 0, 0]
    assert customer_runtime.sender.messages == []


async def test_start_keeps_every_rate_row_in_one_window(
    customer_runtime, google, google_client, db_session, monkeypatch
):
    """A start that crosses a window boundary must lock no row in the new window.

    Otherwise, after it creates the identity, it could wait for a rate row that
    another start for the same user holds, while that start waits for the identity.
    """
    from app.db.customer_models import CustomerRate
    from app.customer_methods import flow

    sandbox(customer_runtime, monkeypatch)
    await google_fake.sign_in(google_client, google)
    window = 1_000_000
    customer_runtime.clock = lambda: window * CODE_TTL - 1
    create_target = flow.target_for

    async def target_then_cross_boundary(*args, **kwargs):
        target = await create_target(*args, **kwargs)
        customer_runtime.clock = lambda: window * CODE_TTL + 1
        return target

    monkeypatch.setattr(flow, "target_for", target_then_cross_boundary)
    # A reauthentication from the host session creates the customer account in the start.
    started = await google_client.post(
        BASE + "/google/start", json={"purpose": "reauth"}, headers=await headers(google_client)
    )
    assert started.status_code == 200, started.text
    expiries = set((await db_session.scalars(select(CustomerRate.expires_at))).all())
    assert expiries == {window * CODE_TTL}


@pytest.mark.parametrize("purpose", ["link", "reauth"])
async def test_link_start_with_no_session_gets_one_reply_for_every_address(
    customer_runtime, db_session, monkeypatch, purpose
):
    """The reply must not show which address the sandbox approves."""
    sandbox(customer_runtime, monkeypatch)
    async with new_browser() as browser:
        replies = set()
        for email in [google_fake.OWNER_EMAIL, "someone-else@example.com", "not-an-email"]:
            started = await browser.post(
                BASE + "/email/start",
                json={"email": email, "purpose": purpose},
                headers=await headers(browser),
            )
            replies.add((started.status_code, started.json()["detail"]))
    assert replies == {(401, "not_authenticated")}
    assert await row_counts(db_session) == [0, 0, 0]


async def test_customer_reauth_proves_an_attached_method_and_rotates_the_session(
    customer_runtime, google, google_client, db_session
):
    first = await enroll(google_client, customer_runtime)
    assert (await google_signin(google_client, google, "link")).json() == first.json()
    token_before = (await db_session.scalars(select(CustomerSession.token_hash))).all()
    reauth = await google_signin(google_client, google, "reauth")
    assert reauth.status_code == 200 and reauth.json() == first.json()
    db_session.expire_all()
    live = (
        await db_session.scalars(
            select(CustomerSession.token_hash).where(CustomerSession.revoked.is_(False))
        )
    ).all()
    assert len(live) == 1 and live[0] not in token_before


async def test_reauth_with_a_method_the_account_lacks_is_refused(
    customer_runtime, google, google_client, db_session
):
    first = await google_signin(google_client, google)
    before = await row_counts(db_session)
    refused = await enroll(google_client, customer_runtime, "other@example.com", "reauth")
    assert refused.status_code == 401
    assert await row_counts(db_session) == before
    session = await google_client.get(BASE + "/session")
    assert session.json()["account_id"] == first.json()["account_id"]


async def test_host_session_reauth_opens_a_separate_customer_account(
    customer_runtime, google, google_client, db_session
):
    """The operator gets a `customer:` account bound to their Google identity, with no data."""
    events = []

    async def registered(event):
        events.append(event)

    customer_runtime.on_registered = registered
    await seed_operator_profile(db_session)
    await google_fake.sign_in(google_client, google)
    reauth = await google_signin(google_client, google, "reauth")
    assert reauth.status_code == 200, reauth.text
    assert reauth.json()["owner_id"] == "customer:" + reauth.json()["account_id"]
    await assert_customer_profile_isolated(google_client, reauth.json()["owner_id"])
    await assert_operator_profile_unchanged(db_session)
    assert events == []
    async with new_browser() as browser:
        assert (await google_signin(browser, google)).json() == reauth.json()


@pytest.mark.parametrize("expired", [True, False])
async def test_stale_session_recovers_at_sign_in_bootstrap(
    customer_runtime, google_client, db_session, expired,
):
    await enroll(google_client, customer_runtime)
    stale_csrf = (await headers(google_client))["X-CSRF-Token"]
    session = await db_session.scalar(select(CustomerSession))
    if expired:
        session.expires_at = customer_runtime.now() - 1
    else:
        session.revoked = True
    await db_session.commit()

    recovery = await google_client.get(BASE + "/session")
    assert recovery.status_code == 200
    assert recovery.json()["account_id"] is None
    assert recovery.json()["csrf_token"] != stale_csrf
    started, _ = await start_email(google_client, "customer@example.com")
    assert started.status_code == 202
    google_start = await google_client.post(
        BASE + "/google/start", headers=await headers(google_client), json={"purpose": "signin"}
    )
    assert google_start.status_code == 200


async def test_the_owner_code_route_is_gone(customer_runtime, google, google_client):
    """0.9.0-pilot removed the emailed owner code. A session proof replaces it."""
    assert (await google_signin(google_client, google)).status_code == 200
    started, request_headers = await start_email(google_client, "another@example.com", "link")
    intent = started.json()["intent_id"]
    gone = await google_client.post(
        BASE + "/link/verify",
        headers=request_headers,
        json={"intent_id": intent, "code": customer_runtime.sender.messages[-1]["code"]},
    )
    # A built web app can answer an unknown POST with 404 or 405.
    assert gone.status_code in {404, 405}
    assert not any(m["intent_id"].endswith(":owner") for m in customer_runtime.sender.messages)

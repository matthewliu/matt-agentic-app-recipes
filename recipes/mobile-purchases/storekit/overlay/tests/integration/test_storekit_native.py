"""StoreKit purchases use the Bootstrap native sign-in, and only the phone app may buy.

These tests use the real native sign-in, the real NATIVE_APP_OPERATIONS
opt-in, real agent keys, and the routes as app/main.py mounts them. One
person's credential cannot read or change another person's purchase account.
"""

import base64
import hashlib
import json
from datetime import UTC, datetime, timedelta
from uuid import UUID

import jwt
import pytest
from cryptography import x509
from cryptography.hazmat.primitives import hashes, serialization
from cryptography.hazmat.primitives.asymmetric import ec
from cryptography.x509.oid import NameOID
from httpx import ASGITransport, AsyncClient

from app.auth import mobile
from app.auth.middleware import ACTOR_SUB_HEADER, CSRF_HEADER, allowed_emails
from app.config import auth_settings
from app.main import app
from app.routes import mobile_account, storekit_purchases
from app.services.storekit import DatabasePurchaseGateway, XcodeTransactionVerifier
from app.services.storekit_config import StoreKitOffer, storekit_settings
from tests import google_fake
from tests.conftest import TestSessionLocal

VERIFIER = "verifiercanary" * 4
CHALLENGE = (
    base64.urlsafe_b64encode(hashlib.sha256(VERIFIER.encode("ascii")).digest())
    .decode("ascii").rstrip("=")
)
OTHER_EMAIL = "friend@example.com"
OTHER_ID = "google:9876543210"
ACCOUNT_URL = "/api/mobile/account"


@pytest.fixture
def enabled(monkeypatch, configured):
    monkeypatch.setattr(storekit_settings, "bundle_id", "com.example.fixture")
    monkeypatch.setattr(storekit_settings, "allowed_environments", ["Xcode"])
    monkeypatch.setattr(storekit_settings, "offers", [StoreKitOffer(
        offer_id="pilot_monthly", product_id="fixture.pilot.monthly", feature_key="pilot_premium",
    )])
    # The test database, in place of the app's engine. Starlette's State does
    # not survive monkeypatch's undo, so restore it by hand.
    original = app.state.storekit_purchases
    app.state.storekit_purchases = storekit_purchases.PurchaseService(
        DatabasePurchaseGateway(
            TestSessionLocal, storekit_settings, XcodeTransactionVerifier(storekit_settings),
        ),
        authenticate=mobile_account.purchase_authenticator(TestSessionLocal),
        account_for_owner=mobile_account.purchase_account_resolver(TestSessionLocal),
        clock=lambda: datetime.now(UTC),
    )
    yield
    app.state.storekit_purchases = original


@pytest.fixture
async def client():
    async with AsyncClient(transport=ASGITransport(app=app), base_url=google_fake.BASE_URL) as c:
        yield c


async def native_token(actor: str, email: str) -> str:
    kind = getattr(mobile, "SUBJECT_GOOGLE", None)
    subject = {"subject_kind": kind} if kind is not None else {}
    async with TestSessionLocal() as db:
        code = await mobile.issue_code(db, challenge=CHALLENGE, actor=actor, email=email, **subject)
        return await mobile.exchange_code(
            db, code=code, verifier=VERIFIER, allowed_emails=allowed_emails()
        )


def bearer(token: str) -> dict:
    return {"Authorization": f"Bearer {token}"}


def purchase_urls(account_id: str):
    """Each purchase route as (method, url, body)."""
    base = f"/api/mobile-purchases/{account_id}"
    return (
        ("GET", f"{base}/status", None),
        ("POST", f"{base}/subscribe", {"offer_id": "pilot_monthly", "signed_transaction": "x"}),
        ("POST", f"{base}/restore", {"signed_transactions": []}),
    )


@pytest.fixture
def signer(enabled, monkeypatch, tmp_path):
    """Sign StoreKit transactions with a throwaway key whose certificate the app pins."""
    key = ec.generate_private_key(ec.SECP256R1())
    now = datetime.now(UTC).replace(microsecond=0) - timedelta(seconds=10)
    name = x509.Name([x509.NameAttribute(NameOID.COMMON_NAME, "Throwaway StoreKit Test")])
    cert = (x509.CertificateBuilder().subject_name(name).issuer_name(name)
            .public_key(key.public_key()).serial_number(x509.random_serial_number())
            .not_valid_before(now - timedelta(days=1)).not_valid_after(now + timedelta(days=1))
            .sign(key, hashes.SHA256()))
    der = cert.public_bytes(serialization.Encoding.DER)
    path = tmp_path / "xcode-local.cer"
    path.write_bytes(der)
    monkeypatch.setattr(storekit_settings, "xcode_certificate", str(path))

    def sign(app_account_token: str) -> str:
        return jwt.encode({
            "transactionId": "transaction-a", "originalTransactionId": "original-a",
            "bundleId": storekit_settings.bundle_id,
            "productId": storekit_settings.offers[0].product_id,
            "environment": "Xcode", "appAccountToken": app_account_token,
            "signedDate": int(now.timestamp() * 1000),
            "expiresDate": int((now + timedelta(days=30)).timestamp() * 1000),
        }, key, algorithm="ES256", headers={"x5c": [base64.b64encode(der).decode()]})

    return sign


async def test_handlers_are_opted_in_by_name():
    for handler in (
        "app.routes.mobile_account:account",
        "app.routes.storekit_purchases:status",
        "app.routes.storekit_purchases:subscribe",
        "app.routes.storekit_purchases:restore",
    ):
        assert handler in mobile.NATIVE_APP_OPERATIONS


async def test_native_account_is_stable_and_private(enabled, client):
    owner = await native_token(google_fake.OWNER_ID, google_fake.OWNER_EMAIL)
    friend = await native_token(OTHER_ID, OTHER_EMAIL)

    first = await client.get(ACCOUNT_URL, headers=bearer(owner))
    assert first.status_code == 200, first.text
    assert first.headers["cache-control"] == "no-store"
    body = first.json()
    assert body["owner_id"] == google_fake.OWNER_ID
    UUID(body["app_account_token"])
    assert body["offers"][0]["offer_id"] == "pilot_monthly"
    assert (await client.get(ACCOUNT_URL, headers=bearer(owner))).json() == body

    other = (await client.get(ACCOUNT_URL, headers=bearer(friend))).json()
    assert other["account_id"] != body["account_id"]
    assert other["app_account_token"] != body["app_account_token"]

    own = f"/api/mobile-purchases/{body['account_id']}/status"
    reply = await client.get(own, headers=bearer(owner))
    assert reply.status_code == 200, reply.text
    assert reply.json()["has_access"] is False
    assert reply.headers["cache-control"] == "no-store"

    # The friend's credential cannot read or change the owner's purchases.
    assert (await client.get(own, headers=bearer(friend))).status_code == 403
    for path, payload in (
        ("subscribe", {"offer_id": "pilot_monthly", "signed_transaction": "x"}),
        ("restore", {"signed_transactions": []}),
    ):
        url = f"/api/mobile-purchases/{body['account_id']}/{path}"
        assert (await client.post(url, headers=bearer(friend), json=payload)).status_code == 403


async def test_purchase_needs_the_account_first(enabled, client):
    owner = await native_token(google_fake.OWNER_ID, google_fake.OWNER_EMAIL)
    reply = await client.get("/api/mobile-purchases/unknown/status", headers=bearer(owner))
    assert reply.status_code == 403


async def test_other_credentials_cannot_buy(enabled, client):
    owner = await native_token(google_fake.OWNER_ID, google_fake.OWNER_EMAIL)
    account_id = (await client.get(ACCOUNT_URL, headers=bearer(owner))).json()["account_id"]
    status_url = f"/api/mobile-purchases/{account_id}/status"
    for headers in ({}, bearer("agent-key"), bearer(f"mbl1.{'x' * 43}")):
        assert (await client.get(status_url, headers=headers)).status_code == 401
    assert (await client.get(ACCOUNT_URL, headers=bearer(f"mbl1.{'x' * 43}"))).status_code == 401


async def test_browser_session_gets_native_app_only(enabled, google, client):
    await google_fake.sign_in(client, google)
    reply = await client.get(ACCOUNT_URL)
    assert reply.status_code == 403
    assert reply.json() == {"detail": "native_app_only"}
    assert (await client.get("/api/mobile-purchases/any/status")).status_code == 401


async def test_removed_email_loses_purchases_and_its_session(enabled, client, monkeypatch):
    owner = await native_token(google_fake.OWNER_ID, google_fake.OWNER_EMAIL)
    account_id = (await client.get(ACCOUNT_URL, headers=bearer(owner))).json()["account_id"]
    status_url = f"/api/mobile-purchases/{account_id}/status"
    assert (await client.get(status_url, headers=bearer(owner))).status_code == 200

    monkeypatch.setattr(auth_settings, "auth_allowed_emails", OTHER_EMAIL)
    reply = await client.get(ACCOUNT_URL, headers=bearer(owner))
    assert (reply.status_code, reply.json()) == (403, {"detail": "not_allowed"})
    # The refused request revoked the session, so even after the email is
    # allowed again the old credential stays refused.
    monkeypatch.setattr(auth_settings, "auth_allowed_emails", google_fake.OWNER_EMAIL)
    assert (await client.get(status_url, headers=bearer(owner))).status_code == 401
    assert (await client.get(ACCOUNT_URL, headers=bearer(owner))).status_code == 401


async def test_removed_email_is_refused_on_a_purchase_route(enabled, client, monkeypatch):
    owner = await native_token(google_fake.OWNER_ID, google_fake.OWNER_EMAIL)
    account_id = (await client.get(ACCOUNT_URL, headers=bearer(owner))).json()["account_id"]
    status_url = f"/api/mobile-purchases/{account_id}/status"
    monkeypatch.setattr(auth_settings, "auth_allowed_emails", OTHER_EMAIL)
    reply = await client.get(status_url, headers=bearer(owner))
    assert (reply.status_code, reply.json()) == (403, {"detail": "not_allowed"})
    assert (await client.get(status_url, headers=bearer(owner))).status_code == 401


async def test_valid_agent_key_is_refused_on_every_purchase_route(
    enabled, client, configured, monkeypatch
):
    owner = await native_token(google_fake.OWNER_ID, google_fake.OWNER_EMAIL)
    account_id = (await client.get(ACCOUNT_URL, headers=bearer(owner))).json()["account_id"]
    clear = "k" * 43
    monkeypatch.setattr(auth_settings, "agent_credentials", json.dumps([{
        "id": "test",
        "sha256": hashlib.sha256(clear.encode()).hexdigest(),
        "actor": google_fake.OWNER_ID,
        "scopes": ["read", "write"],
    }]))
    key = {**bearer(f"agk.test.{clear}"), ACTOR_SUB_HEADER: google_fake.OWNER_ID}
    # The key works on a normal route, so the refusals below are not a bad key.
    profile = await client.get("/api/me", headers=key)
    assert profile.status_code == 200, profile.text
    assert profile.json()["user_id"] == google_fake.OWNER_ID

    reply = await client.get(ACCOUNT_URL, headers=key)
    assert (reply.status_code, reply.json()) == (401, {"detail": "native_app_only"})
    for method, url, body in purchase_urls(account_id):
        reply = await client.request(method, url, headers=key, json=body)
        assert reply.status_code == 401, (url, reply.text)


async def test_browser_session_and_no_credential_cannot_buy(enabled, google, client):
    owner = await native_token(google_fake.OWNER_ID, google_fake.OWNER_EMAIL)
    account_id = (await client.get(ACCOUNT_URL, headers=bearer(owner))).json()["account_id"]
    posts = [entry for entry in purchase_urls(account_id) if entry[0] == "POST"]
    for _, url, body in posts:
        assert (await client.post(url, json=body)).status_code == 401
    assert (await client.get(ACCOUNT_URL)).status_code == 401

    await google_fake.sign_in(client, google)
    csrf = {CSRF_HEADER: await google_fake.csrf_token(client)}
    for _, url, body in posts:
        reply = await client.post(url, json=body, headers=csrf)
        assert reply.status_code == 401, (url, reply.text)


async def test_another_persons_transaction_is_rejected(signer, client):
    owner = await native_token(google_fake.OWNER_ID, google_fake.OWNER_EMAIL)
    friend = await native_token(OTHER_ID, OTHER_EMAIL)
    mine = (await client.get(ACCOUNT_URL, headers=bearer(owner))).json()
    theirs = (await client.get(ACCOUNT_URL, headers=bearer(friend))).json()
    transaction = signer(mine["app_account_token"])

    bought = await client.post(
        f"/api/mobile-purchases/{mine['account_id']}/subscribe", headers=bearer(owner),
        json={"offer_id": "pilot_monthly", "signed_transaction": transaction},
    )
    assert bought.status_code == 200, bought.text
    assert bought.json()["has_access"] is True

    for path, payload in (
        ("subscribe", {"offer_id": "pilot_monthly", "signed_transaction": transaction}),
        ("restore", {"signed_transactions": [transaction]}),
    ):
        reply = await client.post(
            f"/api/mobile-purchases/{theirs['account_id']}/{path}",
            headers=bearer(friend), json=payload,
        )
        assert reply.status_code == 400, (path, reply.text)

    status = "/api/mobile-purchases/{}/status"
    mine_now = await client.get(status.format(mine["account_id"]), headers=bearer(owner))
    assert mine_now.json()["has_access"] is True
    theirs_now = await client.get(status.format(theirs["account_id"]), headers=bearer(friend))
    assert theirs_now.json()["has_access"] is False


async def test_account_is_off_before_any_credential_check(configured, client):
    assert (await client.get(ACCOUNT_URL)).status_code == 503
    assert (await client.get(ACCOUNT_URL, headers=bearer("agk.test.x"))).status_code == 503


async def test_purchases_are_off_until_configured(configured, client):
    owner = await native_token(google_fake.OWNER_ID, google_fake.OWNER_EMAIL)
    assert (await client.get(ACCOUNT_URL, headers=bearer(owner))).status_code == 503
    reply = await client.get("/api/mobile-purchases/any/status", headers=bearer(owner))
    assert reply.status_code == 503

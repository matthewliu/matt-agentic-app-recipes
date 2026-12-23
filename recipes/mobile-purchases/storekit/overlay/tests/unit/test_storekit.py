"""Real ES256 signatures with throwaway keys and public test certificates."""

import base64
from datetime import UTC, datetime, timedelta
from uuid import uuid4

import jwt
import pytest
from cryptography import x509
from cryptography.hazmat.primitives import hashes, serialization
from cryptography.hazmat.primitives.asymmetric import ec
from cryptography.x509.oid import NameOID
from fastapi import FastAPI
from httpx import ASGITransport, AsyncClient
from sqlalchemy import select

from app.services.storekit_config import StoreKitOffer, StoreKitSettings
from app.db.storekit_models import StoreKitAccount, StoreKitTransaction
from app.routes.storekit_purchases import PurchaseService, SignedRestoreRequest, router
from app.services.mobile_purchases import RestoreUnavailable
from app.services.purchase_gateway import PurchaseIdentity
from app.services.storekit import DatabasePurchaseGateway, XcodeTransactionVerifier
from tests.conftest import TestSessionLocal

NOW = datetime.now(UTC).replace(microsecond=0) - timedelta(seconds=10)
TOKEN = str(uuid4())


@pytest.fixture
def signing(tmp_path):
    key = ec.generate_private_key(ec.SECP256R1())
    name = x509.Name([x509.NameAttribute(NameOID.COMMON_NAME, "Throwaway StoreKit Test")])
    cert = (x509.CertificateBuilder().subject_name(name).issuer_name(name)
            .public_key(key.public_key()).serial_number(x509.random_serial_number())
            .not_valid_before(NOW - timedelta(days=1)).not_valid_after(NOW + timedelta(days=1))
            .sign(key, hashes.SHA256()))
    der = cert.public_bytes(serialization.Encoding.DER)
    path = tmp_path / "public.cer"
    path.write_bytes(der)
    config = StoreKitSettings(
        bundle_id="com.example.fixture",
        allowed_environments=["Xcode"],
        offers=[StoreKitOffer(
            offer_id="pilot_monthly", product_id="fixture.pilot.monthly",
            feature_key="pilot_premium",
        )],
        xcode_certificate=str(path),
    )

    def sign(changes=None, *, signing_key=None, headers=None):
        payload = {
            "transactionId": "transaction-1", "originalTransactionId": "original-1",
            "bundleId": config.bundle_id, "productId": config.offers[0].product_id,
            "environment": "Xcode", "appAccountToken": TOKEN,
            "signedDate": int(NOW.timestamp() * 1000),
            "expiresDate": int((NOW + timedelta(days=30)).timestamp() * 1000),
            **(changes or {}),
        }
        return jwt.encode(payload, signing_key or key, algorithm="ES256", headers={
            "x5c": [base64.b64encode(der).decode()], **(headers or {}),
        })

    return config, sign


def test_verifies_pinned_signature(signing):
    config, sign = signing
    assert XcodeTransactionVerifier(config).verify(sign(), NOW).transactionId == "transaction-1"


@pytest.mark.parametrize("changes", [
    {"bundleId": "wrong.bundle"}, {"productId": "wrong.product"},
    {"environment": "Production"}, {"environment": "Sandbox"},
    {"signedDate": int((NOW + timedelta(seconds=61)).timestamp() * 1000)},
    {"signedDate": True}, {"expiresDate": "1"}, {"appAccountToken": "invalid"},
    {"revocationDate": int((NOW + timedelta(seconds=61)).timestamp() * 1000)},
])
def test_invalid_payload(signing, changes):
    config, sign = signing
    with pytest.raises(ValueError):
        XcodeTransactionVerifier(config).verify(sign(changes), NOW)


def test_different_signing_key(signing):
    config, sign = signing
    with pytest.raises(ValueError):
        XcodeTransactionVerifier(config).verify(
            sign(signing_key=ec.generate_private_key(ec.SECP256R1())), NOW
        )


@pytest.mark.parametrize("header", [{"x5c": []}, {"x5c": ["bad"]}, {"crit": ["custom"]}])
def test_invalid_certificate_header(signing, header):
    config, sign = signing
    with pytest.raises(ValueError):
        XcodeTransactionVerifier(config).verify(sign(headers=header), NOW)


@pytest.mark.parametrize("path", ["", "missing.cer"])
def test_missing_pin_fails_closed(signing, path):
    config, sign = signing
    config.xcode_certificate = path
    with pytest.raises(RestoreUnavailable):
        XcodeTransactionVerifier(config).verify(sign(), NOW)


@pytest.mark.parametrize("offset", [-86401, 86401])
def test_certificate_valid_at_signature_time(signing, offset):
    config, sign = signing
    signed = NOW + timedelta(seconds=offset)
    with pytest.raises(ValueError, match="certificate not valid"):
        XcodeTransactionVerifier(config).verify(
            sign({"signedDate": int(signed.timestamp()*1000)}), signed,
        )


def test_local_pin_never_verifies_app_store_environments(signing):
    config, sign = signing
    config.allowed_environments = ["Sandbox", "Production"]
    for environment in config.allowed_environments:
        with pytest.raises(RestoreUnavailable):
            XcodeTransactionVerifier(config).verify(sign({"environment": environment}), NOW)


def test_wrong_pin_curve_is_unavailable(signing, tmp_path):
    config, sign = signing
    key = ec.generate_private_key(ec.SECP384R1())
    name = x509.Name([x509.NameAttribute(NameOID.COMMON_NAME, "Wrong Test Curve")])
    cert = (x509.CertificateBuilder().subject_name(name).issuer_name(name)
            .public_key(key.public_key()).serial_number(x509.random_serial_number())
            .not_valid_before(NOW - timedelta(days=1)).not_valid_after(NOW + timedelta(days=1))
            .sign(key, hashes.SHA256()))
    path = tmp_path / "wrong-curve.cer"
    path.write_bytes(cert.public_bytes(serialization.Encoding.DER))
    config.xcode_certificate = str(path)
    with pytest.raises(RestoreUnavailable):
        XcodeTransactionVerifier(config).verify(sign(), NOW)


@pytest.fixture
async def gateway(signing, db_session):
    config, _ = signing
    db_session.add(StoreKitAccount(id="one", owner_id="google:one", app_account_token=TOKEN))
    await db_session.commit()
    identity = PurchaseIdentity(
        account_id="one", owner_id="google:one",
        scopes={"purchases:read", "purchases:write", "purchases:restore"},
        expires_at=NOW + timedelta(hours=1),
    )
    service = DatabasePurchaseGateway(TestSessionLocal, config, XcodeTransactionVerifier(config))
    return service, identity


async def test_persists_restart_duplicate_and_stale_updates(gateway, signing, db_session):
    service, identity = gateway
    config, sign = signing
    first = await service.subscribe(identity, "pilot_monthly", sign(), NOW)
    assert first.has_access and first.grants[0].provider == "app_store"
    assert (await service.subscribe(identity, "pilot_monthly", sign(), NOW)) == first
    restarted = DatabasePurchaseGateway(TestSessionLocal, config, XcodeTransactionVerifier(config))
    assert await restarted.status(identity, NOW) == first
    revoked = sign({"signedDate": int(NOW.timestamp()*1000) + 1,
                    "revocationDate": int(NOW.timestamp()*1000)})
    later = NOW + timedelta(seconds=1)
    assert not (await restarted.restore(identity, SignedRestoreRequest(
        signed_transactions=[revoked]
    ), later)).has_access
    assert not (await restarted.subscribe(identity, "pilot_monthly", sign(), later)).has_access
    assert len((await db_session.scalars(select(StoreKitTransaction))).all()) == 1


@pytest.mark.parametrize("refund_first", [False, True])
async def test_refund_preserves_another_renewal(gateway, signing, refund_first):
    service, identity = gateway
    _, sign = signing
    signed = int(NOW.timestamp() * 1000)
    renewal = sign({"transactionId": "renewal-2", "signedDate": signed + 1})
    refund = sign({"revocationDate": signed, "signedDate": signed + 2})
    await service.subscribe(identity, "pilot_monthly", sign(), NOW)
    ordered = (refund, renewal) if refund_first else (renewal, refund)
    for evidence in ordered:
        result = await service.subscribe(identity, "pilot_monthly", evidence, NOW)
    assert result.has_access
    grants = {grant.source_id: grant for grant in result.grants}
    assert grants["transaction-1"].revoked_at == NOW
    assert grants["renewal-2"].revoked_at is None


@pytest.mark.parametrize("changes", [
    {"expiresDate": int(NOW.timestamp()*1000)},
    {"revocationDate": int(NOW.timestamp()*1000)},
])
async def test_expired_and_revoked_evidence_never_grants_access(gateway, signing, changes):
    service, identity = gateway
    _, sign = signing
    assert not (await service.subscribe(identity, "pilot_monthly", sign(changes), NOW)).has_access


async def test_clock_skew_does_not_extend_expiry_or_delay_revocation(gateway, signing):
    service, identity = gateway
    _, sign = signing
    ahead = int((NOW + timedelta(seconds=60)).timestamp()*1000)
    assert not (await service.subscribe(identity, "pilot_monthly", sign({
        "signedDate": ahead, "expiresDate": int(NOW.timestamp()*1000),
    }), NOW)).has_access
    assert not (await service.restore(identity, SignedRestoreRequest(signed_transactions=[
        sign({
            "originalTransactionId": "revoked-skew", "transactionId": "tx-skew",
            "signedDate": ahead, "revocationDate": ahead,
        }),
    ]), NOW)).has_access


async def test_account_token_and_original_transaction_binding(gateway, signing, db_session):
    service, identity = gateway
    _, sign = signing
    with pytest.raises(ValueError, match="account token"):
        await service.subscribe(
            identity, "pilot_monthly", sign({"appAccountToken": str(uuid4())}), NOW
        )
    assert not (await service.status(identity, NOW)).has_access
    await service.subscribe(identity, "pilot_monthly", sign(), NOW)
    second_token = str(uuid4())
    db_session.add(StoreKitAccount(
        id="two", owner_id="google:two", app_account_token=second_token
    ))
    await db_session.commit()
    other = identity.model_copy(update={"account_id": "two", "owner_id": "google:two"})
    with pytest.raises(ValueError, match="another account"):
        await service.subscribe(
            other, "pilot_monthly", sign({"appAccountToken": second_token}), NOW
        )
    assert not (await service.status(other, NOW)).has_access


async def test_invalid_restore_batch_has_no_partial_effect(gateway, signing):
    service, identity = gateway
    _, sign = signing
    with pytest.raises(ValueError):
        await service.restore(identity, SignedRestoreRequest(signed_transactions=[
            sign(), sign({"originalTransactionId": "foreign", "appAccountToken": str(uuid4())}),
        ]), NOW)
    assert not (await service.status(identity, NOW)).has_access


async def test_conflicting_same_revision_rejected(gateway, signing):
    service, identity = gateway
    _, sign = signing
    await service.subscribe(identity, "pilot_monthly", sign(), NOW)
    with pytest.raises(ValueError, match="conflicting"):
        await service.subscribe(identity, "pilot_monthly", sign({"revocationDate": 1}), NOW)


async def test_purchase_http_wiring_rejects_other_accounts_and_verifies_evidence(gateway, signing):
    service, identity = gateway
    _, sign = signing
    app = FastAPI()
    app.include_router(router)
    async with AsyncClient(transport=ASGITransport(app=app), base_url="https://fixture") as client:
        # No service set: the routes answer 503 before any credential check.
        assert (await client.get("/api/mobile-purchases/one/status")).status_code == 503
    app.state.storekit_purchases = PurchaseService(
        service,
        authenticate=lambda token, request: identity if token == "fixture" else None,
        account_for_owner=lambda owner: identity.account_id,
        clock=lambda: NOW,
    )
    async with AsyncClient(transport=ASGITransport(app=app), base_url="https://fixture") as client:
        url = "/api/mobile-purchases/one"
        assert (await client.get(url + "/status")).status_code == 401
        client.headers["Authorization"] = "Bearer fixture"
        assert (await client.get("/api/mobile-purchases/two/status")).status_code == 403
        assert (await client.get(url + "/status")).json()["has_access"] is False
        denied = await client.post(url + "/subscribe", json={
            "offer_id": "pilot_monthly", "signed_transaction": "invalid-fixture",
        })
        assert denied.status_code == 400
        assert "invalid-fixture" not in denied.text
        accepted = await client.post(url + "/subscribe", json={
            "offer_id": "pilot_monthly", "signed_transaction": sign(),
        })
        assert accepted.status_code == 200
        assert accepted.json()["has_access"] is True
        service.config.bundle_id = ""
        assert (await client.get(url + "/status")).status_code == 503

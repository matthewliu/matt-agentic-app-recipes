from datetime import UTC, datetime, timedelta

import pytest
from fastapi import FastAPI
from fastapi.testclient import TestClient

from app.routes.mobile_purchases import create_purchase_router
from app.services.mobile_purchases import (
    MemoryPurchaseLedger,
    RestoreUnavailable,
    VerifiedPurchaseEvent,
)
from app.services.purchase_gateway import (
    FeatureGrant,
    PurchaseGateway,
    PurchaseIdentity,
    StoreKitTestAdapter,
    StoreTransaction,
    SubscriptionOffer,
    SyntheticTransactionVerifier,
)

NOW = datetime(2030, 1, 1, tzinfo=UTC)
END = NOW + timedelta(days=30)
ACCOUNT = "account-1"
OWNER = "customer:owner-1"
TOKEN = "purchase-test-token"
BASE = f"/api/mobile-purchases/{ACCOUNT}"


def transaction(**changes):
    return StoreTransaction.model_validate(
        {
            "event_id": "event-1",
            "purchase_id": "subscription-1",
            "app_id": "synthetic.app",
            "environment": "synthetic",
            "product_id": "synthetic.monthly",
            "account_token": "binding-1",
            "revision": 1,
            "state": "active",
            "expires_at": END,
            "verified_at": NOW,
            **changes,
        }
    )


def lookup(identities):
    """The host authenticator: a token table that ignores the request."""
    return lambda token, request: identities.get(token)


@pytest.fixture
def pilot():
    clock = [NOW]
    identities = {
        TOKEN: PurchaseIdentity(
            account_id=ACCOUNT,
            owner_id=OWNER,
            scopes={"purchases:read", "purchases:write", "purchases:restore"},
            expires_at=END,
        )
    }
    owners = {OWNER: ACCOUNT}
    verifier = SyntheticTransactionVerifier({"synthetic-active": transaction()})
    adapter = StoreKitTestAdapter(
        app_id="synthetic.app",
        offer=SubscriptionOffer(product_id="synthetic.monthly"),
        verifier=verifier,
        account_tokens={"binding-1": (ACCOUNT, OWNER)},
        restore_proofs={ACCOUNT: ("synthetic-active",)},
    )
    web = []
    gateway = PurchaseGateway(adapter, MemoryPurchaseLedger(), lambda _: tuple(web))
    app = FastAPI()
    app.include_router(
        create_purchase_router(
            gateway,
            authenticate=lookup(identities),
            account_for_owner=owners.get,
            clock=lambda: clock[0],
        )
    )
    client = TestClient(app)
    client.headers["Authorization"] = f"Bearer {TOKEN}"
    return client, gateway, verifier, identities, owners, clock, web


def subscribe(client, **changes):
    return client.post(
        BASE + "/subscribe",
        json={
            "offer_id": "pilot_monthly",
            "proof": "synthetic-active",
            **changes,
        },
    )


def test_subscribe_restore_status_and_duplicate_event(pilot):
    client, gateway, *_ = pilot
    assert not client.get(BASE + "/status").json()["has_access"]
    result = subscribe(client)
    assert result.status_code == 200
    assert result.headers["cache-control"] == "no-store"
    assert result.json()["account_id"] == ACCOUNT
    assert result.json()["owner_id"] == OWNER
    assert result.json()["has_access"]
    assert subscribe(client).json() == result.json()
    restored = client.post(BASE + "/restore", json={"platform": "ios", "purchase_refs": []})
    assert restored.json() == result.json()
    assert len(gateway.ledger._events) == 1


@pytest.mark.parametrize(
    "changes",
    [
        {"app_id": "wrong.app"},
        {"environment": "production"},
        {"environment": "sandbox"},
        {"product_id": "wrong.product"},
        {"account_token": "foreign-token"},
        {"verified_at": NOW + timedelta(seconds=1)},
        {"state": "refunded"},
        {"state": "expired"},
        {"revoked_at": NOW},
    ],
)
def test_verified_adapter_binding_and_state_checks(pilot, changes):
    client, _, verifier, *_ = pilot
    verifier.fixtures["synthetic-active"] = transaction(**changes)
    assert subscribe(client).status_code == 400
    assert not client.get(BASE + "/status").json()["has_access"]


@pytest.mark.parametrize(
    "body",
    [
        {"proof": '{"verified": true}'},
        {"offer_id": "pilot_once"},
    ],
)
def test_client_cannot_supply_verification_or_select_unmapped_offer(pilot, body):
    assert subscribe(pilot[0], **body).status_code == 400


@pytest.mark.parametrize("operation", ["status", "subscribe", "restore"])
@pytest.mark.parametrize("token", [None, "mbl1.synthetic", "agent-key", "browser-cookie"])
def test_credentials_the_host_rejects_cannot_use_purchase_operations(pilot, operation, token):
    client = pilot[0]
    client.headers.pop("Authorization")
    if token:
        client.headers["Authorization"] = f"Bearer {token}"
    client.cookies.set("session", "synthetic-browser-cookie")
    if operation == "status":
        response = client.get(BASE + "/status")
    else:
        response = client.post(BASE + "/" + operation, json={})
    assert response.status_code == 401


def test_owner_account_scope_expiry_and_revocation_rechecked(pilot):
    client, _, _, identities, owners, clock, _ = pilot
    identity = identities[TOKEN]
    assert client.get("/api/mobile-purchases/account-2/status").status_code == 403
    identities[TOKEN] = identity.model_copy(update={"scopes": frozenset({"purchases:read"})})
    assert subscribe(client).status_code == 403
    assert client.post(BASE + "/restore", json={}).status_code == 403
    assert client.get(BASE + "/status").status_code == 200
    identities[TOKEN] = identity
    owners[OWNER] = "account-2"
    assert subscribe(client).status_code == 403
    owners[OWNER] = ACCOUNT
    clock[0] = END
    assert subscribe(client).status_code == 401
    clock[0] = NOW
    del identities[TOKEN]
    assert client.get(BASE + "/status").status_code == 401


def test_refund_revokes_only_ios_and_durable_web_source_survives(pilot):
    client, _, verifier, _, _, _, web = pilot
    assert subscribe(client).json()["has_access"]
    web.append(
        FeatureGrant(
            account_id=ACCOUNT,
            provider="stripe",
            source_id="one-time-1",
            feature_key="pilot_premium",
            valid_until=None,
        )
    )
    verifier.fixtures["synthetic-active"] = transaction(
        event_id="refund",
        revision=2,
        state="refunded",
        revoked_at=NOW,
    )
    result = client.post(BASE + "/restore", json={}).json()
    assert result["has_access"]
    assert result["grants"][0]["revoked_at"] is not None
    web.clear()
    assert not client.get(BASE + "/status").json()["has_access"]
    verifier.fixtures["synthetic-active"] = transaction(event_id="late-active")
    assert not subscribe(client).json()["has_access"]


def test_cancellation_paid_through_and_foreign_web_grants_excluded(pilot):
    client, _, verifier, identities, _, clock, web = pilot
    identities[TOKEN] = identities[TOKEN].model_copy(update={"expires_at": END + timedelta(days=1)})
    verifier.fixtures["synthetic-active"] = transaction(state="cancelled")
    assert subscribe(client).json()["has_access"]
    web.append(
        FeatureGrant(
            account_id="account-2",
            provider="stripe",
            source_id="foreign",
            feature_key="pilot_premium",
            valid_until=None,
        )
    )
    clock[0] = END
    result = client.get(BASE + "/status").json()
    assert not result["has_access"]
    assert len(result["grants"]) == 1


def test_restore_invalid_batch_rolls_back_and_outage_grants_nothing(pilot):
    client, gateway, verifier, *_ = pilot
    response = client.post(
        BASE + "/restore",
        json={
            "purchase_refs": ["synthetic-active", "unverified"],
        },
    )
    assert response.status_code == 400
    assert not gateway.ledger._events

    def unavailable(proof):
        raise RestoreUnavailable()

    verifier.verify = unavailable
    assert client.post(BASE + "/restore", json={}).status_code == 503
    assert subscribe(client).status_code == 503
    assert not client.get(BASE + "/status").json()["has_access"]


@pytest.mark.parametrize(
    "payload",
    [
        {"platform": "android"},
        {"account_id": "account-2"},
        {"verified": True},
    ],
)
def test_restore_rejects_unsupported_client_authority(pilot, payload):
    assert pilot[0].post(BASE + "/restore", json=payload).status_code == 422


def test_router_leaves_the_credential_decision_to_the_host(pilot):
    """A Bootstrap host accepts its native sign-in (`mbl1.`) and checks the route."""
    client, gateway, _, identities, owners, clock, _ = pilot
    token = "mbl1." + "A" * 43
    seen = []

    def authenticate(value, request):
        seen.append((value, request.url.path, request.method))
        return identities[TOKEN] if value == token else None

    app = FastAPI()
    app.include_router(create_purchase_router(
        gateway, authenticate=authenticate, account_for_owner=owners.get,
        clock=lambda: clock[0],
    ))
    native = TestClient(app, headers={"Authorization": f"Bearer {token}"})
    assert native.get(BASE + "/status").status_code == 200
    assert seen == [(token, BASE + "/status", "GET")]
    native.headers["Authorization"] = "Bearer agent-key"
    assert native.get(BASE + "/status").status_code == 401


def test_web_expiry_and_revocation_follow_the_same_rule(pilot):
    client, _, _, _, _, _, web = pilot
    grant = FeatureGrant(
        account_id=ACCOUNT,
        provider="stripe",
        source_id="web-subscription",
        feature_key="pilot_premium",
        valid_until=NOW,
    )
    web.append(grant)
    assert not client.get(BASE + "/status").json()["has_access"]
    web[0] = grant.model_copy(update={"valid_until": END})
    assert client.get(BASE + "/status").json()["has_access"]
    web[0] = grant.model_copy(update={"valid_until": END, "revoked_at": NOW})
    assert not client.get(BASE + "/status").json()["has_access"]


def test_old_refunded_fixture_without_timestamp_stays_denied(pilot):
    client, gateway, *_ = pilot
    gateway.ledger.apply_verified(
        VerifiedPurchaseEvent(
            event_id="old-refund",
            source="ios",
            purchase_id="old-subscription",
            user_id=ACCOUNT,
            feature="pilot_premium",
            revision=1,
            state="refunded",
            expires_at=END,
        )
    )
    result = client.get(BASE + "/status").json()
    assert not result["has_access"]
    assert result["grants"][0]["revoked_at"] is not None


def test_refund_of_earlier_transaction_does_not_revoke_separate_ios_renewal(pilot):
    client, _, verifier, *_ = pilot
    assert subscribe(client).json()["has_access"]
    verifier.fixtures["renewal"] = transaction(
        event_id="renewal-event",
        purchase_id="renewal-transaction",
        expires_at=END + timedelta(days=30),
    )
    assert subscribe(client, proof="renewal").json()["has_access"]
    verifier.fixtures["synthetic-active"] = transaction(
        event_id="refund-old-payment", revision=2, state="refunded", revoked_at=NOW
    )
    result = subscribe(client).json()
    assert result["has_access"]
    remaining = [g for g in result["grants"] if g["revoked_at"] is None]
    assert [g["source_id"] for g in remaining] == ["renewal-transaction"]


def test_async_auth_and_account_resolver_preserve_owner_and_purchase_scopes(pilot):
    _, gateway, _, identities, owners, clock, _ = pilot
    calls = []

    async def authenticate(token, request):
        calls.append("authenticate")
        return identities.get(token)

    async def account_for_owner(owner_id):
        calls.append(("resolve", owner_id))
        return owners.get(owner_id)

    app = FastAPI()
    app.include_router(
        create_purchase_router(
            gateway,
            authenticate=authenticate,
            account_for_owner=account_for_owner,
            clock=lambda: clock[0],
        )
    )
    client = TestClient(app)
    client.headers["Authorization"] = f"Bearer {TOKEN}"
    assert subscribe(client).status_code == 200
    assert calls == ["authenticate", ("resolve", OWNER)]
    calls.clear()
    identities[TOKEN] = identities[TOKEN].model_copy(
        update={"scopes": frozenset({"read", "write"})}
    )
    assert subscribe(client).status_code == 403
    assert calls == ["authenticate"]

    calls.clear()
    del identities[TOKEN]
    assert client.get(BASE + "/status").status_code == 401
    assert calls == ["authenticate"]


def test_request_scoped_async_web_snapshots_are_fresh_after_refunds(pilot):
    _, gateway, verifier, identities, owners, clock, web = pilot
    calls = []

    async def read_web_grants(identity):
        calls.append((identity.account_id, identity.owner_id))
        return tuple(web)

    app = FastAPI()
    app.include_router(
        create_purchase_router(
            gateway,
            authenticate=lookup(identities),
            account_for_owner=owners.get,
            clock=lambda: clock[0],
            web_grants=read_web_grants,
        )
    )
    client = TestClient(app, headers={"Authorization": f"Bearer {TOKEN}"})
    assert not client.get(BASE + "/status").json()["has_access"]
    assert subscribe(client).json()["has_access"]
    web.append(
        FeatureGrant(
            account_id=ACCOUNT,
            provider="stripe",
            source_id="web-payment",
            feature_key="pilot_premium",
            valid_until=None,
        )
    )
    verifier.fixtures["synthetic-active"] = transaction(
        event_id="refund",
        revision=2,
        state="refunded",
        revoked_at=NOW,
    )
    assert client.post(BASE + "/restore", json={}).json()["has_access"]
    web.clear()
    assert not client.get(BASE + "/status").json()["has_access"]
    assert calls == [(ACCOUNT, OWNER)] * 4
    identities[TOKEN] = identities[TOKEN].model_copy(update={"scopes": frozenset()})
    assert subscribe(client).status_code == 403
    assert client.get(BASE + "/status").status_code == 403
    assert client.post(BASE + "/restore", json={}).status_code == 403
    assert len(calls) == 4


@pytest.mark.parametrize("failure", ["unavailable", "expired"])
def test_async_snapshot_failure_or_expired_credential_does_not_mutate(pilot, failure):
    _, gateway, _, identities, owners, clock, _ = pilot

    async def read_web_grants(identity):
        if failure == "unavailable":
            raise RestoreUnavailable()
        clock[0] = END
        return ()

    app = FastAPI()
    app.include_router(
        create_purchase_router(
            gateway,
            authenticate=lookup(identities),
            account_for_owner=owners.get,
            clock=lambda: clock[0],
            web_grants=read_web_grants,
        )
    )
    client = TestClient(app, headers={"Authorization": f"Bearer {TOKEN}"})
    for operation in (
        lambda: subscribe(client),
        lambda: client.post(BASE + "/restore", json={}),
        lambda: client.get(BASE + "/status"),
    ):
        clock[0] = NOW
        assert operation().status_code == (503 if failure == "unavailable" else 401)
    assert not gateway.ledger._events


@pytest.mark.asyncio
async def test_concurrent_async_snapshots_do_not_cross_accounts(pilot):
    import asyncio

    from httpx import ASGITransport, AsyncClient

    _, gateway, _, identities, owners, clock, _ = pilot
    identities["purchase-other"] = identities[TOKEN].model_copy(
        update={"account_id": "account-2", "owner_id": "owner-2"}
    )
    owners["owner-2"] = "account-2"
    both_reading = asyncio.Event()
    readers = []

    async def read_web_grants(identity):
        readers.append(identity.account_id)
        if len(readers) == 2:
            both_reading.set()
        await both_reading.wait()
        return (
            FeatureGrant(
                account_id=identity.account_id,
                provider="stripe",
                source_id=identity.account_id + "-payment",
                feature_key="pilot_premium",
                valid_until=None,
            ),
        )

    app = FastAPI()
    app.include_router(
        create_purchase_router(
            gateway,
            authenticate=lookup(identities),
            account_for_owner=owners.get,
            clock=lambda: clock[0],
            web_grants=read_web_grants,
        )
    )
    async with AsyncClient(transport=ASGITransport(app=app), base_url="http://test") as client:
        responses = await asyncio.wait_for(
            asyncio.gather(
                client.get(BASE + "/status", headers={"Authorization": f"Bearer {TOKEN}"}),
                client.get(
                    "/api/mobile-purchases/account-2/status",
                    headers={"Authorization": "Bearer purchase-other"},
                ),
            ),
            timeout=2,
        )
    for account, response in zip((ACCOUNT, "account-2"), responses, strict=True):
        assert response.status_code == 200
        assert response.json()["account_id"] == account
        assert [g["source_id"] for g in response.json()["grants"]] == [account + "-payment"]

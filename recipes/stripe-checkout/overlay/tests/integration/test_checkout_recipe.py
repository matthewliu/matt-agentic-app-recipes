"""Synthetic events and the host's fake Google; no provider requests or credentials."""

import copy
import hashlib
import hmac
import json
import time

import pytest
from sqlalchemy import func, select

from app.routes.checkout import checkout_settings
from app.db.checkout_models import CheckoutEvent, CheckoutOrder
from app.main import app
from app.routes.checkout import checkout_db
from tests.conftest import override_get_db
from app.services.checkout import (
    MOCK_API_VERSION,
    CatalogItem,
    CheckoutError,
    MockCheckout,
    accept_webhook,
    account_access,
    start_checkout,
)
from tests.google_fake import OWNER_ID, csrf_token, sign_in

SECRET = b"synthetic-signing-material-only!!"
NOW = 1800000000


@pytest.fixture
def provider(monkeypatch):
    value = MockCheckout(
        {
            "sample_once": CatalogItem("price_mock_once", "payment", 101, "usd", "sample_access"),
            "sample_month": CatalogItem(
                "price_mock_month", "subscription", 202, "usd", "sample_access"
            ),
        },
        SECRET,
    )
    monkeypatch.setitem(app.dependency_overrides, checkout_db, override_get_db)
    monkeypatch.setattr(checkout_settings, "mode", "mock")
    monkeypatch.setattr(app.state, "checkout_mock", value, raising=False)
    return value


def event(kind, obj, event_id="evt_sample", created=NOW):
    return {
        "id": event_id,
        "type": kind,
        "data": {"object": obj},
        "created": created,
        "livemode": False,
        "api_version": MOCK_API_VERSION,
    }


def signed(payload, stamp=NOW):
    body = payload if isinstance(payload, bytes) else json.dumps(payload).encode()
    digest = hmac.new(SECRET, str(stamp).encode() + b"." + body, hashlib.sha256).hexdigest()
    return body, f"t={stamp},v1={digest}"


async def deliver(db, provider, payload):
    return await accept_webhook(db, provider, *signed(payload), now=NOW)


def completed(order, paid="paid"):
    return {
        "id": order.session_id,
        "mode": order.mode,
        "amount_total": order.amount,
        "currency": order.currency,
        "customer": "cus_sample",
        "payment_status": paid,
        "payment_intent": "pi_" + order.id,
        "subscription": "sub_sample" if order.mode == "subscription" else None,
    }


def invoice(order, end=NOW + 3600):
    return {
        "id": f"in_sample_{end}",
        "payment_intent": f"pi_sample_{end}",
        "subscription": "sub_sample",
        "customer": "cus_sample",
        "paid": True,
        "status": "paid",
        "amount_paid": order.amount,
        "currency": order.currency,
        "lines": {
            "has_more": False,
            "data": [
                {
                    "price": {"id": order.price_id},
                    "quantity": 1,
                    "subscription": "sub_sample",
                    "proration": False,
                    "period": {"start": NOW - 3600, "end": end},
                }
            ],
        },
    }


def subscription(status="active"):
    return {"id": "sub_sample", "customer": "cus_sample", "status": status}


async def test_once_paid_duplicate_event_and_two_accounts(db_session, provider):
    order = await start_checkout(db_session, provider, "google:a", "sample_once", "request-a")
    payload = event("checkout.session.completed", completed(order))
    assert await deliver(db_session, provider, payload) == "access_updated"
    assert await deliver(db_session, provider, payload) == "duplicate"
    # The duplicate check opened a read transaction.
    await db_session.rollback()
    assert await account_access(db_session, "google:a", now=NOW) == ["sample_access"]
    assert await account_access(db_session, "google:b", now=NOW) == []
    assert await db_session.scalar(select(func.count()).select_from(CheckoutEvent)) == 1


async def test_checkout_request_idempotency_and_conflict(db_session, provider):
    first = await start_checkout(db_session, provider, "google:a", "sample_once", "retry")
    same = await start_checkout(db_session, provider, "google:a", "sample_once", "retry")
    assert first.session_id == same.session_id
    first_session_id = first.session_id
    with pytest.raises(CheckoutError, match="idempotency_conflict"):
        await start_checkout(db_session, provider, "google:a", "sample_month", "retry")
    other = await start_checkout(db_session, provider, "google:b", "sample_once", "retry")
    assert first_session_id != other.session_id


async def test_unpaid_then_async_success(db_session, provider):
    order = await start_checkout(db_session, provider, "google:a", "sample_once", "a")
    session_obj = completed(order, "unpaid")
    assert (
        await deliver(db_session, provider, event("checkout.session.completed", session_obj))
        == "unpaid"
    )
    assert await account_access(db_session, "google:a", now=NOW) == []
    await db_session.rollback()
    session_obj["payment_status"] = "paid"
    assert (
        await deliver(
            db_session,
            provider,
            event("checkout.session.async_payment_succeeded", session_obj, "evt_async"),
        )
        == "access_updated"
    )
    assert await account_access(db_session, "google:a", now=NOW) == ["sample_access"]


async def test_subscription_invoice_before_binding_retries_and_expiry(db_session, provider):
    order = await start_checkout(db_session, provider, "google:a", "sample_month", "a")
    invoice_event = event("invoice.paid", invoice(order), "evt_invoice")
    checkout_event = event("checkout.session.completed", completed(order))
    with pytest.raises(CheckoutError, match="unbound_subscription_retry"):
        await deliver(db_session, provider, invoice_event)
    assert await db_session.get(CheckoutEvent, "evt_invoice") is None
    await db_session.rollback()
    await deliver(db_session, provider, checkout_event)
    await deliver(db_session, provider, invoice_event)
    assert await account_access(db_session, "google:a", now=NOW) == ["sample_access"]
    await db_session.rollback()
    await deliver(
        db_session, provider, event("customer.subscription.updated", subscription(), "evt_active")
    )
    assert await account_access(db_session, "google:a", now=NOW) == ["sample_access"]
    assert await account_access(db_session, "google:a", now=NOW + 3600) == []


async def test_normal_cancellation_retains_paid_period_and_cannot_extend_by_replay(
    db_session, provider
):
    order = await start_checkout(db_session, provider, "google:a", "sample_month", "a")
    obj, bill = completed(order), invoice(order)
    await deliver(db_session, provider, event("checkout.session.completed", obj))
    await deliver(db_session, provider, event("invoice.paid", bill, "evt_paid"))
    await deliver(
        db_session, provider, event("customer.subscription.updated", subscription(), "evt_active")
    )
    await deliver(
        db_session,
        provider,
        event("customer.subscription.deleted", subscription("canceled"), "evt_delete"),
    )
    await deliver(
        db_session,
        provider,
        event("customer.subscription.updated", subscription(), "evt_late", NOW + 1),
    )
    await deliver(db_session, provider, event("invoice.paid", bill, "evt_late_invoice"))
    assert await account_access(db_session, "google:a", now=NOW) == ["sample_access"]
    assert await account_access(db_session, "google:a", now=NOW + 3600) == []


async def test_old_status_and_invoice_do_not_override_newer_state(db_session, provider):
    order = await start_checkout(db_session, provider, "google:a", "sample_month", "a")
    obj, bill, old_bill = completed(order), invoice(order), invoice(order, NOW + 100)
    await deliver(db_session, provider, event("checkout.session.completed", obj))
    await deliver(db_session, provider, event("invoice.paid", bill, "evt_paid"))
    await deliver(db_session, provider, event("invoice.paid", old_bill, "evt_old_invoice"))
    await deliver(
        db_session, provider, event("customer.subscription.updated", subscription(), "evt_active")
    )
    assert await account_access(db_session, "google:a", now=NOW + 200) == ["sample_access"]
    await db_session.rollback()
    await deliver(
        db_session,
        provider,
        event("customer.subscription.updated", subscription("past_due"), "evt_due", NOW + 2),
    )
    await deliver(
        db_session,
        provider,
        event("customer.subscription.updated", subscription(), "evt_stale", NOW + 1),
    )
    assert await account_access(db_session, "google:a", now=NOW) == ["sample_access"]


@pytest.mark.parametrize(
    "field,value",
    [("amount_total", 1), ("currency", "eur"), ("mode", "subscription"), ("customer", None)],
)
async def test_mismatched_checkout_rolls_back_receipt(db_session, provider, field, value):
    order = await start_checkout(db_session, provider, "google:a", "sample_once", "a")
    obj = completed(order)
    obj[field] = value
    with pytest.raises(CheckoutError):
        await deliver(db_session, provider, event("checkout.session.completed", obj))
    assert await db_session.get(CheckoutEvent, "evt_sample") is None
    assert await account_access(db_session, "google:a", now=NOW) == []


@pytest.mark.parametrize(
    "field,value",
    [
        ("amount_paid", 1),
        ("currency", "eur"),
        ("customer", "cus_other"),
        ("paid", False),
        ("paid_out_of_band", True),
        ("lines", {"has_more": True, "data": []}),
    ],
)
async def test_invoice_mismatch_cannot_grant(db_session, provider, field, value):
    order = await start_checkout(db_session, provider, "google:a", "sample_month", "a")
    obj, bill = completed(order), invoice(order)
    await deliver(db_session, provider, event("checkout.session.completed", obj))
    bill[field] = value
    with pytest.raises(CheckoutError):
        await deliver(db_session, provider, event("invoice.paid", bill, "evt_bad"))
    assert await db_session.get(CheckoutEvent, "evt_bad") is None
    assert await account_access(db_session, "google:a", now=NOW) == []


async def test_event_id_collision_cannot_change_access(db_session, provider):
    payload = event("unhandled", {})
    await deliver(db_session, provider, payload)
    payload["type"] = "invoice.paid"
    with pytest.raises(CheckoutError, match="event_conflict"):
        await deliver(db_session, provider, payload)


@pytest.mark.parametrize("stamp", [NOW - 301, NOW + 301])
def test_old_and_future_signatures_rejected(provider, stamp):
    with pytest.raises(CheckoutError, match="expired_signature"):
        provider.verify(*signed(event("unused", {}), stamp), now=NOW)


def test_raw_body_signature_and_rotation(provider):
    body, header = signed(event("unused", {}))
    with pytest.raises(CheckoutError, match="invalid_signature"):
        provider.verify(body + b" ", header, now=NOW)
    assert provider.verify(body, header + ",v1=wrong,v0=ignored", now=NOW)["id"] == "evt_sample"
    with pytest.raises(CheckoutError):
        provider.verify(body, header + f",t={NOW}", now=NOW)
    with pytest.raises(CheckoutError):
        provider.verify(body, "", now=NOW)


@pytest.mark.parametrize(
    "change",
    [
        {"livemode": True},
        {"account": "acct_other"},
        {"api_version": "different"},
        {"data": []},
        {"created": True},
    ],
)
def test_wrong_environment_and_malformed_event(provider, change):
    payload = event("unused", {}) | change
    with pytest.raises(CheckoutError):
        provider.verify(*signed(payload), now=NOW)


def test_signed_invalid_json(provider):
    with pytest.raises(CheckoutError):
        provider.verify(*signed(b"not json"), now=NOW)


async def test_webhook_failure_rolls_back_access_and_receipt(db_session, provider, monkeypatch):
    import app.services.checkout as service

    order = await start_checkout(db_session, provider, "google:a", "sample_once", "a")
    payload = event("checkout.session.completed", completed(order))
    original = service._apply_event

    async def fail_after_mutation(db, event):
        await original(db, event)
        await db.flush()
        raise RuntimeError("synthetic transaction failure")

    with monkeypatch.context() as m:
        m.setattr(service, "_apply_event", fail_after_mutation)
        with pytest.raises(RuntimeError):
            await deliver(db_session, provider, payload)
    assert await db_session.get(CheckoutEvent, "evt_sample") is None
    assert await account_access(db_session, "google:a", now=NOW) == []
    await db_session.rollback()
    assert await deliver(db_session, provider, payload) == "access_updated"


async def test_browser_checkout_csrf_extra_fields_and_owner_isolation(
    provider, google, google_client, db_session
):
    data = {"item_key": "sample_once", "request_key": "web-1"}
    assert (await google_client.post("/api/billing/checkout", json=data)).status_code == 401
    await sign_in(google_client, google)
    assert (await google_client.post("/api/billing/checkout", json=data)).status_code == 403
    headers = {"X-CSRF-Token": await csrf_token(google_client)}
    for forbidden in ("account_id", "price_id", "amount", "mode", "success_url"):
        result = await google_client.post(
            "/api/billing/checkout", json=data | {forbidden: "bad"}, headers=headers
        )
        assert result.status_code == 422
    result = await google_client.post("/api/billing/checkout", json=data, headers=headers)
    assert result.status_code == 201, result.text
    assert result.headers["cache-control"] == "no-store"
    order = await db_session.scalar(select(CheckoutOrder))
    assert order.account_id == OWNER_ID and order.price_id == "price_mock_once"
    session_obj = completed(order)
    await db_session.rollback()
    payload = event("checkout.session.completed", session_obj, created=int(time.time()))
    body, sig = signed(payload, int(time.time()))
    # A signed event with misleading metadata still uses the server's account binding.
    altered = copy.deepcopy(payload)
    altered["data"]["object"]["metadata"] = {"account_id": "google:someone-else"}
    body, sig = signed(altered, int(time.time()))
    result = await google_client.post(
        "/api/billing/webhook", content=body, headers={"Stripe-Signature": sig}
    )
    assert result.status_code == 200, result.text
    assert (await google_client.get("/api/billing/access")).json()["entitlements"] == [
        "sample_access"
    ]
    google.claim_overrides.update(sub="other-sub", email="friend@example.com")
    await sign_in(google_client, google)
    assert (await google_client.get("/api/billing/access")).json()["entitlements"] == []


@pytest.mark.parametrize(
    "bearer", ["Bearer agk.test.fake", "Bearer mbl1.fake", "Bearer mob.fake", "Bearer invalid"]
)
async def test_authorization_header_never_falls_back_to_browser(
    provider, google, google_client, bearer
):
    await sign_in(google_client, google)
    headers = {"Authorization": bearer, "X-CSRF-Token": await csrf_token(google_client)}
    assert (await google_client.get("/api/billing/access", headers=headers)).status_code == 403
    assert (
        await google_client.post(
            "/api/billing/checkout",
            headers=headers,
            json={"item_key": "sample_once", "request_key": "x"},
        )
    ).status_code == 403


async def test_disabled_no_unsigned_webhook_and_body_limit(provider, google_client, monkeypatch):
    assert (await google_client.post("/api/billing/webhook", content=b"{}")).status_code == 400
    assert (
        await google_client.post("/api/billing/webhook", content=b"x" * 65537)
    ).status_code == 413
    monkeypatch.setattr(checkout_settings, "mode", "")
    assert (await google_client.post("/api/billing/webhook", content=b"{}")).status_code == 503
    assert (await google_client.get("/api/billing/access")).status_code == 503


@pytest.mark.parametrize(
    "change",
    [
        {"price": {"id": "price_mock_other"}},
        {"quantity": True},
        {"quantity": 2},
        {"subscription": "sub_other"},
        {"proration": True},
        {"period": {"start": NOW, "end": NOW - 1}},
    ],
)
async def test_invoice_line_validation(db_session, provider, change):
    order = await start_checkout(db_session, provider, "google:a", "sample_month", "a")
    obj, bill = completed(order), invoice(order)
    await deliver(db_session, provider, event("checkout.session.completed", obj))
    bill["lines"]["data"][0].update(change)
    with pytest.raises(CheckoutError, match="invoice_mismatch"):
        await deliver(db_session, provider, event("invoice.paid", bill, "evt_bad"))
    assert await db_session.get(CheckoutEvent, "evt_bad") is None


async def test_two_workers_deduplicate_and_restart_keeps_access(tmp_path, provider):
    import asyncio

    from sqlalchemy.ext.asyncio import async_sessionmaker, create_async_engine

    from app.db.models import Base

    url = "sqlite+aiosqlite:///" + str(tmp_path / "checkout.db")
    engine = create_async_engine(url)
    try:
        async with engine.begin() as conn:
            await conn.run_sync(Base.metadata.create_all)
        sessions = async_sessionmaker(engine, expire_on_commit=False)
        async with sessions() as db:
            order = await start_checkout(db, provider, "google:a", "sample_once", "a")
            payload = event("checkout.session.completed", completed(order))

        async def worker():
            async with sessions() as db:
                return await deliver(db, provider, payload)

        results = await asyncio.gather(worker(), worker())
        assert sorted(results) == ["access_updated", "duplicate"]
    finally:
        await engine.dispose()
    # Reopen the database in a new engine to check persistence, not process memory.
    reopened = create_async_engine(url)
    try:
        sessions = async_sessionmaker(reopened, expire_on_commit=False)
        async with sessions() as db:
            assert await account_access(db, "google:a", now=NOW) == ["sample_access"]
            assert await db.scalar(select(func.count()).select_from(CheckoutEvent)) == 1
    finally:
        await reopened.dispose()


async def test_unknown_item_and_unsigned_event_do_not_write(
    provider, google, google_client, db_session
):
    await sign_in(google_client, google)
    headers = {"X-CSRF-Token": await csrf_token(google_client)}
    result = await google_client.post(
        "/api/billing/checkout", headers=headers, json={"item_key": "missing", "request_key": "a"}
    )
    assert result.status_code == 404
    assert (await google_client.post("/api/billing/webhook", content=b"{}")).status_code == 400
    assert await db_session.scalar(select(func.count()).select_from(CheckoutOrder)) == 0
    assert await db_session.scalar(select(func.count()).select_from(CheckoutEvent)) == 0


async def test_malformed_status_and_cross_account_subscription_rejected(db_session, provider):
    first = await start_checkout(db_session, provider, "google:a", "sample_month", "a")
    first_obj = completed(first)
    second = await start_checkout(db_session, provider, "google:b", "sample_month", "b")
    second_obj = completed(second)
    await deliver(db_session, provider, event("checkout.session.completed", first_obj))
    with pytest.raises(CheckoutError):
        await deliver(
            db_session, provider, event("checkout.session.completed", second_obj, "evt_other")
        )
    await db_session.rollback()
    with pytest.raises(CheckoutError, match="invalid_subscription_status"):
        await deliver(
            db_session,
            provider,
            event("customer.subscription.updated", subscription([]), "evt_bad_status"),
        )
    assert await db_session.get(CheckoutEvent, "evt_bad_status") is None
    assert await account_access(db_session, "google:b", now=NOW) == []


def refund(payment_id, amount, *, status="succeeded", event_id="evt_refund"):
    return event(
        "refund.updated",
        {
            "id": "re_sample",
            "payment_intent": payment_id,
            "status": status,
            "amount": amount,
            "currency": "usd",
        },
        event_id,
    )


async def test_refund_revokes_only_its_source_and_replay_cannot_restore(db_session, provider):
    from app.services.checkout import grant_snapshots

    first = await start_checkout(db_session, provider, "google:a", "sample_once", "first")
    first_obj = completed(first)
    second = await start_checkout(db_session, provider, "google:a", "sample_once", "second")
    second_obj = completed(second)
    await deliver(db_session, provider, event("checkout.session.completed", first_obj, "evt_one"))
    await deliver(db_session, provider, event("checkout.session.completed", second_obj, "evt_two"))
    await deliver(db_session, provider, refund(first_obj["payment_intent"], 101, status="pending"))
    assert await account_access(db_session, "google:a", now=NOW) == ["sample_access"]
    await db_session.rollback()
    await deliver(
        db_session, provider, refund(first_obj["payment_intent"], 101, event_id="evt_confirmed")
    )
    await deliver(
        db_session, provider, event("checkout.session.completed", first_obj, "evt_replay_paid")
    )
    assert await account_access(db_session, "google:a", now=NOW) == ["sample_access"]
    snapshots = await grant_snapshots(db_session, "google:a")
    assert len(snapshots) == 2 and sum(g["revoked_at"] is not None for g in snapshots) == 1
    assert all(g["valid_until"] is None for g in snapshots)
    await db_session.rollback()
    await deliver(
        db_session,
        provider,
        refund(second_obj["payment_intent"], 101, event_id="evt_second_refund"),
    )
    assert await account_access(db_session, "google:a", now=NOW) == []


async def test_invoice_refund_and_cancellation_keep_other_paid_source(db_session, provider):
    order = await start_checkout(db_session, provider, "google:a", "sample_month", "a")
    obj, short, long = completed(order), invoice(order, NOW + 100), invoice(order, NOW + 200)
    await deliver(db_session, provider, event("checkout.session.completed", obj))
    await deliver(db_session, provider, event("invoice.paid", short, "evt_short"))
    await deliver(db_session, provider, event("invoice.paid", long, "evt_long"))
    await deliver(db_session, provider, refund(long["payment_intent"], 202))
    await deliver(
        db_session,
        provider,
        event("customer.subscription.deleted", subscription("canceled"), "evt_cancel"),
    )
    assert await account_access(db_session, "google:a", now=NOW + 99) == ["sample_access"]
    assert await account_access(db_session, "google:a", now=NOW + 100) == []
    assert await account_access(db_session, "google:b", now=NOW) == []


async def test_refund_before_payment_retries_and_foreign_payment_cannot_rebind(
    db_session, provider
):
    order = await start_checkout(db_session, provider, "google:a", "sample_once", "a")
    obj = completed(order)
    payload = refund(obj["payment_intent"], 101)
    with pytest.raises(CheckoutError, match="unbound_refund_retry"):
        await deliver(db_session, provider, payload)
    await deliver(db_session, provider, event("checkout.session.completed", obj))
    other = await start_checkout(db_session, provider, "google:b", "sample_once", "b")
    other_obj = completed(other) | {"payment_intent": obj["payment_intent"]}
    with pytest.raises(CheckoutError):
        await deliver(
            db_session, provider, event("checkout.session.completed", other_obj, "evt_other")
        )
    await db_session.rollback()
    assert await deliver(db_session, provider, payload) == "source_revoked"
    assert await account_access(db_session, "google:a", now=NOW) == []
    assert await account_access(db_session, "google:b", now=NOW) == []


async def test_stable_account_resolver_and_grant_interface(db_session):
    from app.services.checkout import grant_snapshots

    async def resolver(db, owner_id):
        assert owner_id == "google:a"
        return "app-owned-uuid"

    provider = MockCheckout(
        {"pilot_once": CatalogItem("price_mock_once", "payment", 101, "usd", "pilot_premium")},
        SECRET,
        account_resolver=resolver,
    )
    order = await start_checkout(db_session, provider, "google:a", "pilot_once", "a")
    await deliver(db_session, provider, event("checkout.session.completed", completed(order)))
    assert await account_access(db_session, "app-owned-uuid", now=NOW) == ["pilot_premium"]
    assert await account_access(db_session, "google:a", now=NOW) == []
    (snapshot,) = await grant_snapshots(db_session, "app-owned-uuid")
    assert snapshot["account_id"] == "app-owned-uuid" and snapshot["owner_id"] == "google:a"
    assert snapshot["provider"] == "stripe_test" and snapshot["valid_until"] is None


async def test_official_sdk_verifier_is_offline_and_live_events_stay_rejected(
    db_session, provider, monkeypatch
):
    import stripe
    from app.services.stripe_test_verifier import StripeTestVerifier

    def no_network(*args, **kwargs):
        raise AssertionError("No Stripe API call is allowed")

    monkeypatch.setattr(stripe, "StripeClient", no_network)
    provider.sdk_verifier = StripeTestVerifier(SECRET)
    now = int(time.time())
    payload = event("unhandled", {}, created=now)
    assert await accept_webhook(db_session, provider, *signed(payload, now), now=now) == "ignored"
    payload["livemode"] = True
    with pytest.raises(CheckoutError, match="invalid_event"):
        await accept_webhook(db_session, provider, *signed(payload, now), now=now)
    body, header = signed(event("unhandled", {}, created=now), now)
    with pytest.raises(CheckoutError, match="invalid_signature"):
        provider.verify(body + b" ", header, now=now)


async def test_stripe_test_mode_requires_official_verifier_and_refuses_live_mode(
    provider, google_client, monkeypatch
):
    from app.services.stripe_test_verifier import StripeTestVerifier

    monkeypatch.setattr(checkout_settings, "mode", "stripe_test")
    assert (await google_client.post("/api/billing/webhook", content=b"{}")).status_code == 503
    provider.sdk_verifier = StripeTestVerifier(SECRET)
    now = int(time.time())
    body, signature = signed(event("unhandled", {}, created=now), now)
    result = await google_client.post(
        "/api/billing/webhook", content=body, headers={"Stripe-Signature": signature}
    )
    assert result.status_code == 200 and result.json()["outcome"] == "ignored"
    monkeypatch.setattr(checkout_settings, "mode", "live")
    assert (
        await google_client.post(
            "/api/billing/webhook", content=body, headers={"Stripe-Signature": signature}
        )
    ).status_code == 503


async def test_paid_standalone_account_rejects_remap_even_on_checkout_retry(db_session, provider):
    order = await start_checkout(db_session, provider, "google:a", "sample_once", "original")
    await deliver(db_session, provider, event("checkout.session.completed", completed(order)))

    async def customer_account(db, owner):
        return "new-customer-account"

    provider.account_resolver = customer_account
    with pytest.raises(CheckoutError, match="account_binding_conflict"):
        await start_checkout(db_session, provider, "google:a", "sample_once", "original")
    assert await account_access(db_session, "google:a", now=NOW) == ["sample_access"]
    assert await account_access(db_session, "new-customer-account", now=NOW) == []

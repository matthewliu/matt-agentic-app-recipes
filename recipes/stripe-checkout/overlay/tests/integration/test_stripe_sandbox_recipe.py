"""Hosted Checkout through the generated app, using an isolated HTTP transport."""

import copy
import time
from urllib.parse import parse_qs

import httpx
import pytest
from sqlalchemy import select

from app.routes.checkout import checkout_settings
from app.db.checkout_models import CheckoutOrder
from app.main import app
from app.services.checkout import CatalogItem, CheckoutError, account_access, start_checkout
from app.services.stripe_sandbox import StripeSandboxCheckout
from tests.google_fake import csrf_token, sign_in
from tests.integration.test_checkout_recipe import (
    completed,
    event as mock_event,
    invoice,
    refund as mock_refund,
)

SECRET = b"whsec_synthetic_endpoint_secret_only_123456"
# These events use their own dedicated endpoint secret.


def event(kind, obj, event_id="evt_sample"):
    return mock_event(kind, obj, event_id, created=int(time.time()))


def refund(payment_id, amount, *, event_id):
    payload = mock_refund(payment_id, amount, event_id=event_id)
    payload["created"] = int(time.time())
    return payload


class StripeTransport:
    def __init__(self):
        self.requests = []
        self.sessions = {}
        self.fail_creates = 0
        self.price_change = {}
        self.response_change = {}

    def __call__(self, request):
        self.requests.append(request)
        assert request.url.host == "api.stripe.com"
        assert request.headers["stripe-version"] == "2024-06-20"
        if request.url.path.startswith("/v1/prices/"):
            price = request.url.path.rsplit("/", 1)[1]
            monthly = price == "price_test_month"
            return httpx.Response(
                200,
                json={
                    "id": price,
                    "object": "price",
                    "livemode": False,
                    "active": True,
                    "unit_amount": 202 if monthly else 101,
                    "currency": "usd",
                    "type": "recurring" if monthly else "one_time",
                    "recurring": {"interval": "month"} if monthly else None,
                    **self.price_change,
                },
            )
        if request.method == "POST":
            params = {key: values[0] for key, values in parse_qs(request.content.decode()).items()}
            key = request.headers["idempotency-key"]
            if key not in self.sessions:
                session = {
                    "id": "cs_test_" + str(len(self.sessions) + 1),
                    "object": "checkout.session",
                    "livemode": False,
                    "url": "https://checkout.stripe.com/c/pay/cs_test_example",
                    "client_reference_id": params["client_reference_id"],
                    "metadata": {
                        k[9:-1]: v for k, v in params.items() if k.startswith("metadata[")
                    },
                    "mode": params["mode"],
                    "currency": "usd",
                    "amount_total": 101 if params["mode"] == "payment" else 202,
                    "success_url": params["success_url"],
                    "cancel_url": params["cancel_url"],
                    "payment_method_types": ["card"],
                    "line_items": {
                        "has_more": False,
                        "data": [{"quantity": 1, "price": {"id": params["line_items[0][price]"]}}],
                    },
                }
                self.sessions[key] = session
            if self.fail_creates:
                self.fail_creates -= 1
                raise httpx.ReadTimeout("synthetic ambiguous response", request=request)
            return httpx.Response(200, json=self.sessions[key] | self.response_change)
        session = next(s for s in self.sessions.values() if request.url.path.endswith(s["id"]))
        return httpx.Response(200, json=session | self.response_change)


@pytest.fixture
def sandbox(monkeypatch):
    from app.routes.checkout import checkout_db
    from tests.conftest import override_get_db

    monkeypatch.setitem(app.dependency_overrides, checkout_db, override_get_db)
    transport = StripeTransport()
    runtime = StripeSandboxCheckout(
        {
            "sample_once": CatalogItem("price_test_once", "payment", 101, "usd", "sample_access"),
            "sample_month": CatalogItem(
                "price_test_month", "subscription", 202, "usd", "sample_access"
            ),
        },
        secret_key="sk_test_synthetic_only",
        webhook_secret=SECRET.decode(),
        app_origin="https://app.example.test",
        success_url="https://app.example.test/billing/success",
        cancel_url="https://app.example.test/billing/cancel",
        transport=httpx.MockTransport(transport),
    )
    monkeypatch.setattr(checkout_settings, "mode", "stripe_sandbox")
    monkeypatch.setattr(app.state, "checkout_provider", runtime, raising=False)
    return runtime, transport


def sandbox_signed(payload):
    import hashlib
    import hmac
    import json

    now = int(time.time())
    payload = copy.deepcopy(payload)
    body = json.dumps(payload).encode()
    digest = hmac.new(SECRET, str(now).encode() + b"." + body, hashlib.sha256).hexdigest()
    return body, f"t={now},v1={digest}"


async def post_event(client, payload):
    body, signature = sandbox_signed(payload)
    return await client.post(
        "/api/billing/webhook", content=body, headers={"Stripe-Signature": signature}
    )


@pytest.mark.parametrize(
    "item,mode,price",
    [
        ("sample_once", "payment", "price_test_once"),
        ("sample_month", "subscription", "price_test_month"),
    ],
)
async def test_hosted_checkout_through_google_browser(
    sandbox, google, google_client, db_session, item, mode, price
):
    runtime, transport = sandbox
    await sign_in(google_client, google)
    headers = {"X-CSRF-Token": await csrf_token(google_client)}
    data = {"item_key": item, "request_key": "hosted"}
    response = await google_client.post("/api/billing/checkout", json=data, headers=headers)
    assert response.status_code == 201, response.text
    assert response.json()["checkout_url"].startswith("https://checkout.stripe.com/")
    assert response.json()["mock"] is False
    creates = [r for r in transport.requests if r.method == "POST"]
    params = parse_qs(creates[0].content.decode())
    assert params["payment_method_types[0]"] == ["card"]
    assert params["line_items[0][price]"] == [price]
    assert params["line_items[0][quantity]"] == ["1"]
    assert params["success_url"] == ["https://app.example.test/billing/success"]
    assert params["cancel_url"] == ["https://app.example.test/billing/cancel"]
    if mode == "payment":
        assert params["customer_creation"] == ["always"]
    await google_client.get("/billing/success?session_id=cs_test_untrusted")
    await google_client.get("/billing/cancel")
    assert (await google_client.get("/api/billing/access")).json()["entitlements"] == []
    assert (
        await google_client.post("/api/billing/checkout", json=data, headers=headers)
    ).json() == response.json()
    assert len([r for r in transport.requests if r.method == "POST"]) == 1
    order = await db_session.scalar(select(CheckoutOrder))
    obj = copy.deepcopy(next(iter(transport.sessions.values()))) | completed(order)
    bill = invoice(order, int(time.time()) + 3600) | {"object": "invoice", "livemode": False}
    bill["lines"]["data"][0]["period"]["start"] = int(time.time()) - 3600
    await db_session.rollback()
    paid_event = event("checkout.session.completed", obj)
    assert (await post_event(google_client, paid_event)).status_code == 200
    if mode == "subscription":
        assert (await google_client.get("/api/billing/access")).json()["entitlements"] == []
        assert (
            await post_event(google_client, event("invoice.paid", bill, "evt_invoice"))
        ).status_code == 200
    assert (await google_client.get("/api/billing/access")).json()["entitlements"] == [
        "sample_access"
    ]
    assert (await post_event(google_client, paid_event)).json()["outcome"] == "duplicate"


async def test_ambiguous_create_reuses_durable_key_and_stops_before_retention(
    sandbox, db_session, monkeypatch
):
    runtime, transport = sandbox
    transport.fail_creates = 2
    with pytest.raises(CheckoutError, match="provider_unavailable"):
        await start_checkout(db_session, runtime, "google:a", "sample_once", "retry")
    order = await db_session.scalar(select(CheckoutOrder))
    order_id = order.id
    assert order.session_id is None
    started = order.create_started_at
    await db_session.rollback()
    order = await start_checkout(db_session, runtime, "google:a", "sample_once", "retry")
    assert order.id == order_id and len(transport.sessions) == 1
    assert (
        len({r.headers["idempotency-key"] for r in transport.requests if r.method == "POST"}) == 1
    )
    transport.fail_creates = 2
    with pytest.raises(CheckoutError):
        await start_checkout(db_session, runtime, "google:a", "sample_once", "old")
    before = len(transport.requests)
    monkeypatch.setattr(runtime, "clock", lambda: started + 24 * 3600)
    with pytest.raises(CheckoutError, match="checkout_reconciliation_required"):
        await start_checkout(db_session, runtime, "google:a", "sample_once", "old")
    assert len(transport.requests) == before


@pytest.mark.parametrize(
    "change", [{"livemode": True}, {"unit_amount": 999}, {"type": "recurring"}, {"active": False}]
)
async def test_price_is_confirmed_before_checkout_create(sandbox, db_session, change):
    runtime, transport = sandbox
    transport.price_change = change
    with pytest.raises(CheckoutError, match="price_mismatch"):
        await start_checkout(db_session, runtime, "google:a", "sample_once", "price")
    assert not any(r.method == "POST" for r in transport.requests)


@pytest.mark.parametrize("key", ["sk_live_disallowed", "rk_live_disallowed", "pk_test_wrong", ""])
def test_live_keys_rejected_before_transport(sandbox, key):
    runtime, transport = sandbox
    with pytest.raises(ValueError):
        StripeSandboxCheckout(
            runtime.catalog,
            secret_key=key,
            webhook_secret=SECRET.decode(),
            app_origin="https://app.example.test",
            success_url=runtime.success_url,
            cancel_url=runtime.cancel_url,
            transport=httpx.MockTransport(transport),
        )
    assert transport.requests == []


@pytest.mark.parametrize(
    "url",
    [
        "https://evil.test/return",
        "//evil.test/return",
        "http://app.example.test/return",
        "https://app.example.test/return?next=https://evil.test",
        "https://user@app.example.test/return",
        "https://app.example.test/return#fragment",
    ],
)
def test_return_urls_are_exact_app_owned_paths(sandbox, url):
    runtime, transport = sandbox
    with pytest.raises(ValueError):
        StripeSandboxCheckout(
            runtime.catalog,
            secret_key="sk_test_fake",
            webhook_secret=SECRET.decode(),
            app_origin="https://app.example.test",
            success_url=url,
            cancel_url=runtime.cancel_url,
            transport=httpx.MockTransport(transport),
        )
    assert transport.requests == []


async def test_unknown_version_live_and_raw_tampering_rejected(sandbox, google_client):
    for change in (
        {"livemode": True},
        {"api_version": "2025-03-31.basil"},
        {"account": "acct_foreign"},
    ):
        result = await post_event(google_client, event("checkout.session.completed", {}) | change)
        assert result.status_code == 400
    body, sig = sandbox_signed(event("checkout.session.completed", {}))
    result = await google_client.post(
        "/api/billing/webhook", content=body + b" ", headers={"Stripe-Signature": sig}
    )
    assert result.status_code == 400


async def test_reconcile_uncertain_order_only_retrieves_and_checks_binding(sandbox, db_session):
    from app.services.checkout import reconcile_checkout

    runtime, transport = sandbox
    transport.fail_creates = 2
    with pytest.raises(CheckoutError):
        await start_checkout(db_session, runtime, "google:a", "sample_once", "uncertain")
    order = await db_session.scalar(select(CheckoutOrder))
    order_id = order.id
    await db_session.rollback()
    session = next(iter(transport.sessions.values()))
    transport.response_change = {"metadata": session["metadata"] | {"account_id": "foreign"}}
    with pytest.raises(CheckoutError, match="checkout_binding_mismatch"):
        await reconcile_checkout(db_session, runtime, order_id, session["id"])
    transport.response_change = {"url": None}  # An already completed session has no redirect URL.
    restored = await reconcile_checkout(db_session, runtime, order_id, session["id"])
    assert restored.session_id == session["id"]
    assert len([r for r in transport.requests if r.method == "POST"]) == 2
    assert (
        await account_access(db_session, "google:a") == []
    )  # Reconciliation is not payment proof.


@pytest.mark.parametrize(
    "field,value",
    [
        ("owner_id", "google:foreign"),
        ("account_id", "foreign"),
        ("price_id", "price_foreign"),
        ("order_id", "foreign"),
    ],
)
async def test_signed_checkout_metadata_must_match_server_order(
    sandbox, db_session, google_client, field, value
):
    runtime, transport = sandbox
    order = await start_checkout(db_session, runtime, "google:a", "sample_once", "bound")
    obj = copy.deepcopy(next(iter(transport.sessions.values()))) | completed(order)
    obj["metadata"][field] = value
    result = await post_event(google_client, event("checkout.session.completed", obj))
    assert result.status_code == 400 and result.json()["detail"] == "checkout_binding_mismatch"
    assert await account_access(db_session, "google:a") == []


@pytest.mark.parametrize(
    "change",
    [
        {"livemode": True},
        {"amount_total": 99},
        {"client_reference_id": "other"},
        {"success_url": "https://evil.test/"},
        {"url": "https://checkout.stripe.com.evil.test/"},
        {
            "line_items": {
                "has_more": False,
                "data": [{"quantity": 1, "price": {"id": "price_wrong"}}],
            }
        },
    ],
)
async def test_invalid_create_response_cannot_be_saved(sandbox, db_session, change):
    runtime, transport = sandbox
    transport.response_change = change
    with pytest.raises(CheckoutError):
        await start_checkout(db_session, runtime, "google:a", "sample_once", "response")
    order = await db_session.scalar(select(CheckoutOrder))
    assert order.session_id is None and order.checkout_url is None


async def test_sandbox_refund_renewal_ordering_and_cancellation(sandbox, db_session, google_client):
    runtime, transport = sandbox
    now = int(time.time())
    once = await start_checkout(db_session, runtime, "google:a", "sample_once", "once")
    once_obj = copy.deepcopy(list(transport.sessions.values())[0]) | completed(once)
    month = await start_checkout(db_session, runtime, "google:a", "sample_month", "month")
    month_obj = copy.deepcopy(list(transport.sessions.values())[1]) | completed(month)
    bill = invoice(month, now + 100) | {"object": "invoice", "livemode": False}
    bill["lines"]["data"][0]["period"]["start"] = now - 3600
    long = copy.deepcopy(bill) | {"id": "in_long", "payment_intent": "pi_long"}
    long["lines"]["data"][0]["period"]["end"] = now + 200
    early = event("invoice.paid", long, "evt_long")
    assert (await post_event(google_client, early)).status_code == 409
    # Expanded references normalize to the same account and payment IDs.
    once_obj["customer"] = {"id": "cus_sample"}
    once_event = event("checkout.session.completed", once_obj, "evt_once")
    assert (await post_event(google_client, once_event)).status_code == 200
    assert (
        await post_event(google_client, event("checkout.session.completed", month_obj))
    ).status_code == 200
    assert (await post_event(google_client, early)).status_code == 200
    assert (
        await post_event(google_client, event("invoice.paid", bill, "evt_short"))
    ).status_code == 200
    cancel = {
        "id": "sub_sample",
        "object": "subscription",
        "customer": "cus_sample",
        "livemode": False,
        "status": "canceled",
    }
    assert (
        await post_event(
            google_client, event("customer.subscription.deleted", cancel, "evt_cancel")
        )
    ).status_code == 200
    for payment, amount, eid in (
        ("pi_long", 202, "evt_refund_long"),
        (once_obj["payment_intent"], 101, "evt_refund_once"),
    ):
        payload = refund(payment, amount, event_id=eid)
        payload["data"]["object"]["object"] = "refund"
        assert (await post_event(google_client, payload)).status_code == 200
    replay = copy.deepcopy(once_event) | {"id": "evt_replay_once"}
    assert (await post_event(google_client, replay)).status_code == 200
    assert await account_access(db_session, "google:a", now=now + 99) == ["sample_access"]
    assert await account_access(db_session, "google:a", now=now + 100) == []


async def test_transport_retries_are_bounded_and_terminal_errors_do_not_retry(sandbox, db_session):
    runtime, transport = sandbox
    calls = []

    def unavailable(request):
        calls.append(request)
        return httpx.Response(429)

    runtime.transport = httpx.MockTransport(unavailable)
    with pytest.raises(CheckoutError, match="provider_unavailable"):
        await start_checkout(db_session, runtime, "google:a", "sample_once", "rate-limited")
    assert len(calls) == 2
    calls.clear()

    def rejected(request):
        calls.append(request)
        return httpx.Response(401, json={"error": "synthetic"})

    runtime.transport = httpx.MockTransport(rejected)
    with pytest.raises(CheckoutError, match="provider_rejected"):
        await start_checkout(db_session, runtime, "google:a", "sample_once", "rejected")
    assert len(calls) == 1


async def test_retry_cutoff_is_rechecked_immediately_before_post(sandbox, db_session):
    runtime, transport = sandbox
    started = int(time.time())
    runtime.clock = lambda: started

    def slow_price_response(request):
        response = transport(request)
        runtime.clock = lambda: started + 24 * 3600
        return response

    runtime.transport = httpx.MockTransport(slow_price_response)
    with pytest.raises(CheckoutError, match="checkout_reconciliation_required"):
        await start_checkout(db_session, runtime, "google:a", "sample_once", "cutoff")
    assert len(transport.requests) == 1 and transport.requests[0].method == "GET"


async def test_process_restart_keeps_original_create_parameters(sandbox, db_session):
    runtime, transport = sandbox
    transport.fail_creates = 2
    with pytest.raises(CheckoutError):
        await start_checkout(db_session, runtime, "google:a", "sample_once", "restart")
    restarted = StripeSandboxCheckout(
        runtime.catalog,
        secret_key="sk_test_synthetic_only",
        webhook_secret=SECRET.decode(),
        app_origin="https://app.example.test",
        success_url="https://app.example.test/new-success",
        cancel_url="https://app.example.test/new-cancel",
        transport=httpx.MockTransport(transport),
    )
    result = await start_checkout(db_session, restarted, "google:a", "sample_once", "restart")
    creates = [r for r in transport.requests if r.method == "POST"]
    assert len(creates) == 3 and len(transport.sessions) == 1
    assert len({r.content for r in creates}) == 1
    assert result.success_url == "https://app.example.test/billing/success"


@pytest.mark.parametrize(
    "kind,obj",
    [
        ("unhandled", {"object": "invoice"}),
        ("invoice.paid", {"object": "thin_event"}),
        ("invoice.paid", {"object": "invoice", "livemode": True}),
        ("invoice.paid", {"object": "invoice", "application": "ca_foreign"}),
        ("invoice.paid", {"object": "invoice", "on_behalf_of": "acct_foreign"}),
    ],
)
async def test_unsupported_snapshot_shapes_are_rejected(sandbox, google_client, kind, obj):
    assert (await post_event(google_client, event(kind, obj))).status_code == 400

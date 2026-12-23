"""Durable Checkout orders, signed event handling, and source-scoped access."""

import hashlib
import hmac
import json
import re
import time
import uuid
from dataclasses import dataclass

from sqlalchemy import or_, select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.ext.asyncio import AsyncSession

from app.db.checkout_models import CheckoutAccount, CheckoutEvent, CheckoutGrant, CheckoutOrder
from app.db.models import UserProfile

MAX_BODY_BYTES = 65536
MOCK_API_VERSION = "2024-06-20"


class CheckoutError(Exception):
    def __init__(self, detail: str, status: int = 400):
        self.detail = detail
        self.status = status
        super().__init__(detail)


@dataclass(frozen=True)
class CatalogItem:
    price_id: str
    mode: str
    amount: int
    currency: str
    entitlement: str

    def __post_init__(self):
        if (
            self.mode not in {"payment", "subscription"}
            or type(self.amount) is not int
            or self.amount <= 0
            or not re.fullmatch(r"[a-z]{3}", self.currency)
            or not re.fullmatch(r"price_[A-Za-z0-9_-]{1,90}", self.price_id)
            or not re.fullmatch(r"[a-z][a-z0-9_-]{0,79}", self.entitlement)
        ):
            raise ValueError("Invalid catalog item")


class MockCheckout:
    """An injected catalog and synthetic signing secret, never provider credentials."""

    provider_mode = "mock"

    def __init__(
        self,
        catalog: dict[str, CatalogItem],
        signing_secret: bytes,
        *,
        account_resolver=None,
        sdk_verifier=None,
    ):
        if len(signing_secret) < 32:
            raise ValueError("Use at least 32 synthetic signing bytes")
        from app.services.stripe_test_verifier import StripeTestVerifier

        if sdk_verifier is not None and not isinstance(sdk_verifier, StripeTestVerifier):
            raise ValueError("Use the offline official SDK verifier for stripe_test mode")
        self.account_resolver = account_resolver
        self.sdk_verifier = sdk_verifier
        self.catalog = dict(catalog)
        self.signing_secret = signing_secret

    def verify(self, body: bytes, signature: str, *, now: int | None = None) -> dict:
        if len(body) > MAX_BODY_BYTES or len(signature) > 4096:
            raise CheckoutError("invalid_webhook")
        if self.sdk_verifier is not None:
            try:
                self.sdk_verifier.verify(body, signature)
            except Exception:  # noqa: BLE001 -- do not leak verifier or payload details
                raise CheckoutError("invalid_signature") from None
        # Verify the exact bytes before parsing JSON. Accept multiple v1 signatures.
        fields = [part.strip().partition("=") for part in signature.split(",")]
        timestamps = [value for key, sep, value in fields if key == "t" and sep]
        signatures = [value for key, sep, value in fields if key == "v1" and sep]
        if len(timestamps) != 1 or not re.fullmatch(r"[0-9]{1,12}", timestamps[0]):
            raise CheckoutError("invalid_signature")
        stamp = int(timestamps[0])
        clock = int(time.time()) if now is None else now
        if abs(clock - stamp) > 300:
            raise CheckoutError("expired_signature")
        expected = hmac.new(
            self.signing_secret, timestamps[0].encode() + b"." + body, hashlib.sha256
        ).hexdigest()
        if not any(s.isascii() and hmac.compare_digest(expected, s) for s in signatures):
            raise CheckoutError("invalid_signature")
        try:
            event = json.loads(body)
            if (
                not isinstance(event, dict)
                or event.get("livemode") is not False
                or event.get("api_version") != MOCK_API_VERSION
                or "account" in event
                or type(event.get("created")) is not int
                or not 0 <= event["created"] <= clock + 300
                or not isinstance(event.get("type"), str)
                or not isinstance(event.get("data", {}).get("object"), dict)
            ):
                raise ValueError
            _identifier(event["id"], "evt_")
        except (ValueError, KeyError, TypeError, AttributeError, RecursionError):
            raise CheckoutError("invalid_event") from None
        return event


def _identifier(value, prefix: str) -> str:
    if not isinstance(value, str) or not re.fullmatch(re.escape(prefix) + r"[\w-]{1,90}", value):
        raise CheckoutError("invalid_object_id")
    return value


def _same_request(order: CheckoutOrder, item_key: str) -> CheckoutOrder:
    if order.item_key != item_key:
        raise CheckoutError("idempotency_conflict", 409)
    return order


async def _account_binding(db, provider, owner_id):
    resolved_id = (
        await provider.account_resolver(db, owner_id) if provider.account_resolver else owner_id
    )
    if not isinstance(resolved_id, str) or not 1 <= len(resolved_id) <= 300:
        raise CheckoutError("invalid_account_binding")
    binding = await db.get(CheckoutAccount, owner_id)
    if binding and binding.account_id != resolved_id:
        raise CheckoutError("account_binding_conflict", 409)
    if not binding:
        binding = CheckoutAccount(owner_id=owner_id, account_id=resolved_id)
        db.add(binding)
        await db.flush()
    return binding


async def start_checkout(
    db: AsyncSession, provider: MockCheckout, account_id: str, item_key: str, request_key: str
) -> CheckoutOrder:
    """Commit an order before provider I/O; retries use its immutable snapshot."""
    query = select(CheckoutOrder).where(
        CheckoutOrder.account_id == account_id, CheckoutOrder.request_key == request_key
    )
    try:
        async with db.begin():
            # Matches Bootstrap's automatic profile creation on authenticated requests.
            if await db.get(UserProfile, account_id) is None:
                db.add(UserProfile(user_id=account_id))
                await db.flush()
            await _account_binding(db, provider, account_id)
            order = await db.scalar(query)
            if order:
                _same_request(order, item_key)
            else:
                item = provider.catalog.get(item_key)
                if item is None:
                    raise CheckoutError("unknown_item", 404)
                order_id = str(uuid.uuid4())
                hosted = provider.provider_mode == "stripe_sandbox"
                order = CheckoutOrder(
                    id=order_id,
                    account_id=account_id,
                    request_key=request_key,
                    item_key=item_key,
                    price_id=item.price_id,
                    mode=item.mode,
                    amount=item.amount,
                    currency=item.currency,
                    entitlement=item.entitlement,
                    provider_mode=provider.provider_mode,
                    session_id=None if hosted else "cs_mock_" + order_id,
                    create_started_at=int(provider.clock()) if hosted else None,
                    success_url=provider.success_url if hosted else None,
                    cancel_url=provider.cancel_url if hosted else None,
                )
                db.add(order)
                await db.flush()
            order_id = order.id
    except IntegrityError:
        # Re-read after a concurrent profile, account, or request insertion.
        async with db.begin():
            order = await db.scalar(query)
            if order is None:
                raise CheckoutError("checkout_retry", 409) from None
            _same_request(order, item_key)
            await _account_binding(db, provider, account_id)
            order_id = order.id
    order_query = select(CheckoutOrder).where(CheckoutOrder.id == order_id)
    async with db.begin():
        order = await db.scalar(order_query.execution_options(populate_existing=True))
        if order.provider_mode != provider.provider_mode:
            raise CheckoutError("checkout_mode_conflict", 409)
        if provider.provider_mode != "stripe_sandbox" or order.session_id:
            return order
        binding = await db.get(CheckoutAccount, account_id)
        # Stripe uses only immutable reservation fields. Release the DB connection
        # before transport. Concurrent creates use the same Stripe idempotency key.
        db.expunge(order)
        db.expunge(binding)
    session = await provider.create_session(order, binding)
    async with db.begin():
        order = await db.scalar(
            order_query.with_for_update().execution_options(populate_existing=True)
        )
        if order.session_id is None:
            order.session_id, order.checkout_url = session["id"], session["url"]
        elif order.session_id != session["id"]:
            raise CheckoutError("checkout_mismatch", 409)
    return order


async def reconcile_checkout(db, provider, order_id: str, session_id: str):
    """Operator recovery: retrieve a known session and validate it; never create one."""
    if provider.provider_mode != "stripe_sandbox":
        raise CheckoutError("sandbox_required")
    async with db.begin():
        order = await db.scalar(
            select(CheckoutOrder).where(CheckoutOrder.id == order_id).with_for_update()
        )
        if order is None or order.provider_mode != "stripe_sandbox":
            raise CheckoutError("unknown_checkout", 404)
        if order.session_id and order.session_id != session_id:
            raise CheckoutError("checkout_mismatch", 409)
        binding = await db.get(CheckoutAccount, order.account_id)
        session = await provider.retrieve_session(order, binding, session_id)
        order.session_id, order.checkout_url = session["id"], session.get("url")
    return order


def checkout_metadata(order, binding):
    return {
        "order_id": order.id,
        "owner_id": order.account_id,
        "account_id": binding.account_id,
        "price_id": order.price_id,
    }


def check_checkout_binding(obj, order, binding):
    if (
        binding is None
        or obj.get("client_reference_id") != order.id
        or obj.get("metadata") != checkout_metadata(order, binding)
    ):
        raise CheckoutError("checkout_binding_mismatch")


async def accept_webhook(
    db: AsyncSession,
    provider: MockCheckout,
    body: bytes,
    signature: str,
    *,
    now: int | None = None,
) -> str:
    event = provider.verify(body, signature, now=now)
    # Canonical JSON accepts a retry whose insignificant whitespace changed.
    digest = hashlib.sha256(
        json.dumps(event, sort_keys=True, separators=(",", ":")).encode()
    ).hexdigest()
    if provider.provider_mode == "stripe_sandbox":
        event = provider.normalize_event(event)
    try:
        async with db.begin():
            receipt = CheckoutEvent(event_id=event["id"], digest=digest, outcome="pending")
            db.add(receipt)
            await db.flush()  # Unique event ID serializes concurrent delivery of this event.
            receipt.outcome = await _apply_event(db, event)
        return receipt.outcome
    except IntegrityError:
        prior = await db.get(CheckoutEvent, event["id"])
        if prior and hmac.compare_digest(prior.digest, digest):
            return "duplicate"
        raise CheckoutError("event_conflict_or_retry", 409) from None


async def _apply_event(db: AsyncSession, event: dict) -> str:
    kind = event["type"]
    obj = event["data"]["object"]
    if kind in {"checkout.session.completed", "checkout.session.async_payment_succeeded"}:
        session_id = _identifier(obj.get("id"), "cs_")
        order = await db.scalar(
            select(CheckoutOrder).where(CheckoutOrder.session_id == session_id).with_for_update()
        )
        if order is None:
            raise CheckoutError("unknown_checkout_retry", 409)
        if order.provider_mode == "stripe_sandbox":
            check_checkout_binding(obj, order, await db.get(CheckoutAccount, order.account_id))
        if (
            obj.get("mode") != order.mode
            or type(obj.get("amount_total")) is not int
            or obj["amount_total"] != order.amount
            or obj.get("currency") != order.currency
        ):
            raise CheckoutError("checkout_mismatch")
        customer = _identifier(obj.get("customer"), "cus_")
        if order.customer_id and order.customer_id != customer:
            raise CheckoutError("customer_mismatch")
        order.customer_id = customer
        if order.mode == "subscription":
            subscription = _identifier(obj.get("subscription"), "sub_")
            if order.subscription_id and order.subscription_id != subscription:
                raise CheckoutError("subscription_mismatch")
            order.subscription_id = subscription
            return "subscription_bound"  # Completion alone never grants recurring access.
        if obj.get("payment_status") != "paid":
            return "unpaid"
        order.paid = True
        await record_grant(db, order, obj["id"], obj.get("payment_intent"), None)
        return "access_updated"
    if kind in {"refund.created", "refund.updated"}:
        _identifier(obj.get("id"), "re_")
        if obj.get("status") != "succeeded":
            return "ignored"
        payment = _identifier(obj.get("payment_intent"), "pi_")
        order_id = await db.scalar(
            select(CheckoutGrant.order_id).where(CheckoutGrant.payment_id == payment)
        )
        if order_id is None:
            raise CheckoutError("unbound_refund_retry", 409)
        await db.scalar(select(CheckoutOrder).where(CheckoutOrder.id == order_id).with_for_update())
        grant = await db.scalar(
            select(CheckoutGrant)
            .where(CheckoutGrant.payment_id == payment)
            .execution_options(populate_existing=True)
        )
        if (
            type(obj.get("amount")) is not int
            or obj["amount"] != grant.amount
            or obj.get("currency") != grant.currency
        ):
            raise CheckoutError("refund_mismatch")
        grant.revoked_at = grant.revoked_at or event["created"]
        return "source_revoked"
    if kind not in {
        "invoice.paid",
        "customer.subscription.updated",
        "customer.subscription.deleted",
    }:
        return "ignored"
    # Both adapters reduce the pinned pre-Basil Invoice shape.
    subscription = _identifier(
        obj.get("subscription") if kind == "invoice.paid" else obj.get("id"), "sub_"
    )
    order = await db.scalar(
        select(CheckoutOrder).where(CheckoutOrder.subscription_id == subscription).with_for_update()
    )
    if order is None:
        # Roll back the receipt too; delivery can retry after checkout binds the subscription.
        raise CheckoutError("unbound_subscription_retry", 409)
    if obj.get("customer") != order.customer_id:
        raise CheckoutError("customer_mismatch")
    if kind == "invoice.paid":
        _identifier(obj.get("id"), "in_")
        try:
            lines = obj["lines"]
            (line,) = lines["data"]
            end = line["period"]["end"]
            start = line["period"]["start"]
            valid = (
                obj.get("status") == "paid"
                and obj.get("paid") is True
                and obj.get("paid_out_of_band", False) is False
                and type(obj.get("amount_paid")) is int
                and obj["amount_paid"] == order.amount
                and obj.get("currency") == order.currency
                and lines.get("has_more") is False
                and line["price"]["id"] == order.price_id
                and type(line.get("quantity")) is int
                and line["quantity"] == 1
                and line.get("subscription") == subscription
                and line.get("proration") is False
                and type(start) is int
                and type(end) is int
                and 0 <= start < end <= 2**63 - 1
            )
        except (KeyError, TypeError, ValueError):
            valid = False
        if not valid:
            raise CheckoutError("invoice_mismatch")
        # Delayed invoices cannot shorten the already recorded paid-through date.
        order.paid_until = max(order.paid_until, end)
        await record_grant(db, order, obj["id"], obj.get("payment_intent"), end)
        return "access_updated"
    if kind == "customer.subscription.deleted":
        order.subscription_status = "canceled"  # Terminal even if delivered out of order.
        order.status_at = max(order.status_at, event["created"])
        return "paid_period_retained"
    status = obj.get("status")
    if not isinstance(status, str) or status not in {
        "active",
        "trialing",
        "past_due",
        "unpaid",
        "paused",
        "canceled",
        "incomplete",
        "incomplete_expired",
    }:
        raise CheckoutError("invalid_subscription_status")
    if order.subscription_status == "canceled" or event["created"] < order.status_at:
        return "stale"
    if event["created"] == order.status_at and status == "active":
        return "stale"  # On equal timestamps, a restrictive status wins.
    order.subscription_status = status
    order.status_at = event["created"]
    return "access_updated"


async def record_grant(db, order, source_id, payment_id, valid_until):
    payment_id = _identifier(payment_id, "pi_")
    binding = await db.get(CheckoutAccount, order.account_id)
    if binding is None:
        raise CheckoutError("account_binding_required", 409)
    prior = await db.get(CheckoutGrant, ("stripe_test", source_id))
    if prior:
        if (
            prior.order_id != order.id
            or prior.payment_id != payment_id
            or prior.valid_until != valid_until
            or prior.account_id != binding.account_id
        ):
            raise CheckoutError("source_conflict", 409)
        return  # Replayed payment cannot undo a confirmed source refund.
    db.add(
        CheckoutGrant(
            provider="stripe_test",
            source_id=source_id,
            account_id=binding.account_id,
            owner_id=order.account_id,
            order_id=order.id,
            feature_key=order.entitlement,
            payment_id=payment_id,
            amount=order.amount,
            currency=order.currency,
            valid_until=valid_until,
        )
    )
    await db.flush()


async def grant_snapshots(db, account_id: str) -> list[dict]:
    rows = await db.scalars(select(CheckoutGrant).where(CheckoutGrant.account_id == account_id))
    return [
        {
            "provider": row.provider,
            "source_id": row.source_id,
            "account_id": row.account_id,
            "owner_id": row.owner_id,
            "feature_key": row.feature_key,
            "valid_until": row.valid_until,
            "revoked_at": row.revoked_at,
        }
        for row in rows
    ]


async def account_access(db: AsyncSession, account_id: str, *, now: int | None = None) -> list[str]:
    clock = int(time.time()) if now is None else now
    rows = await db.scalars(
        select(CheckoutGrant.feature_key).where(
            CheckoutGrant.account_id == account_id,
            CheckoutGrant.revoked_at.is_(None),
            or_(CheckoutGrant.valid_until.is_(None), CheckoutGrant.valid_until > clock),
        )
    )
    return sorted(set(rows))

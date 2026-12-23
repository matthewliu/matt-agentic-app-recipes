"""Test-mode hosted Checkout. All provider I/O stays behind this bounded adapter."""

import asyncio
import copy
import re
import time
from urllib.parse import urlsplit

import httpx

from app.services.checkout import (
    MOCK_API_VERSION,
    CheckoutError,
    MockCheckout,
    _identifier,
    check_checkout_binding,
    checkout_metadata,
)
from app.services.stripe_test_verifier import StripeTestVerifier

STRIPE_API_VERSION = MOCK_API_VERSION  # 2024-06-20 snapshot events, not thin notifications.
CREATE_RETRY_SECONDS = 23 * 3600  # Stripe may prune v1 idempotency keys after 24 hours.
SUPPORTED_EVENTS = {
    "checkout.session.completed": "checkout.session",
    "checkout.session.async_payment_succeeded": "checkout.session",
    "invoice.paid": "invoice",
    "customer.subscription.updated": "subscription",
    "customer.subscription.deleted": "subscription",
    "refund.created": "refund",
    "refund.updated": "refund",
}


def _return_urls(origin, *urls):
    parsed = urlsplit(origin)
    if (
        parsed.scheme != "https"
        or not parsed.hostname
        or parsed.username
        or parsed.password
        or parsed.path
        or parsed.query
        or parsed.fragment
        or parsed.netloc != parsed.hostname
    ):
        raise ValueError("Use the exact HTTPS app origin without a path or trailing slash")
    for url in urls:
        part = urlsplit(url)
        if (
            part.scheme != "https"
            or part.netloc != parsed.netloc
            or not part.path.startswith("/")
            or part.query
            or part.fragment
            or "\\" in url
            or any(c.isspace() for c in url)
            or any(segment in {".", ".."} for segment in part.path.split("/"))
        ):
            raise ValueError("Return URLs must be fixed HTTPS paths on the app origin")


class StripeSandboxCheckout(MockCheckout):
    provider_mode = "stripe_sandbox"

    def __init__(
        self,
        catalog,
        *,
        secret_key,
        webhook_secret,
        app_origin,
        success_url,
        cancel_url,
        account_resolver=None,
        transport=None,
    ):
        # Validate before constructing any client or allowing a transport call.
        if not re.fullmatch(r"sk_test_[A-Za-z0-9_]+", secret_key):
            raise ValueError("A Stripe sandbox secret key is required; live keys are refused")
        if not re.fullmatch(r"whsec_[A-Za-z0-9_]{26,}", webhook_secret):
            raise ValueError("A dedicated sandbox endpoint signing secret is required")
        _return_urls(app_origin, success_url, cancel_url)
        super().__init__(
            catalog,
            webhook_secret.encode("ascii"),
            account_resolver=account_resolver,
            sdk_verifier=StripeTestVerifier(webhook_secret.encode("ascii")),
        )
        self.secret_key = secret_key
        self.success_url = success_url
        self.cancel_url = cancel_url
        self.transport = transport
        self.clock = time.time

    async def _request(self, method, path, *, data=None, key=None, deadline=None, params=None):
        headers = {
            "Authorization": "Bearer " + self.secret_key,
            "Stripe-Version": STRIPE_API_VERSION,
        }
        if key:
            headers["Idempotency-Key"] = key
        async with httpx.AsyncClient(
            base_url="https://api.stripe.com",
            headers=headers,
            timeout=10,
            follow_redirects=False,
            trust_env=False,
            transport=self.transport,
        ) as client:
            for attempt in range(2):
                if deadline is not None and self.clock() >= deadline:
                    raise CheckoutError("checkout_reconciliation_required", 409)
                try:
                    async with asyncio.timeout(10):
                        response = await client.request(method, path, data=data, params=params)
                except (httpx.TransportError, TimeoutError):
                    response = None
                if response is not None and response.status_code == 200:
                    try:
                        value = response.json()
                        if not isinstance(value, dict):
                            raise ValueError
                        return value
                    except ValueError:
                        raise CheckoutError("invalid_provider_response", 502) from None
                if response is not None and response.status_code not in {
                    409,
                    429,
                    500,
                    502,
                    503,
                    504,
                }:
                    raise CheckoutError("provider_rejected", 502)
                if attempt == 0:
                    await asyncio.sleep(0.1)
        raise CheckoutError("provider_unavailable", 503)

    async def create_session(self, order, binding):
        deadline = order.create_started_at + CREATE_RETRY_SECONDS
        if self.clock() >= deadline:
            raise CheckoutError("checkout_reconciliation_required", 409)
        price = await self._request("GET", "/v1/prices/" + _identifier(order.price_id, "price_"))
        if (
            price.get("object") != "price"
            or price.get("id") != order.price_id
            or price.get("livemode") is not False
            or price.get("active") is not True
            or type(price.get("unit_amount")) is not int
            or price["unit_amount"] != order.amount
            or price.get("currency") != order.currency
            or price.get("type") != ("one_time" if order.mode == "payment" else "recurring")
            or (order.mode == "subscription" and not isinstance(price.get("recurring"), dict))
        ):
            raise CheckoutError("price_mismatch", 409)
        data = {
            "mode": order.mode,
            "line_items[0][price]": order.price_id,
            "line_items[0][quantity]": "1",
            "payment_method_types[0]": "card",
            "success_url": order.success_url,
            "cancel_url": order.cancel_url,
            "client_reference_id": order.id,
            "expand[0]": "line_items",
        }
        metadata = checkout_metadata(order, binding)
        for name, value in metadata.items():
            data[f"metadata[{name}]"] = value
        if order.mode == "payment":
            data["customer_creation"] = "always"
        session = await self._request(
            "POST",
            "/v1/checkout/sessions",
            data=data,
            key="recipe-checkout-" + order.id,
            deadline=deadline,
        )
        self._validate_session(session, order, binding, require_url=True)
        return session

    async def retrieve_session(self, order, binding, session_id):
        session_id = _identifier(session_id, "cs_test_")
        session = await self._request(
            "GET", "/v1/checkout/sessions/" + session_id, params={"expand[]": "line_items"}
        )
        if session.get("id") != session_id:
            raise CheckoutError("checkout_mismatch")
        self._validate_session(session, order, binding, require_url=False)
        return session

    def _validate_session(self, session, order, binding, *, require_url):
        _identifier(session.get("id"), "cs_test_")
        check_checkout_binding(session, order, binding)
        try:
            (line,) = session["line_items"]["data"]
            valid = (
                session.get("object") == "checkout.session"
                and session.get("livemode") is False
                and session.get("mode") == order.mode
                and type(session.get("amount_total")) is int
                and session["amount_total"] == order.amount
                and session.get("currency") == order.currency
                and session.get("success_url") == order.success_url
                and session.get("cancel_url") == order.cancel_url
                and session.get("payment_method_types") == ["card"]
                and session["line_items"].get("has_more") is False
                and line["price"]["id"] == order.price_id
                and type(line.get("quantity")) is int
                and line["quantity"] == 1
            )
        except (KeyError, TypeError, ValueError):
            valid = False
        if not valid:
            raise CheckoutError("checkout_mismatch", 502)
        url = session.get("url")
        if url is None and not require_url:
            return  # Completed/expired sessions can be reconciled without a redirect URL.
        if not isinstance(url, str):
            raise CheckoutError("invalid_checkout_url", 502)
        parsed = urlsplit(url)
        if parsed.scheme != "https" or parsed.netloc != "checkout.stripe.com" or not parsed.path:
            raise CheckoutError("invalid_checkout_url", 502)

    def normalize_event(self, event):
        """Translate only the pinned snapshot contract into the grant reducer's shape."""
        obj = event["data"]["object"]
        expected = SUPPORTED_EVENTS.get(event["type"])
        if expected is None:
            raise CheckoutError("unsupported_event")
        if (
            obj.get("object") != expected
            or obj.get("livemode", False) is not False
            or obj.get("on_behalf_of") is not None
            or obj.get("application") is not None
        ):
            raise CheckoutError("unsupported_event_shape")
        normalized = copy.deepcopy(event)
        obj = normalized["data"]["object"]
        # Expandable Stripe references may arrive as IDs or expanded objects.
        for name in ("customer", "subscription", "payment_intent"):
            if isinstance(obj.get(name), dict):
                obj[name] = obj[name].get("id")
        if expected == "checkout.session":
            _identifier(obj.get("id"), "cs_test_")
        return normalized

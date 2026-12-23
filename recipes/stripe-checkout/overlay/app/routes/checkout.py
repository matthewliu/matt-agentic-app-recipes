"""Opt-in, browser-only billing routes; webhook auth is separate."""

from typing import ClassVar

from fastapi import APIRouter, Depends, HTTPException, Request, Response
from pydantic import BaseModel, ConfigDict, Field
from sqlalchemy.ext.asyncio import AsyncSession

from app.auth.middleware import validate_token
from app.config import FileConfigSettings
from app.db.checkout_models import CheckoutAccount
from app.db.engine import get_db
from app.services.checkout import (
    MAX_BODY_BYTES,
    CheckoutError,
    MockCheckout,
    accept_webhook,
    account_access,
    start_checkout,
)

class CheckoutSettings(FileConfigSettings):
    config_section: ClassVar[str] = "checkout"
    mode: str = ""
    once_price_id: str = ""
    monthly_price_id: str = ""


checkout_settings = CheckoutSettings()

router = APIRouter(prefix="/billing", tags=["billing"], include_in_schema=False)


class CheckoutRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")
    item_key: str = Field(pattern=r"^[a-z][a-z0-9_-]{0,79}$")
    request_key: str = Field(pattern=r"^[a-zA-Z0-9_-]{1,80}$")


def mock_provider(request: Request) -> MockCheckout:
    from app.services.stripe_sandbox import StripeSandboxCheckout

    mode = checkout_settings.mode
    if mode == "stripe_sandbox":
        provider = getattr(request.app.state, "checkout_provider", None)
        if not isinstance(provider, StripeSandboxCheckout):
            raise HTTPException(503, "checkout_disabled")
        return provider
    provider = getattr(request.app.state, "checkout_mock", None)
    if (
        mode not in {"mock", "stripe_test"}
        or not isinstance(provider, MockCheckout)
        or isinstance(provider, StripeSandboxCheckout)
        or (mode == "stripe_test" and provider.sdk_verifier is None)
    ):
        raise HTTPException(503, "checkout_disabled")
    return provider


def browser_only(request: Request):
    if "authorization" in request.headers:
        raise HTTPException(403, "browser_session_required")


async def browser_owner(
    request: Request,
    browser=Depends(browser_only),
    claims: dict = Depends(validate_token),
) -> str:
    if claims.get("auth_method") not in {"session", "customer"}:
        raise HTTPException(403, "browser_session_required")
    return claims["sub"]


async def checkout_db():
    # Separate from the read-only authentication dependency's session/transaction.
    async for db in get_db():
        yield db


@router.post("/checkout", status_code=201)
async def checkout(
    data: CheckoutRequest,
    response: Response,
    provider: MockCheckout = Depends(mock_provider),
    account_id: str = Depends(browser_owner),
    db: AsyncSession = Depends(checkout_db),
):
    response.headers["Cache-Control"] = "no-store"
    try:
        order = await start_checkout(db, provider, account_id, data.item_key, data.request_key)
    except CheckoutError as exc:
        raise HTTPException(exc.status, exc.detail) from None
    return {
        "session_id": order.session_id,
        "mode": order.mode,
        "checkout_url": order.checkout_url,
        "mock": provider.provider_mode == "mock",
    }


@router.get("/access")
async def access(
    response: Response,
    provider: MockCheckout = Depends(mock_provider),
    account_id: str = Depends(browser_owner),
    db: AsyncSession = Depends(checkout_db),
):
    response.headers["Cache-Control"] = "no-store"
    binding = await db.get(CheckoutAccount, account_id)
    return {
        "entitlements": await account_access(db, binding.account_id) if binding else [],
        "account_id": binding.account_id if binding else None,
        "mock": provider.provider_mode == "mock",
    }


@router.post("/webhook")
async def webhook(
    request: Request,
    response: Response,
    provider: MockCheckout = Depends(mock_provider),
    db: AsyncSession = Depends(get_db),
):
    response.headers["Cache-Control"] = "no-store"
    body = bytearray()
    async for chunk in request.stream():
        body.extend(chunk)
        if len(body) > MAX_BODY_BYTES:
            raise HTTPException(413, "webhook_too_large")
    signatures = request.headers.getlist("stripe-signature")
    if len(signatures) != 1:
        raise HTTPException(400, "invalid_signature")
    try:
        outcome = await accept_webhook(db, provider, bytes(body), signatures[0])
    except CheckoutError as exc:
        raise HTTPException(exc.status, exc.detail) from None
    return {"outcome": outcome}

"""The customer browser session: state, owner confirmation, restore, deletion, sign-out.

The routes of each sign-in method are in `app/customer_methods/`.
"""

import hmac
import re
import secrets
from typing import Literal

from fastapi import APIRouter, Depends, HTTPException, Request, Response
from pydantic import BaseModel, ConfigDict
from sqlalchemy.ext.asyncio import AsyncSession

from app.auth import customer
from app.auth.middleware import base_url
from app.customer_methods import flow, load
from app.db.customer_models import CustomerIntent
from app.db.engine import get_db
from app.services import customer_deletion
from app.services.customer_identity import claim_intent

router = APIRouter(prefix="/auth/customer", tags=["customer-auth"], include_in_schema=False)
for method in load():
    router.include_router(method.router)


class Deletion(BaseModel):
    model_config = ConfigDict(extra="forbid")
    # The customer confirmed on a separate step.
    confirm: Literal[True]


@router.post("/link/verify", status_code=204)
async def link_verify(data: flow.Verify, request: Request, db: AsyncSession = Depends(get_db)):
    config = customer.runtime(request)
    customer.check_csrf(request, config.origin)
    success = False
    candidate = data.code if re.fullmatch(r"[0-9]{8}", data.code) else "invalid"
    async with db.begin():
        pending = await db.get(CustomerIntent, data.intent_id)
        if pending and pending.purpose == "link":
            intent = await claim_intent(
                db, config, data.intent_id, request.session.get(customer.FLOW, ""), pending.kind,
                max_attempts=4,
            )
            if (
                intent
                and intent.step_up_verified_at is None
                and hmac.compare_digest(
                    intent.step_up_hash or "", config.mac(f"owner:{data.intent_id}:{candidate}")
                )
                and await flow.valid_target(request, db, config, intent, require_step_up=False)
            ):
                intent.step_up_verified_at = config.now()
                success = True
    if not success:
        raise HTTPException(401, "verification_failed")
    return flow.private(Response(status_code=204))


@router.get("/session")
async def session(request: Request, response: Response, db: AsyncSession = Depends(get_db)):
    customer.runtime(request)
    customer.browser_only(request)
    flow.private(response)
    if customer.has_session(request):
        try:
            claims = await customer.validate_session(request, db)
        except HTTPException as error:
            if error.status_code != 401:
                raise
            request.session.clear()
        else:
            return {
                "account_id": claims["account_id"],
                "owner_id": claims["sub"],
                "csrf_token": request.session[customer.CSRF],
            }
    request.session.setdefault(customer.FLOW, secrets.token_urlsafe(32))
    request.session.setdefault(customer.CSRF, secrets.token_urlsafe(32))
    return {"account_id": None, "csrf_token": request.session[customer.CSRF]}


@router.post("/deletion")
async def delete_account(
    data: Deletion, request: Request, response: Response, db: AsyncSession = Depends(get_db)
):
    """Start account deletion. Needs a fresh sign-in with a method that proves the owner."""
    config = customer.runtime(request)
    customer.check_csrf(request, config.origin)
    async with db.begin():
        await flow.require_owner_proof(request, db, config)
        account = await customer.context(request, db, config)
        delete_after = await customer_deletion.request_deletion(
            db, request.app, config, account.id
        )
        account_id = account.id
    if delete_after is None:
        raise HTTPException(409, "deletion_already_requested")
    request.session.clear()
    done = delete_after <= config.now() and await customer_deletion.delete_if_due(
        request.app, config, account_id
    )
    flow.private(response)
    return {"status": "deleted" if done else "pending_deletion", "delete_after": delete_after}


@router.post("/restore")
async def restore_account(
    request: Request, response: Response, db: AsyncSession = Depends(get_db)
):
    """Restore an account that waits for deletion, after a sign-in in this browser."""
    config = customer.runtime(request)
    customer.check_csrf(request, config.origin)
    async with db.begin():
        restored = await customer_deletion.restore(
            db, request.app, config, request.session.get(customer.RESTORE, "")
        )
    if restored is None:
        raise HTTPException(401, "verification_failed")
    account, token = restored
    customer.reset_cookie(request, token)
    flow.private(response)
    return {"account_id": account.id, "owner_id": account.owner_id}


@router.post("/logout", status_code=204)
async def logout(request: Request, db: AsyncSession = Depends(get_db)):
    # Logout remains available after opt-out; the signed cookie and same-origin CSRF still apply.
    config = getattr(request.app.state, "customer_runtime", None)
    origin = config.origin if config is not None else base_url()
    if not origin:
        raise HTTPException(503, "customer_auth_disabled")
    customer.check_csrf(request, origin)
    async with db.begin():
        for key in (customer.TOKEN, customer.RESTORE):
            await customer.revoke_session(db, request.session.get(key, ""))
    request.session.clear()
    return flow.private(Response(status_code=204))

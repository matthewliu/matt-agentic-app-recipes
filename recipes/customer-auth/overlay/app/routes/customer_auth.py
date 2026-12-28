"""The customer browser session: state, restore, deletion, sign-out.

The routes of each sign-in method are in `app/customer_methods/`.
"""

import secrets
from typing import Literal

from fastapi import APIRouter, Depends, HTTPException, Request, Response
from pydantic import BaseModel, ConfigDict
from sqlalchemy.ext.asyncio import AsyncSession

from app.auth import customer
from app.auth.middleware import base_url
from app.customer_methods import flow, load
from app.db.engine import get_db
from app.services import customer_deletion

router = APIRouter(prefix="/auth/customer", tags=["customer-auth"], include_in_schema=False)
for method in load():
    router.include_router(method.router)


class Deletion(BaseModel):
    model_config = ConfigDict(extra="forbid")
    # The customer confirmed on a separate step.
    confirm: Literal[True]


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
    """Start account deletion. Needs owner proof: a fresh sign-in with any linked method."""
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

"""Google sign-in for customers (OpenID Connect, External audience)."""

import re

import httpx2
from authlib.integrations.starlette_client import OAuth
from fastapi import APIRouter, Depends, HTTPException, Request
from fastapi.responses import JSONResponse
from sqlalchemy.exc import IntegrityError
from sqlalchemy.ext.asyncio import AsyncSession

from app.auth import customer
from app.customer_methods import flow
from app.db.engine import get_db
from app.services.customer_identity import (
    GOOGLE_ISSUER,
    AccountUpgradeRequired,
    MethodAlreadyLinked,
    MethodProvider,
    claim_intent,
    normalized_email,
)

KIND = "google"
router = APIRouter(prefix="/google", dependencies=[Depends(flow.enabled(KIND))])


class GoogleExternal(MethodProvider):
    """Authlib OIDC verification with an optional in-process test transport."""

    kind = "google"

    def __init__(
        self, client_id: str, client_secret: str, transport: httpx2.MockTransport | None = None
    ):
        if not client_id.strip() or not client_secret.strip():
            raise ValueError("Google client settings are required")
        if transport is not None and not isinstance(transport, httpx2.MockTransport):
            raise ValueError("Only an in-process mock transport can override Google HTTPS")
        self.synthetic = transport is not None
        self.client_id = client_id
        self.client = OAuth().register(
            name="customer_google",
            client_id=client_id,
            client_secret=client_secret,
            server_metadata_url=f"{GOOGLE_ISSUER}/.well-known/openid-configuration",
            client_kwargs={
                "scope": "openid email",
                "code_challenge_method": "S256",
                "timeout": 10,
                "follow_redirects": False,
                "trust_env": False,
                **({"transport": transport} if transport is not None else {}),
            },
        )

    async def start(self, request, callback: str, intent_id: str):
        return await self.client.authorize_redirect(
            request,
            callback,
            state=intent_id,
            prompt="select_account",
        )

    async def proof(self, request) -> tuple[str, str]:
        token = await self.client.authorize_access_token(
            request,
            claims_options={
                "iss": {"essential": True, "values": [GOOGLE_ISSUER, "accounts.google.com"]},
                "aud": {"essential": True, "value": self.client_id},
            },
        )
        claims = token.get("userinfo", {})
        sub = claims.get("sub")
        if (
            claims.get("iss") not in {GOOGLE_ISSUER, "accounts.google.com"}
            or claims.get("aud") not in (self.client_id, [self.client_id])
            or not isinstance(sub, str)
            or not 1 <= len(sub) <= 255
            or claims.get("email_verified") is not True
        ):
            raise ValueError("invalid proof")
        return sub, normalized_email(claims.get("email", ""))


@router.post("/start")
async def google_start(
    data: flow.RedirectStart, request: Request, db: AsyncSession = Depends(get_db)
):
    config = customer.runtime(request)
    intent_id = await flow.start_redirect(request, db, config, data, KIND)
    try:
        redirect = await config.google.start(
            request, config.origin + "/auth/customer/google/callback", intent_id
        )
        return flow.private(
            JSONResponse(
                {"authorization_url": redirect.headers["location"], "intent_id": intent_id}
            )
        )
    except Exception:  # noqa: BLE001 -- do not return provider details
        raise HTTPException(401, "verification_failed") from None


@router.get("/callback")
async def google_callback(request: Request, db: AsyncSession = Depends(get_db)):
    config = customer.runtime(request)
    customer.browser_only(request)
    intent_id = request.query_params.get("state", "")
    binding = request.session.get(customer.FLOW, "")
    if not re.fullmatch(r"[0-9a-f-]{36}", intent_id):
        return await flow.refuse_callback(request, db, config, KIND, intent_id, "bad_state")
    async with db.begin():
        intent = await claim_intent(db, config, intent_id, binding, KIND)
        valid = intent is not None and await flow.valid_target(request, db, config, intent)
        purpose = intent.purpose if intent is not None else None
    if not valid:
        return await flow.refuse_callback(
            request, db, config, KIND, intent_id, "intent_refused", purpose=purpose,
            claimed=purpose is not None,
        )
    try:
        subject, email = await config.google.proof(request)
        if not config.permits_google(subject, email):
            raise ValueError("principal refused")
    except Exception as error:  # noqa: BLE001 -- Authlib rejects state, nonce, signature, issuer, audience, expiry
        # The error type only: provider text can hold personal data.
        return await flow.refuse_callback(
            request, db, config, KIND, intent_id, "proof_refused", purpose=purpose,
            error=type(error).__name__,
        )
    done = None
    try:
        async with db.begin():
            intent = await flow.consume_intent(db, config, intent_id, binding)
            if intent and await flow.valid_target(request, db, config, intent):
                done = await flow.finish(
                    db, config, intent, GOOGLE_ISSUER, subject, email,
                    old_token=request.session.get(customer.TOKEN),
                )
    except IntegrityError:
        done = None
    except AccountUpgradeRequired:
        # The transaction rolled back: no session, cookie, or identity change.
        if config.success_path is None:
            customer.upgrade_required()
        return await flow.refuse_callback(
            request, db, config, KIND, intent_id, "upgrade_required", purpose=purpose
        )
    except MethodAlreadyLinked:
        # Another link of Google to this account finished first. The transaction rolled
        # back, so use up the intent here.
        await flow.spend_intent(db, intent_id)
        return await flow.refuse_callback(
            request, db, config, KIND, intent_id, "method_already_linked", purpose=purpose,
            json_error=(409, "method_already_linked"),
        )
    if done is None:
        # For example, the Google account is linked to another customer account.
        return await flow.refuse_callback(
            request, db, config, KIND, intent_id, "finish_refused", purpose=purpose
        )
    return await flow.respond_to_redirect(request, config, intent_id, done, purpose, KIND)


async def cleanup(db, config, account_id) -> None:
    """Google keeps no data for the app: the recipe asks for no offline access."""

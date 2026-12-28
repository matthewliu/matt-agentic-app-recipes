"""Sign in with Apple: the web flow, and the native button of the iOS app.

Web: Apple sends its result as a form POST from its own site, so the browser does
not send this app's `SameSite=Lax` cookie with it. The POST route only checks the
shape of the values and redirects to the GET route. The browser sends the cookie
there, and the GET route checks that the same browser started the sign-in.

Native: the app gets a nonce, shows Apple's sheet, and sends the signed result.
The nonce ties that result to one intent. Bootstrap then issues the phone credential.

The refresh token is stored encrypted, for one purpose: Apple requires that the app
revokes it when the account is deleted.
"""

import base64
import json
import re
import secrets
import time
import uuid
from dataclasses import dataclass, replace
from urllib.parse import parse_qs, urlencode

import httpx2
import jwt
from cryptography.hazmat.primitives import hashes
from cryptography.hazmat.primitives.ciphers.aead import AESGCM
from cryptography.hazmat.primitives.kdf.hkdf import HKDF
from cryptography.hazmat.primitives.serialization import load_pem_private_key
from fastapi import APIRouter, Depends, HTTPException, Request, Response
from fastapi.responses import JSONResponse, RedirectResponse
from pydantic import BaseModel, ConfigDict, Field
from sqlalchemy import delete, select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.ext.asyncio import AsyncSession

from app.auth import customer
from app.auth.middleware import client_ip
from app.customer_methods import flow
from app.db.customer_models import CustomerAppleToken, CustomerIdentity, CustomerIntent
from app.db.engine import get_db
from app.services.customer_identity import (
    APPLE_ISSUER,
    CODE_TTL,
    AccountUpgradeRequired,
    MethodAlreadyLinked,
    MethodProvider,
    account_phone,
    allow_attempt,
    claim_intent,
    digest,
    masked_phone,
    normalized_email,
    verified_contact,
)

KIND = "apple"
router = APIRouter(prefix="/apple", dependencies=[Depends(flow.enabled(KIND))])

CALLBACK = "/auth/customer/apple/callback"
KEYS_TTL = 60 * 60
CLIENT_SECRET_TTL = 5 * 60
# This server's clock can be a few seconds behind Apple's.
CLOCK_LEEWAY = 10
MAX_FORM_BYTES = 16 * 1024
CODE = re.compile(r"[A-Za-z0-9._-]{1,1024}")
INTENT = re.compile(r"[0-9a-f-]{36}")
CHALLENGE = re.compile(r"[A-Za-z0-9_-]{43}")


@dataclass(frozen=True)
class AppleProof:
    subject: str
    # None without a verified address. That is enough for a known person, not for a new one.
    email: str | None
    private_relay: bool
    client_id: str
    refresh_token: str | None = None


def _true(value) -> bool:
    # Apple documents these claims as a string or a Boolean.
    return value is True or value == "true"


class AppleProvider(MethodProvider):
    """Apple's REST API, with an optional in-process test transport."""

    kind = KIND

    def __init__(
        self, *, team_id: str, key_id: str, private_key: str, services_id: str = "",
        bundle_id: str = "", transport: httpx2.MockTransport | None = None,
    ):
        if transport is not None and not isinstance(transport, httpx2.MockTransport):
            raise ValueError("Only an in-process mock transport can override Apple HTTPS")
        if not team_id.strip() or not key_id.strip():
            raise ValueError("Apple team and key IDs are required")
        if not services_id.strip() and not bundle_id.strip():
            raise ValueError("Set apple_services_id, apple_bundle_id, or both")
        # A dashboard can save the key's line breaks as the two characters `\n`.
        pem = private_key.replace("\\n", "\n").encode()
        try:
            self._key = load_pem_private_key(pem, password=None)
        except (TypeError, ValueError):
            raise ValueError("APPLE_PRIVATE_KEY must hold the .p8 key") from None
        self.synthetic = transport is not None
        self.team_id, self.key_id = team_id, key_id
        self.services_id, self.bundle_id = services_id, bundle_id
        self._options = {
            "timeout": 10,
            "follow_redirects": False,
            "trust_env": False,
            **({"transport": transport} if transport is not None else {}),
        }
        self._keys: dict[str, dict] = {}
        self._keys_until = 0.0

    @classmethod
    def from_config(cls, config) -> "AppleProvider":
        return cls(
            team_id=config.apple_team_id,
            key_id=config.apple_key_id,
            private_key=config.apple_private_key.get_secret_value(),
            services_id=config.apple_services_id,
            bundle_id=config.apple_bundle_id,
        )

    def authorization_url(self, redirect_uri: str, state: str, nonce: str) -> str:
        query = {
            "response_type": "code",
            # Apple sends an email only with form_post.
            "response_mode": "form_post",
            "client_id": self.services_id,
            "redirect_uri": redirect_uri,
            "scope": "email",
            "state": state,
            "nonce": nonce,
        }
        return f"{APPLE_ISSUER}/auth/authorize?{urlencode(query)}"

    def _client_secret(self, client_id: str) -> str:
        now = int(time.time())
        return jwt.encode(
            {
                "iss": self.team_id,
                "iat": now,
                "exp": now + CLIENT_SECRET_TTL,
                "aud": APPLE_ISSUER,
                "sub": client_id,
            },
            self._key,
            algorithm="ES256",
            headers={"kid": self.key_id},
        )

    async def _signing_key(self, kid: str) -> jwt.PyJWK:
        if kid not in self._keys or time.monotonic() > self._keys_until:
            async with httpx2.AsyncClient(**self._options) as client:
                response = await client.get(f"{APPLE_ISSUER}/auth/keys")
            response.raise_for_status()
            self._keys = {key["kid"]: key for key in response.json()["keys"]}
            self._keys_until = time.monotonic() + KEYS_TTL
        return jwt.PyJWK(self._keys[kid])

    async def verify(self, token: str, client_id: str, nonce: str | None) -> AppleProof:
        """Check an identity token. Raise on any problem. `nonce` None skips only that check."""
        key = await self._signing_key(jwt.get_unverified_header(token)["kid"])
        # The key's own algorithm decides, never the token's header.
        claims = jwt.decode(
            token,
            key.key,
            algorithms=[key.algorithm_name],
            audience=client_id,
            issuer=APPLE_ISSUER,
            leeway=CLOCK_LEEWAY,
            options={"require": ["exp", "iat", "iss", "aud", "sub"]},
        )
        subject, signed_nonce = claims["sub"], str(claims.get("nonce", ""))
        if (
            claims["aud"] != client_id
            or not isinstance(subject, str)
            or not 1 <= len(subject) <= 255
            or (
                nonce is not None
                and not secrets.compare_digest(signed_nonce.encode(), nonce.encode())
            )
        ):
            raise ValueError("invalid proof")
        verified = claims.get("email") and _true(claims.get("email_verified"))
        return AppleProof(
            subject=subject,
            email=normalized_email(claims["email"]) if verified else None,
            private_relay=_true(claims.get("is_private_email")),
            client_id=client_id,
        )

    async def _post(self, path: str, client_id: str, data: dict) -> httpx2.Response:
        async with httpx2.AsyncClient(**self._options) as client:
            return await client.post(
                f"{APPLE_ISSUER}/auth/{path}",
                data={
                    "client_id": client_id,
                    "client_secret": self._client_secret(client_id),
                    **data,
                },
            )

    async def exchange(
        self, code: str, client_id: str, *, nonce: str | None, redirect_uri: str | None = None
    ) -> AppleProof:
        """Trade an authorization code for a checked proof with a refresh token."""
        response = await self._post(
            "token",
            client_id,
            {
                "grant_type": "authorization_code",
                "code": code,
                **({"redirect_uri": redirect_uri} if redirect_uri else {}),
            },
        )
        response.raise_for_status()
        body = response.json()
        # Apple documents this value as optional. `_finish` decides if one is needed.
        refresh_token = body.get("refresh_token")
        if refresh_token is not None and not (isinstance(refresh_token, str) and refresh_token):
            raise ValueError("invalid refresh token")
        proof = await self.verify(body["id_token"], client_id, nonce)
        return AppleProof(
            proof.subject, proof.email, proof.private_relay, client_id, refresh_token
        )

    async def revoke(self, refresh_token: str, client_id: str) -> None:
        """Revoke a token. Apple also answers 200 for a token that is already revoked."""
        response = await self._post(
            "revoke", client_id, {"token": refresh_token, "token_type_hint": "refresh_token"}
        )
        if response.status_code != 200:
            raise RuntimeError(f"Apple refused to revoke a token ({response.status_code})")


# ---------------------------------------------------------------------------
# Stored refresh tokens
# ---------------------------------------------------------------------------


def _cipher(config) -> AESGCM:
    key = HKDF(
        algorithm=hashes.SHA256(), length=32, salt=None, info=b"customer-auth apple token v1"
    ).derive(config.pepper)
    return AESGCM(key)


def _bound(subject: str, client_id: str) -> bytes:
    # A sealed token opens only for the row it was written to.
    return json.dumps([subject, client_id]).encode()


def seal(config, token: str, subject: str, client_id: str) -> str:
    nonce = secrets.token_bytes(12)
    sealed = _cipher(config).encrypt(nonce, token.encode(), _bound(subject, client_id))
    return base64.urlsafe_b64encode(nonce + sealed).decode()


def unseal(config, sealed: str, subject: str, client_id: str) -> str:
    raw = base64.urlsafe_b64decode(sealed)
    return _cipher(config).decrypt(raw[:12], raw[12:], _bound(subject, client_id)).decode()


async def save_token(db, config, account_id: str, proof: AppleProof) -> None:
    await db.merge(
        CustomerAppleToken(
            subject=proof.subject,
            client_id=proof.client_id,
            account_id=account_id,
            sealed_token=seal(config, proof.refresh_token, proof.subject, proof.client_id),
            updated_at=config.now(),
        )
    )


async def cleanup(db, config, account_id):
    """Delete this account's Apple tokens. Return the step that revokes them at Apple.

    A revoke cannot roll back, so it runs after every database step. An error in it
    stops the deletion, and a second revoke of the same token is safe.
    """
    tokens = list(
        await db.scalars(
            select(CustomerAppleToken).where(CustomerAppleToken.account_id == account_id)
        )
    )
    if tokens and config.apple is None:
        raise RuntimeError("Apple credentials are missing, so stored tokens cannot be revoked")
    unsealed = [
        (unseal(config, row.sealed_token, row.subject, row.client_id), row.client_id)
        for row in tokens
    ]
    await db.execute(
        delete(CustomerAppleToken).where(CustomerAppleToken.account_id == account_id)
    )

    async def revoke() -> None:
        for token, client_id in unsealed:
            await config.apple.revoke(token, client_id)

    return revoke


# ---------------------------------------------------------------------------
# Web flow
# ---------------------------------------------------------------------------


def _nonce(config, intent_id: str) -> str:
    return config.mac(f"apple-nonce:{intent_id}")


@router.post("/start")
async def apple_start(
    data: flow.RedirectStart, request: Request, db: AsyncSession = Depends(get_db)
):
    config = customer.runtime(request)
    if not config.apple.services_id:
        raise HTTPException(404, "method_disabled")
    intent_id = await flow.start_redirect(request, db, config, data, KIND)
    url = config.apple.authorization_url(
        config.origin + CALLBACK, intent_id, _nonce(config, intent_id)
    )
    return flow.private(JSONResponse({"authorization_url": url, "intent_id": intent_id}))


@router.post("/callback")
async def apple_form_post(request: Request):
    """Turn Apple's cross-site POST into a GET that carries the session cookie."""
    body = bytearray()
    async for chunk in request.stream():
        body.extend(chunk)
        if len(body) > MAX_FORM_BYTES:
            raise HTTPException(413, "request_too_large")
    try:
        form = parse_qs(body.decode("ascii"), max_num_fields=10)
    except ValueError:
        raise HTTPException(400, "invalid_request") from None
    state, code = form.get("state", [""])[0], form.get("code", [""])[0]
    if not INTENT.fullmatch(state):
        if customer.runtime(request).success_path is None:
            raise HTTPException(400, "invalid_request")
        # A browser flow: the GET route has the cookie and shows the page with a message.
        # It gets no state, so the bad value is never echoed.
        return flow.private(RedirectResponse(CALLBACK, status_code=303))
    # Without a code, the customer cancelled at Apple. Never echo Apple's error text.
    query = {"state": state, **({"code": code} if CODE.fullmatch(code) else {})}
    return flow.private(RedirectResponse(f"{CALLBACK}?{urlencode(query)}", status_code=303))


@router.get("/callback")
async def apple_callback(request: Request, db: AsyncSession = Depends(get_db)):
    config = customer.runtime(request)
    customer.browser_only(request)
    intent_id = request.query_params.get("state", "")
    code = request.query_params.get("code", "")
    binding = request.session.get(customer.FLOW, "")
    if not INTENT.fullmatch(intent_id):
        return await flow.refuse_callback(request, db, config, KIND, intent_id, "bad_state")
    if not CODE.fullmatch(code):
        # The customer cancelled at Apple.
        return await flow.refuse_callback(request, db, config, KIND, intent_id, "cancelled")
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
        proof = await config.apple.exchange(
            code,
            config.apple.services_id,
            nonce=_nonce(config, intent_id),
            redirect_uri=config.origin + CALLBACK,
        )
        if not config.permits_apple(proof.subject):
            raise ValueError("principal refused")
    except Exception as error:  # noqa: BLE001 -- do not return provider details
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
                done = await _finish(
                    db, config, intent, proof, old_token=request.session.get(customer.TOKEN)
                )
    except IntegrityError:
        done = None  # A concurrent identity claim never merges accounts.
    except AccountUpgradeRequired:
        # The transaction rolled back: no session, cookie, or identity change.
        if config.success_path is None:
            customer.upgrade_required()
        return await flow.refuse_callback(
            request, db, config, KIND, intent_id, "upgrade_required", purpose=purpose
        )
    except MethodAlreadyLinked:
        # Another link of Apple to this account finished first. The transaction rolled
        # back, so use up the intent here.
        await flow.spend_intent(db, intent_id)
        return await flow.refuse_callback(
            request, db, config, KIND, intent_id, "method_already_linked", purpose=purpose,
            json_error=(409, "method_already_linked"),
        )
    if done is None:
        return await flow.refuse_callback(
            request, db, config, KIND, intent_id, "finish_refused", purpose=purpose
        )
    return await flow.respond_to_redirect(request, config, intent_id, done, purpose, KIND)


async def _finish(db, config, intent, proof: AppleProof, *, old_token=None):
    if proof.refresh_token is None and not await db.get(
        CustomerAppleToken, (proof.subject, proof.client_id)
    ):
        # Without any token, the app could not revoke Apple's access at account deletion.
        return None
    if proof.email is None:
        known = await db.get(CustomerIdentity, (APPLE_ISSUER, proof.subject))
        if known is None or known.contact_email is None:
            return None
        proof = replace(proof, email=known.contact_email, private_relay=known.private_relay)
    done = await flow.finish(
        db, config, intent, APPLE_ISSUER, proof.subject, proof.email,
        old_token=old_token, private_relay=proof.private_relay,
    )
    if done is not None and proof.refresh_token is not None:
        await save_token(db, config, done.account_id, proof)
    return done


# ---------------------------------------------------------------------------
# Native button (iOS app)
# ---------------------------------------------------------------------------


class NativeFinish(BaseModel):
    model_config = ConfigDict(extra="forbid")
    intent_id: str = Field(pattern=INTENT.pattern, max_length=36)
    identity_token: str = Field(max_length=8192)
    authorization_code: str = Field(max_length=1024)
    # The PKCE challenge of the app's `signInWithGrant` call.
    code_challenge: str = Field(max_length=43)


class NativeRestore(BaseModel):
    model_config = ConfigDict(extra="forbid")
    restore_token: str = Field(max_length=128)
    code_challenge: str = Field(max_length=43)


def _native_runtime(request: Request):
    config = customer.runtime(request)
    if not config.apple.bundle_id:
        raise HTTPException(404, "method_disabled")
    return config


async def start_native_intent(request, db, config, *, purpose, binding, account_id=None) -> dict:
    """Create a native Apple intent. The app gives the nonce to Apple's sheet."""
    intent_id = str(uuid.uuid4())
    async with db.begin():
        if not await allow_attempt(db, config, client_ip(request), None):
            raise HTTPException(429, "try_later")
        db.add(
            CustomerIntent(
                id=intent_id,
                kind=KIND,
                purpose=purpose,
                binding=digest(binding),
                account_id=account_id,
                expires_at=config.now() + CODE_TTL,
            )
        )
    return {"intent_id": intent_id, "nonce": _nonce(config, intent_id)}


async def native_proof(config, intent_id: str, identity_token: str) -> AppleProof:
    """Check the result of Apple's sheet for one intent, or raise 401."""
    try:
        proof = await config.apple.verify(
            identity_token, config.apple.bundle_id, _nonce(config, intent_id)
        )
        if not config.permits_apple(proof.subject):
            raise ValueError("principal refused")
    except Exception:  # noqa: BLE001 -- do not return provider details
        raise HTTPException(401, "verification_failed") from None
    return proof


async def _phone_label(db, account_id: str) -> str | None:
    """What the phone session shows in place of an email, as for a text-code sign-in.

    An account from a text-code sign-up can have Apple with no email. It gets the masked
    number. This is a display label, not an address to send to.
    """
    email = await verified_contact(db, account_id)
    if email:
        return email
    phone = await account_phone(db, account_id)
    return masked_phone(phone) if phone else None


async def _phone_code(db, challenge: str, owner_id: str, email: str | None) -> dict:
    """A one-time code for Bootstrap's `POST /auth/mobile/token`."""
    from app.auth import mobile

    if not email:
        # Bootstrap needs a label for the session. An account with none cannot sign in here.
        raise HTTPException(401, "verification_failed")
    code = await mobile.issue_code(
        db, challenge=challenge, actor=owner_id, email=email,
        subject_kind=mobile.SUBJECT_CUSTOMER,
    )
    return {"status": "signed_in", "code": code}


@router.post("/native/start")
async def native_start(
    request: Request, response: Response, db: AsyncSession = Depends(get_db)
):
    config = _native_runtime(request)
    if not await flow.admitted(request, config):
        raise HTTPException(401, "verification_failed")
    flow.private(response)
    # No browser session exists here. The signed nonce ties the result to this intent.
    return await start_native_intent(
        request, db, config, purpose="signin", binding="apple-native"
    )


@router.post("/native/finish")
async def native_finish(
    data: NativeFinish, request: Request, response: Response, db: AsyncSession = Depends(get_db)
):
    config = _native_runtime(request)
    if not CHALLENGE.fullmatch(data.code_challenge):
        raise HTTPException(400, "invalid_request")
    async with db.begin():
        intent = await claim_intent(db, config, data.intent_id, "apple-native", KIND)
    if intent is None:
        raise HTTPException(401, "verification_failed")
    proof = await native_proof(config, data.intent_id, data.identity_token)
    try:
        exchanged = await config.apple.exchange(
            data.authorization_code, config.apple.bundle_id, nonce=None
        )
        if exchanged.subject != proof.subject:
            raise ValueError("the code and the token are for different people")
    except Exception:  # noqa: BLE001 -- do not return provider details
        raise HTTPException(401, "verification_failed") from None
    done, email = None, exchanged.email
    try:
        async with db.begin():
            intent = await flow.consume_intent(db, config, data.intent_id, "apple-native")
            if intent is not None:
                done = await _finish(db, config, intent, exchanged)
                if done is not None and done.restore_until is None:
                    # The phone gets Bootstrap's credential, not a browser session.
                    await customer.revoke_session(db, done.token)
                    email = email or await _phone_label(db, done.account_id)
    except IntegrityError:
        done = None
    except AccountUpgradeRequired:
        customer.upgrade_required()
    if done is None:
        raise HTTPException(401, "verification_failed")
    flow.private(response)
    if done.restore_until is not None:
        return {
            "status": "pending_deletion",
            "delete_after": done.restore_until,
            "restore_token": done.token,
        }
    await config.notify_registered(done.event)
    return await _phone_code(db, data.code_challenge, done.owner_id, email)


@router.post("/native/restore")
async def native_restore(
    data: NativeRestore, request: Request, response: Response,
    db: AsyncSession = Depends(get_db),
):
    """Restore an account that waits for deletion, then sign the phone in."""
    from app.services import customer_deletion

    config = _native_runtime(request)
    if not CHALLENGE.fullmatch(data.code_challenge):
        raise HTTPException(400, "invalid_request")
    async with db.begin():
        restored = await customer_deletion.restore(db, request.app, config, data.restore_token)
        if restored is None:
            raise HTTPException(401, "verification_failed")
        account, token = restored
        # The phone gets Bootstrap's credential, not a browser session.
        await customer.revoke_session(db, token)
        owner_id = account.owner_id
        email = await _phone_label(db, account.id)
        if not email:
            # Refuse before the commit, so the account stays as it was.
            raise HTTPException(401, "verification_failed")
    flow.private(response)
    return await _phone_code(db, data.code_challenge, owner_id, email)

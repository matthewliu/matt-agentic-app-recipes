"""The account screen's API, deletion from the phone app, and the operator's legal hold.

* `GET /customer/account`: the linked methods. Browser and phone.
* `POST /customer/deletion/start` and `/confirm`: deletion in the phone app. The phone
  credential does not say when the person signed in, so the request carries its own
  owner proof: a code from the account's email, a code by text to the account's phone
  number, or a new result of the Apple button.
* `/customer-accounts/*`: for an agent key only. A customer session never gets here.
"""

import hmac
import re
import secrets
import uuid
from typing import Literal

from fastapi import APIRouter, Depends, HTTPException, Request, Response
from pydantic import BaseModel, ConfigDict, Field
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.auth import customer
from app.auth.middleware import client_ip, validate_token
from app.customer_methods import apple, flow, sms
from app.db.customer_models import CustomerIdentity, CustomerIntent, PersonalAccount
from app.db.engine import get_db
from app.services import customer_deletion
from app.services.customer_identity import (
    ACTIVE,
    APPLE_ISSUER,
    CODE_TTL,
    EMAIL_ISSUER,
    METHOD_BY_ISSUER,
    PHONE_ISSUER,
    account_for_owner,
    account_phone,
    allow_attempt,
    claim_intent,
    digest,
    has_owner_proof,
    linked_identities,
    lock_account,
    masked_email,
    proof_methods,
    verified_contact,
)

router = APIRouter(tags=["customer-account"])


class LinkedMethod(BaseModel):
    kind: Literal["email", "google", "apple", "sms"]
    # Masked. A person who got a recycled phone number must not read the full address.
    label: str


class AccountResponse(BaseModel):
    methods: list[LinkedMethod]
    # The linked methods that are on. A fresh sign-in with any of them confirms the owner.
    proof_methods: list[str]
    # True while the last sign-in is fresh enough to link a method or delete the account.
    owner_proof: bool
    # Unix time in seconds when `owner_proof` ends. None while it is false.
    owner_proof_expires_at: int | None = None
    # Seconds from the server's clock until `owner_proof` ends, so a client needs no correct
    # clock. 0 in the last second. None while `owner_proof` is false.
    owner_proof_seconds_left: int | None = None
    deletion_grace_days: int


class DeletionStart(BaseModel):
    model_config = ConfigDict(extra="forbid")
    method: Literal["email", "apple", "sms"]


class DeletionStarted(BaseModel):
    intent_id: str
    # Apple only: the app gives it to Apple's sheet.
    nonce: str | None = None


class DeletionConfirm(BaseModel):
    model_config = ConfigDict(extra="forbid")
    intent_id: str = Field(pattern=r"[0-9a-f-]{36}", max_length=36)
    code: str | None = Field(default=None, max_length=128)
    identity_token: str | None = Field(default=None, max_length=8192)


class DeletionResponse(BaseModel):
    # `deleted` only when the permanent deletion is done, with no grace period.
    status: Literal["pending_deletion", "deleted"] = "pending_deletion"
    delete_after: int


class CustomerAccountResponse(BaseModel):
    account_id: str
    status: Literal["active", "pending_deletion"]
    legal_hold: bool
    delete_after: int | None


class LegalHoldRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")
    legal_hold: bool


class LookupRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")
    # An email address, or a phone number in E.164 form.
    contact: str = Field(min_length=3, max_length=320)


class LookupResponse(BaseModel):
    accounts: list[CustomerAccountResponse]


def mask(kind: str, identity: CustomerIdentity) -> str:
    if kind == "sms":
        return f"Phone ending in {identity.subject[-2:]}"
    if identity.private_relay:
        return "Hidden email address"
    return masked_email(identity.contact_email)


async def _account(claims: dict, db) -> PersonalAccount | None:
    """The caller's customer account. A host Google user can have none yet."""
    if claims["auth_method"] not in {"customer", "session"}:
        raise HTTPException(403, "customer_session_required")
    try:
        return await account_for_owner(db, claims["sub"])
    except LookupError:
        return None


@router.get("/customer/account", response_model=AccountResponse, include_in_schema=False)
async def get_account(
    request: Request, response: Response, claims: dict = Depends(validate_token),
    db: AsyncSession = Depends(get_db),
) -> AccountResponse:
    config = customer.runtime(request)
    flow.private(response)
    account = await _account(claims, db)
    if account is None:
        return AccountResponse(
            methods=[], proof_methods=["google"] if config.offers("google") else [],
            owner_proof=False, deletion_grace_days=config.grace_days,
        )
    in_phone_app = "authorization" in request.headers
    usable = sorted(
        method
        for method in await proof_methods(db, account.id)
        # The phone app can also open the website for a method.
        if config.offers(method) or (in_phone_app and config.offers(method, phone_app=True))
    )
    proven, expires_at, seconds_left = False, None, None
    if not in_phone_app and customer.has_session(request):
        now = config.now()
        value = await customer.current_account(db, request.session.get(customer.TOKEN, ""), now)
        proven = value is not None and await has_owner_proof(db, config, value[1])
        if proven:
            expires_at = value[1].authenticated_at + config.fresh_seconds
            seconds_left = max(0, expires_at - now)
    return AccountResponse(
        methods=[
            LinkedMethod(kind=kind, label=mask(kind, identity))
            for identity in await linked_identities(db, account.id)
            for kind in [METHOD_BY_ISSUER[identity.issuer]]
        ],
        proof_methods=usable,
        owner_proof=proven,
        owner_proof_expires_at=expires_at,
        owner_proof_seconds_left=seconds_left,
        deletion_grace_days=config.grace_days,
    )


async def _phone_account(request: Request, claims: dict, db) -> tuple[PersonalAccount, str]:
    """The account of a phone credential, and the value that binds an intent to it."""
    authorization = request.headers.get("authorization")
    if authorization is None or claims["auth_method"] != "customer":
        raise HTTPException(403, "phone_session_required")
    account = await _account(claims, db)
    if account is None:
        raise HTTPException(403, "phone_session_required")
    return account, "phone:" + authorization


def _delete_mac(config, intent_id: str, code: str) -> str:
    # Its own domain: a sign-in code or a link code never confirms a deletion.
    return config.mac(f"delete:{intent_id}:{code}")


@router.post(
    "/customer/deletion/start", response_model=DeletionStarted, include_in_schema=False
)
async def start_deletion(
    data: DeletionStart, request: Request, response: Response,
    claims: dict = Depends(validate_token), db: AsyncSession = Depends(get_db),
) -> DeletionStarted:
    config = customer.runtime(request)
    flow.private(response)
    account, binding = await _phone_account(request, claims, db)
    account_id = account.id
    if not config.offers(data.method, phone_app=True):
        raise HTTPException(404, "method_disabled")
    if data.method not in await proof_methods(db, account_id):
        raise HTTPException(409, "method_not_linked")
    contact = await verified_contact(db, account_id, app_verified=True)
    number = await account_phone(db, account_id)
    # End the read transaction: the steps below open their own.
    await db.rollback()
    if data.method == "sms":
        return DeletionStarted(
            intent_id=await sms.start_deletion(
                request, db, config, binding=binding, account_id=account_id, number=number
            )
        )
    if data.method == "apple":
        return DeletionStarted(
            **await apple.start_native_intent(
                request, db, config, purpose="delete", binding=binding, account_id=account_id
            )
        )
    intent_id, code = str(uuid.uuid4()), f"{secrets.randbelow(100000000):08d}"
    async with db.begin():
        if not await allow_attempt(db, config, client_ip(request), contact):
            raise HTTPException(429, "try_later")
        db.add(
            CustomerIntent(
                id=intent_id, kind="email", purpose="delete", binding=digest(binding),
                email=contact, code_hash=_delete_mac(config, intent_id, code),
                account_id=account_id, expires_at=config.now() + CODE_TTL,
            )
        )
    message = {"recipient": contact, "code": code, "intent_id": intent_id + ":delete"}
    if not await flow.deliver(db, config, intent_id, [message]):
        raise HTTPException(503, "email_unavailable")
    return DeletionStarted(intent_id=intent_id)


@router.post(
    "/customer/deletion/confirm", response_model=DeletionResponse, include_in_schema=False
)
async def confirm_deletion(
    data: DeletionConfirm, request: Request, response: Response,
    claims: dict = Depends(validate_token), db: AsyncSession = Depends(get_db),
) -> DeletionResponse:
    """Delete the account after a checked code or Apple result.

    A wrong proof is 403. The phone client ends its session on any 401.
    """
    config = customer.runtime(request)
    flow.private(response)
    account, binding = await _phone_account(request, claims, db)
    account_id = account.id
    # A code came by email or by text, and an Apple result has no code. The intent of the
    # start says which method. No intent, or an intent of another credential, account,
    # purpose, or proof type, is a wrong proof in every setup. The claim below checks the
    # intent again.
    started = await db.get(CustomerIntent, data.intent_id)
    kinds = {"email", sms.KIND} if data.code is not None else {"apple"}
    if (
        started is None
        or started.kind not in kinds
        or started.purpose != "delete"
        or started.account_id != account_id
        or started.binding != digest(binding)
    ):
        await db.rollback()
        raise HTTPException(403, "verification_failed")
    kind = started.kind
    await db.rollback()
    # The start checked this too. The operator can turn the method off after it.
    if not config.offers(kind, phone_app=True):
        raise HTTPException(404, "method_disabled")
    async with db.begin():
        intent = await claim_intent(db, config, data.intent_id, binding, kind)
        proven = (
            intent is not None and intent.purpose == "delete" and intent.account_id == account_id
        )
        expected = intent.code_hash if proven and kind == "email" else None
        texted = (intent.phone, intent.provider_ref) if proven and kind == "sms" else (None, None)
    if kind == "email":
        code = data.code if re.fullmatch(r"[0-9]{8}", data.code) else "invalid"
        proven = hmac.compare_digest(
            expected or "0" * 64, _delete_mac(config, data.intent_id, code)
        )
    elif kind == "sms":
        proven = await sms.check_code(config, *texted, data.code)
    elif proven:
        if data.identity_token is None:
            raise HTTPException(403, "verification_failed")
        try:
            proof = await apple.native_proof(config, data.intent_id, data.identity_token)
        except HTTPException:
            raise HTTPException(403, "verification_failed") from None
        identity = await db.get(CustomerIdentity, (APPLE_ISSUER, proof.subject))
        proven = identity is not None and identity.account_id == account_id
        await db.rollback()
    if not proven:
        raise HTTPException(403, "verification_failed")
    async with db.begin():
        delete_after = await finish_deletion(
            db, request.app, config, account_id, data.intent_id, binding
        )
    if delete_after is None:
        raise HTTPException(409, "deletion_already_requested")
    done = delete_after <= config.now() and await customer_deletion.delete_if_due(
        request.app, config, account_id
    )
    return DeletionResponse(
        status="deleted" if done else "pending_deletion", delete_after=delete_after
    )


async def finish_deletion(db, app, config, account_id, intent_id, binding) -> int | None:
    """Use up a checked deletion intent and request the deletion, in the caller's transaction.

    Return the deletion time, or None when the account is gone or no longer active. Raise
    409 `deletion_already_requested` when a deletion request used up the intent during the
    wait, also when a restore followed it. Raise 403 `verification_failed` when the intent
    is expired, or not this account's.
    The account lock comes first, as the deletion purge does (`_delete_account`), and the
    intent row comes after it. The lock can wait for a long time, so the intent and its
    expiry are checked after it.
    """
    account = await lock_account(db, account_id)
    if account is None:
        return None
    intent = await flow.consume_intent(db, config, intent_id, binding)
    if intent is None:
        # Each deletion request uses up the account's open deletion intents. After a request
        # and a restore, the account is active again, but this intent stays used up.
        spent = await db.get(CustomerIntent, intent_id, populate_existing=True)
        if (
            spent is not None
            and spent.consumed
            and spent.purpose == "delete"
            and spent.account_id == account_id
            and spent.binding == digest(binding)
            and spent.expires_at > config.now()
        ):
            raise HTTPException(409, "deletion_already_requested")
        raise HTTPException(403, "verification_failed")
    if intent.purpose != "delete" or intent.account_id != account_id:
        raise HTTPException(403, "verification_failed")
    if account.status != ACTIVE:
        return None
    return await customer_deletion.request_deletion(db, app, config, account_id)


# ---------------------------------------------------------------------------
# Operator
# ---------------------------------------------------------------------------


async def agent_only(claims: dict = Depends(validate_token)) -> dict:
    """An agent key. The host already refuses a write without the write scope."""
    if claims["auth_method"] != "agent_key":
        raise HTTPException(403, "agent_key_required")
    return claims


def _operator_view(account: PersonalAccount) -> CustomerAccountResponse:
    return CustomerAccountResponse(
        account_id=account.id, status=account.status, legal_hold=account.legal_hold,
        delete_after=account.delete_after,
    )


# POST, so the address or number stays out of URLs and request logs.
@router.post(
    "/customer-accounts/lookup", response_model=LookupResponse,
    operation_id="customer_account_lookup",
)
async def lookup_accounts(
    data: LookupRequest, claims: dict = Depends(agent_only), db: AsyncSession = Depends(get_db)
) -> LookupResponse:
    """Find customer accounts by email address or phone number."""
    contact = data.contact.strip().lower()
    ids = select(CustomerIdentity.account_id).where(
        (CustomerIdentity.contact_email == contact)
        | (
            CustomerIdentity.issuer.in_([EMAIL_ISSUER, PHONE_ISSUER])
            & (CustomerIdentity.subject == contact)
        )
    )
    accounts = await db.scalars(
        select(PersonalAccount).where(PersonalAccount.id.in_(ids)).order_by(PersonalAccount.id)
    )
    return LookupResponse(accounts=[_operator_view(account) for account in accounts])


@router.get(
    "/customer-accounts/{account_id}", response_model=CustomerAccountResponse,
    operation_id="customer_account_get",
)
async def get_customer_account(
    account_id: str, claims: dict = Depends(agent_only), db: AsyncSession = Depends(get_db)
) -> CustomerAccountResponse:
    """Show one customer account's status and legal hold."""
    account = await db.get(PersonalAccount, account_id)
    if account is None:
        raise HTTPException(404, "customer_account_not_found")
    return _operator_view(account)


@router.put(
    "/customer-accounts/{account_id}/legal-hold", response_model=CustomerAccountResponse,
    operation_id="customer_account_legal_hold",
)
async def put_legal_hold(
    account_id: str, data: LegalHoldRequest, claims: dict = Depends(agent_only),
    db: AsyncSession = Depends(get_db),
) -> CustomerAccountResponse:
    """Set or remove the legal hold. A hold pauses permanent deletion."""
    # The agent key check already opened a transaction on this session.
    account = await customer_deletion.set_legal_hold(db, account_id, data.legal_hold)
    if account is None:
        raise HTTPException(404, "customer_account_not_found")
    view = _operator_view(account)
    await db.commit()
    return view

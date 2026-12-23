"""Customer enrollment, provider proof, account mapping, and session storage."""

import asyncio
import hashlib
import hmac
import logging
import re
import secrets
import time
import uuid
from collections.abc import Awaitable, Callable
from dataclasses import dataclass, field
from typing import ClassVar, Protocol

import httpx2
from authlib.integrations.starlette_client import OAuth
from pydantic import SecretStr
from sqlalchemy import delete, select, update
from sqlalchemy.exc import IntegrityError
from sqlalchemy.dialects.postgresql import insert as pg_insert
from sqlalchemy.dialects.sqlite import insert as sqlite_insert

from app.config import FileConfigSettings, auth_settings
from app.db.customer_models import (
    CustomerIdentity,
    CustomerIntent,
    CustomerRate,
    CustomerRegistration,
    CustomerSession,
    PersonalAccount,
)
from app.db.models import UserProfile

class CustomerSettings(FileConfigSettings):
    config_section: ClassVar[str] = "customer_auth"
    env_fields: ClassVar[frozenset[str]] = frozenset({"customer_auth_pepper"})
    mode: str = ""
    origin: str = ""
    allowed_email: str | None = None
    allowed_google_subject: str | None = None
    customer_auth_pepper: SecretStr = SecretStr("")


customer_settings = CustomerSettings()


GOOGLE_ISSUER = "https://accounts.google.com"
EMAIL_ISSUER = "email-code"
# Every customer account's owner ID is `customer:<account id>`. Host users have
# `google:<sub>`. API routes key data by owner ID, so the two never share data.
CUSTOMER_OWNER_PREFIX = "customer:"
HOST_GOOGLE_PREFIX = "google:"


class AccountUpgradeRequired(LookupError):
    """The account is from before 0.6.0-pilot: its owner ID is a host owner ID.

    Such an account would share that host user's data, so no code path signs in
    to it, links a method to it, or returns it to host code.
    """


def _customer_owned(account):
    if account is not None and not account.owner_id.startswith(CUSTOMER_OWNER_PREFIX):
        raise AccountUpgradeRequired("customer account from before 0.6.0-pilot")
    return account
CODE_TTL = 600
FRESH_SECONDS = 300
SESSION_TTL = 8 * 60 * 60


def digest(value: str) -> str:
    return hashlib.sha256(value.encode()).hexdigest()


def normalized_email(value: str) -> str:
    value = value.strip().lower()
    try:
        value.encode("utf-8")
    except UnicodeError:
        raise ValueError("invalid email") from None
    if any(ord(char) < 33 or ord(char) == 127 for char in value):
        raise ValueError("invalid email")
    if len(value) > 320 or not re.fullmatch(r"[^\s@]+@[^\s@]+\.[^\s@]+", value):
        raise ValueError("invalid email")
    return value


class CodeSender(Protocol):
    async def send_code(self, *, recipient: str, code: str, intent_id: str): ...


@dataclass(frozen=True)
class VerifiedRegistration:
    event_id: str
    account_id: str
    owner_id: str
    verified_at: int
    recipient_ref: str


@dataclass
class RecordingEmailSender:
    messages: list[dict] = field(default_factory=list)

    async def send_code(self, *, recipient: str, code: str, intent_id: str):
        self.messages.append({"recipient": recipient, "code": code, "intent_id": intent_id})


class GoogleExternal:
    """Authlib OIDC verification with an optional in-process test transport."""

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


@dataclass
class CustomerRuntime:
    origin: str
    pepper: bytes
    sender: CodeSender
    google: GoogleExternal
    clock: object = time.time
    mode: str = "synthetic"
    allowed_email: str | None = None
    allowed_google_subject: str | None = None
    on_registered: Callable[[VerifiedRegistration], Awaitable[None]] | None = None
    success_path: str | None = None

    def __post_init__(self):
        self.validate()

    def validate(self):
        from urllib.parse import urlsplit

        p = urlsplit(self.origin)
        if (
            len(self.pepper) < 32
            or not callable(getattr(self.sender, "send_code", None))
            or not isinstance(self.google, GoogleExternal)
            or p.path
            or p.query
            or p.fragment
            or p.username
            or p.password
            or not p.hostname
            or not (
                p.scheme == "https"
                or (p.scheme == "http" and p.hostname in {"localhost", "127.0.0.1"})
            )
        ):
            raise ValueError("Invalid customer runtime")
        if self.mode not in {"synthetic", "sandbox", "public"}:
            raise ValueError("Invalid customer mode")
        if self.mode == "synthetic" and (
            not isinstance(self.sender, RecordingEmailSender) or not self.google.synthetic
        ):
            raise ValueError("Synthetic mode requires recording sender and mock Google")
        if self.mode != "synthetic" and not self.google.synthetic and p.scheme != "https":
            raise ValueError("Live modes require HTTPS")
        if self.mode == "sandbox" and (
            not self.allowed_email
            or normalized_email(self.allowed_email) != self.allowed_email
            or not self.allowed_google_subject
            or not self.allowed_google_subject.isascii()
            or not 1 <= len(self.allowed_google_subject) <= 255
            or not self.allowed_google_subject.isprintable()
        ):
            raise ValueError("Sandbox requires one approved email and Google subject")
        if self.success_path is not None and (
            not self.success_path.startswith("/")
            or self.success_path.startswith("//")
            or "\\" in self.success_path
            or "?" in self.success_path
            or "#" in self.success_path
            or not re.fullmatch(r"/[A-Za-z0-9/_-]*", self.success_path)
        ):
            raise ValueError("Success path must be a local app path")

    @classmethod
    def from_config(cls, *, sender: CodeSender, on_registered=None, success_path="/"):
        config = customer_settings
        if config.mode not in {"sandbox", "public"}:
            raise ValueError("Select sandbox or public explicitly")
        return cls(
            origin=config.origin,
            pepper=config.customer_auth_pepper.get_secret_value().encode(),
            sender=sender,
            google=GoogleExternal(
                auth_settings.google_client_id, auth_settings.google_client_secret
            ),
            mode=config.mode,
            allowed_email=config.allowed_email,
            allowed_google_subject=config.allowed_google_subject,
            on_registered=on_registered,
            success_path=success_path,
        )

    def permits_email(self, email):
        return self.mode != "sandbox" or email == self.allowed_email

    def permits_google(self, subject, email):
        return self.permits_email(email) and (
            self.mode != "sandbox" or subject == self.allowed_google_subject
        )

    async def notify_registered(self, event):
        if event is not None and self.on_registered is not None:
            try:
                await asyncio.wait_for(self.on_registered(event), timeout=5)
            except Exception:  # noqa: BLE001 -- account already committed
                logging.getLogger(__name__).warning("Customer registration callback failed.")

    def now(self):
        return int(self.clock())

    def mac(self, value: str):
        return hmac.new(self.pepper, value.encode(), hashlib.sha256).hexdigest()


async def allow_attempt(
    db, runtime, ip: str, email: str | None, *, now: int | None = None
) -> bool:
    """Atomic shared DB counters.

    An attempt that any limit refuses gives back its global count, so one IP
    cannot spend the global budget. The global counter comes first, so a full
    budget adds no per-IP or per-address row. A refused call deletes a per-IP
    row that it created. So stored rows stay bounded by allowed attempts.

    Call it inside the caller's transaction. The increments and the refund then
    commit together. On Postgres, the global row stays locked until commit, so
    concurrent attempts wait and never see a count that is not yet refunded.

    A request that calls it more than once passes the same `now`. Then all its
    rate rows are in one window, and it takes no new lock in a later window
    after it creates an identity, which could deadlock with another start.
    """
    now = runtime.now() if now is None else now
    window = now // CODE_TTL
    # Keep the previous window's rows. A request that read its window just before
    # a boundary still updates them, so deleting them could leave its UPDATE with
    # no row. On Postgres, skip expired rows that another transaction has locked:
    # cleanup then never waits on a row lock, so it cannot deadlock a request. A
    # later cleanup deletes a skipped row. SQLite omits FOR UPDATE.
    expired = (
        select(CustomerRate.key)
        .where(CustomerRate.expires_at <= now - CODE_TTL)
        .with_for_update(skip_locked=True)
    )
    await db.execute(delete(CustomerRate).where(CustomerRate.key.in_(expired)))
    insert = pg_insert if db.bind.dialect.name == "postgresql" else sqlite_insert

    async def add(dimension: str, step: int = 1) -> int:
        key = runtime.mac(f"{window}:{dimension}")
        await db.execute(
            insert(CustomerRate)
            .values(key=key, count=0, expires_at=(window + 1) * CODE_TTL)
            .on_conflict_do_nothing(index_elements=["key"])
        )
        return await db.scalar(
            update(CustomerRate)
            .where(CustomerRate.key == key)
            .values(count=CustomerRate.count + step)
            .returning(CustomerRate.count)
        )

    allowed = await add("global") <= 100
    if allowed:
        ip_count = await add("ip:" + ip)
        allowed = ip_count <= 20 and not (email and await add("email:" + email) > 5)
        if not allowed and ip_count == 1:
            # This refused call created the per-IP row. Delete it, so refused
            # attempts from many IPs add no rows.
            ip_key = runtime.mac(f"{window}:ip:{ip}")
            await db.execute(delete(CustomerRate).where(CustomerRate.key == ip_key))
    if not allowed:
        await add("global", -1)
    return allowed


async def _new_account(db) -> PersonalAccount:
    account_id = str(uuid.uuid4())
    owner_id = CUSTOMER_OWNER_PREFIX + account_id
    db.add(UserProfile(user_id=owner_id))
    await db.flush()
    account = PersonalAccount(id=account_id, owner_id=owner_id)
    db.add(account)
    await db.flush()
    return account


async def account_for_owner(db, owner_id: str, *, email: str | None = None) -> PersonalAccount:
    """The customer account of an authenticated owner. Raise LookupError if there is none.

    Only call after authenticating the owner. Never accept an owner from client input.
    A `customer:` owner is the account's own owner ID. A host `google:<sub>` owner
    maps to the customer account that the Google identity `<sub>` signs in to. With
    `email`, a missing account is created and bound to that identity. The account's
    owner ID is always `customer:<id>`, never the host owner ID. An account from
    before 0.6.0-pilot raises AccountUpgradeRequired, a subclass of LookupError.
    """
    account = None
    if owner_id.startswith(CUSTOMER_OWNER_PREFIX):
        account = await db.scalar(
            select(PersonalAccount).where(PersonalAccount.owner_id == owner_id)
        )
    elif owner_id.startswith(HOST_GOOGLE_PREFIX) and len(owner_id) > len(HOST_GOOGLE_PREFIX):
        subject = owner_id[len(HOST_GOOGLE_PREFIX):]
        account = await _google_account(db, subject)
        if account is None and email is not None:
            try:
                async with db.begin_nested():
                    account, _ = await _resolve(
                        db, GOOGLE_ISSUER, subject, email, purpose="signin", target=None
                    )
            except IntegrityError:
                # A concurrent request bound this Google identity first. Use its account.
                account = await _google_account(db, subject)
    if account is None:
        raise LookupError("no customer account for this owner")
    return _customer_owned(account)


async def _google_account(db, subject):
    identity = await db.get(CustomerIdentity, (GOOGLE_ISSUER, subject))
    return await db.get(PersonalAccount, identity.account_id) if identity else None


async def resolve_identity(db, issuer, subject, contact, *, purpose, target):
    """The account for a verified method, or None. See `_resolve`."""
    account, _ = await _resolve(db, issuer, subject, contact, purpose=purpose, target=target)
    return account


async def _resolve(db, issuer, subject, contact, *, purpose, target):
    """Return (account or None, whether this call created the account).

    Raise AccountUpgradeRequired before any write when the account is from
    before 0.6.0-pilot.
    """
    identity = await db.get(CustomerIdentity, (issuer, subject))
    if identity:
        if target and identity.account_id != target:
            return None, False
        account = _customer_owned(await db.get(PersonalAccount, identity.account_id))
        identity.contact_email = contact
        return account, False
    if purpose == "reauth":
        # Reauthentication proves a method that the account already has.
        return None, False
    # Linking adds a method to the account. No owner ID or data moves.
    if target:
        account, created = _customer_owned(await db.get(PersonalAccount, target)), False
    else:
        account, created = await _new_account(db), True
    db.add(
        CustomerIdentity(
            issuer=issuer, subject=subject, account_id=account.id, contact_email=contact
        )
    )
    await db.flush()
    return account, created


async def complete_identity(db, config, issuer, subject, contact, *, purpose, target):
    """Commit receipt only for a genuinely new owner; delivery follows the transaction.

    Only a sign-in that creates the account in this transaction is a registration.
    A host Google user who signs in as a customer for the first time gets a new
    customer account, so that counts. An account that a host session created
    earlier for linking does not.
    """
    account, created = await _resolve(
        db, issuer, subject, contact, purpose=purpose, target=target
    )
    event = None
    if account and created and purpose == "signin":
        event = VerifiedRegistration(
            event_id=str(uuid.uuid5(uuid.NAMESPACE_URL, "customer-registration:" + account.id)),
            account_id=account.id,
            owner_id=account.owner_id,
            verified_at=config.now(),
            recipient_ref=str(uuid.uuid4()),
        )
        db.add(
            CustomerRegistration(
                event_id=event.event_id,
                account_id=event.account_id,
                verified_at=event.verified_at,
                recipient_ref=event.recipient_ref,
                recipient_email=contact,
            )
        )
        await db.flush()
    return account, event


async def verified_contact(db, account_id, *, app_verified=False):
    # Provider contacts remain useful for admission, never public account step-up.
    return await db.scalar(
        select(CustomerIdentity.contact_email)
        .where(
            CustomerIdentity.account_id == account_id,
            *([CustomerIdentity.issuer == EMAIL_ISSUER] if app_verified else []),
        )
        .order_by(CustomerIdentity.issuer, CustomerIdentity.subject)
        .limit(1)
    )


async def session_account(db, token: str, now: int):
    session = await db.get(CustomerSession, digest(token))
    if not session or session.revoked or session.expires_at <= now:
        return None
    account = await db.get(PersonalAccount, session.account_id)
    return account, session.authenticated_at


async def issue_session(db, account_id: str, now: int, old_token: str | None):
    if old_token:
        await db.execute(
            update(CustomerSession)
            .where(CustomerSession.token_hash == digest(old_token))
            .values(revoked=True)
        )
    token = secrets.token_urlsafe(32)
    db.add(
        CustomerSession(
            token_hash=digest(token),
            account_id=account_id,
            authenticated_at=now,
            expires_at=now + SESSION_TTL,
        )
    )
    await db.flush()
    return token


async def claim_intent(db, runtime, intent_id, binding, kind, *, max_attempts=5):
    # UPDATE serializes attempts and consumption on Postgres and SQLite.
    return await db.scalar(
        update(CustomerIntent)
        .where(
            CustomerIntent.id == intent_id,
            CustomerIntent.kind == kind,
            CustomerIntent.binding == digest(binding),
            CustomerIntent.consumed.is_(False),
            CustomerIntent.expires_at > runtime.now(),
            CustomerIntent.attempts < max_attempts,
        )
        .values(attempts=CustomerIntent.attempts + 1)
        .returning(CustomerIntent)
        .execution_options(populate_existing=True)
    )

"""The customer account core: accounts, linked methods, sessions, and rate limits.

Each sign-in method is a module in `app/customer_methods/`. This module knows no
provider. It imports a method module only to build the runtime from the config.
"""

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

from pydantic import SecretStr
from sqlalchemy import delete, select, update
from sqlalchemy.exc import IntegrityError
from sqlalchemy.dialects.postgresql import insert as pg_insert
from sqlalchemy.dialects.sqlite import insert as sqlite_insert
from sqlalchemy.ext.asyncio import AsyncSession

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
    env_fields: ClassVar[frozenset[str]] = frozenset(
        {
            "customer_auth_pepper",
            "twilio_api_key_sid",
            "twilio_api_key_secret",
            "apple_private_key",
        }
    )
    mode: str = ""
    origin: str = ""
    methods: list[str] = ["email", "google"]
    allowed_email: str | None = None
    allowed_google_subject: str | None = None
    allowed_apple_subject: str | None = None
    allowed_phone_number: str | None = None
    # Days between a deletion request and permanent deletion. 0 deletes at once.
    deletion_grace_days: int = 30
    # Minutes after a sign-in in which the customer can add a method or delete the
    # account. Any linked method counts. 1 to 60.
    owner_proof_minutes: int = 15
    # Two-letter country codes that can get a text.
    sms_countries: list[str] = ["US", "CA"]
    sms_verify_service_sid: str = ""
    # Texts sent in one UTC day.
    sms_daily_per_number: int = 5
    sms_daily_per_ip: int = 20
    sms_daily_global: int = 200
    # A text code to a number with no account creates an account. Off by default.
    sms_signup: bool = False
    # Sign-up texts in one UTC day, for the whole app. They also count for the caps above.
    sms_daily_signups: int = 50
    apple_team_id: str = ""
    apple_key_id: str = ""
    # The website's client ID. Empty turns the website's Apple button off.
    apple_services_id: str = ""
    # The iOS app's client ID. Empty turns the native Apple button off.
    apple_bundle_id: str = ""
    customer_auth_pepper: SecretStr = SecretStr("")
    twilio_api_key_sid: str = ""
    twilio_api_key_secret: SecretStr = SecretStr("")
    apple_private_key: SecretStr = SecretStr("")


customer_settings = CustomerSettings()


GOOGLE_ISSUER = "https://accounts.google.com"
EMAIL_ISSUER = "email-code"
APPLE_ISSUER = "https://appleid.apple.com"
PHONE_ISSUER = "phone"
# The methods that create an account on a first sign-in. A text code does so only with
# `sms_signup`.
SIGNUP_METHODS = frozenset({"email", "google", "apple"})
METHOD_BY_ISSUER = {
    EMAIL_ISSUER: "email",
    GOOGLE_ISSUER: "google",
    APPLE_ISSUER: "apple",
    PHONE_ISSUER: "sms",
}
METHODS = frozenset(METHOD_BY_ISSUER.values())
ISSUER_BY_METHOD = {method: issuer for issuer, method in METHOD_BY_ISSUER.items()}
ACTIVE = "active"
PENDING_DELETION = "pending_deletion"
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


class AccountPendingDeletion(LookupError):
    """The customer asked to delete this account. Only a restore opens it again."""


class MethodAlreadyLinked(Exception):
    """A link of a method kind that the account already has.

    An account has at most one method of each kind: one email, one Google identity, one
    Apple identity, and one phone number. A link of the same identity again is refused too.
    """


async def has_method(db, account_id: str, method: str) -> bool:
    """Whether the account has a linked method of this kind."""
    return (
        await db.scalar(
            select(CustomerIdentity.subject)
            .where(
                CustomerIdentity.account_id == account_id,
                CustomerIdentity.issuer == ISSUER_BY_METHOD[method],
            )
            .limit(1)
        )
        is not None
    )


CODE_TTL = 600
# The default owner proof window. `CustomerRuntime.fresh_seconds` is the value in use.
FRESH_SECONDS = 15 * 60
MIN_FRESH_SECONDS = 60
MAX_FRESH_SECONDS = 60 * 60
SESSION_TTL = 8 * 60 * 60
RESTORE_TTL = 600
DAY = 24 * 60 * 60
MAX_GRACE_DAYS = 365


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
    # The method of the sign-up: email, google, apple, or sms. After an `sms` sign-up the
    # account has no email address, and the receipt's `recipient_email` is empty.
    method: str | None = None


@dataclass(frozen=True)
class DeletedAccount:
    """The account that an `on_delete` callback cleans up after."""

    account_id: str
    owner_id: str


@dataclass
class RecordingEmailSender:
    messages: list[dict] = field(default_factory=list)

    async def send_code(self, *, recipient: str, code: str, intent_id: str):
        self.messages.append({"recipient": recipient, "code": code, "intent_id": intent_id})


class MethodProvider:
    """A sign-in method's provider client. `synthetic` is True for a test double."""

    kind: ClassVar[str]
    synthetic: bool = False


@dataclass
class CustomerRuntime:
    origin: str
    pepper: bytes
    # Sends email codes. Required only while the email method is on.
    sender: CodeSender | None = None
    google: MethodProvider | None = None
    clock: object = time.time
    mode: str = "synthetic"
    allowed_email: str | None = None
    allowed_google_subject: str | None = None
    on_registered: Callable[[VerifiedRegistration], Awaitable[None]] | None = None
    success_path: str | None = None
    apple: MethodProvider | None = None
    sms: MethodProvider | None = None
    methods: frozenset[str] = frozenset({"email", "google"})
    grace_days: int = 30
    # The path of the account screen. Reauthentication and Google or Apple linking return to it.
    account_path: str = "/account"
    # Each runs inside the transaction that deletes the account. See RECIPE.md.
    on_delete: tuple[Callable[[AsyncSession, DeletedAccount], Awaitable[None]], ...] = ()
    # Keep the profile row, without its values, for records that the app must keep.
    keep_profile: bool = False
    allowed_apple_subject: str | None = None
    allowed_phone_number: str | None = None
    # Seconds after a sign-in in which the browser session proves the owner. A link
    # must also finish within this time after it starts, and its intent expires
    # `CODE_TTL` (ten minutes) after the start. So the shorter of the two applies.
    fresh_seconds: int = FRESH_SECONDS

    def __post_init__(self):
        self.validate()

    def validate(self):
        from urllib.parse import urlsplit

        p = urlsplit(self.origin)
        email = "email" in self.methods
        if (
            len(self.pepper) < 32
            or (email and not callable(getattr(self.sender, "send_code", None)))
            or not self._providers_ok()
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
        if not self.methods & SIGNUP_METHODS and not getattr(self.sms, "signup", False):
            # "Text code only" needs sign-up, or no person could ever get an account.
            raise ValueError(
                'No enabled method can create an account: with methods = ["sms"], '
                "set sms_signup = true"
            )
        if self.mode not in {"synthetic", "sandbox", "public"}:
            raise ValueError("Invalid customer mode")
        if self.mode == "synthetic" and (
            (email and not isinstance(self.sender, RecordingEmailSender))
            or not all(provider.synthetic for provider in self._providers())
        ):
            raise ValueError("Synthetic mode requires a recording sender and test providers")
        if (
            self.mode != "synthetic"
            and p.scheme != "https"
            and not all(provider.synthetic for provider in self._providers())
        ):
            raise ValueError("Live modes require HTTPS")
        if self.mode == "sandbox" and not self._sandbox_ok():
            raise ValueError(
                "Sandbox requires the approved email (email or google), Google subject "
                "(google), and phone number (sms) of each enabled method"
            )
        if not 0 <= self.grace_days <= MAX_GRACE_DAYS:
            raise ValueError("The deletion grace period must be 0 to 365 days")
        if (
            not isinstance(self.fresh_seconds, int)
            or not MIN_FRESH_SECONDS <= self.fresh_seconds <= MAX_FRESH_SECONDS
        ):
            raise ValueError("The owner proof window must be 1 to 60 minutes")
        if not re.fullmatch(r"/[A-Za-z0-9_-][A-Za-z0-9/_-]*", self.account_path):
            raise ValueError("Account path must be a local app path")
        if self.success_path is not None and (
            not self.success_path.startswith("/")
            or self.success_path.startswith("//")
            or "\\" in self.success_path
            or "?" in self.success_path
            or "#" in self.success_path
            or not re.fullmatch(r"/[A-Za-z0-9/_-]*", self.success_path)
        ):
            raise ValueError("Success path must be a local app path")

    def _providers(self) -> list[MethodProvider]:
        return [
            provider for provider in (self.google, self.apple, self.sms) if provider is not None
        ]

    def _providers_ok(self) -> bool:
        """Every enabled method is known, and its provider is of the right kind."""
        slots = {"google": self.google, "apple": self.apple, "sms": self.sms}
        return (
            bool(self.methods)
            and self.methods <= METHODS
            and all(slots[method] is not None for method in self.methods if method in slots)
            and all(
                isinstance(provider, MethodProvider) and provider.kind == method
                for method, provider in slots.items()
                if provider is not None
            )
        )

    @classmethod
    def from_config(
        cls, *, sender: CodeSender | None = None, on_registered=None, success_path="/",
        account_path="/account", on_delete=(), keep_profile=False,
    ):
        """Build the runtime from `[customer_auth]`. `sender` is required only with email on."""
        # Imported here: the method modules import this module.
        from app.customer_methods.apple import AppleProvider
        from app.customer_methods.google import GoogleExternal
        from app.customer_methods.sms import SmsProvider

        config = customer_settings
        methods = frozenset(config.methods)
        if config.mode not in {"sandbox", "public"}:
            raise ValueError("Select sandbox or public explicitly")
        return cls(
            origin=config.origin,
            pepper=config.customer_auth_pepper.get_secret_value().encode(),
            sender=sender,
            google=GoogleExternal(
                auth_settings.google_client_id, auth_settings.google_client_secret
            )
            if "google" in methods
            else None,
            # Kept while Apple credentials exist, also with the method turned off:
            # permanent deletion must still revoke stored Apple tokens.
            apple=AppleProvider.from_config(config)
            if "apple" in methods or config.apple_private_key.get_secret_value()
            else None,
            sms=SmsProvider.from_config(config) if "sms" in methods else None,
            methods=methods,
            grace_days=config.deletion_grace_days,
            fresh_seconds=config.owner_proof_minutes * 60,
            account_path=account_path,
            on_delete=tuple(on_delete),
            keep_profile=keep_profile,
            allowed_apple_subject=config.allowed_apple_subject,
            allowed_phone_number=config.allowed_phone_number,
            mode=config.mode,
            allowed_email=config.allowed_email,
            allowed_google_subject=config.allowed_google_subject,
            on_registered=on_registered,
            success_path=success_path,
        )

    def offers(self, method: str | None, *, phone_app: bool = False) -> bool:
        """Whether a customer can use this method now, on the website or in the phone app.

        Apple has its own client ID, and so its own switch, for each of the two.
        """
        if method not in self.methods:
            return False
        if method != "apple":
            return True
        return bool(self.apple.bundle_id if phone_app else self.apple.services_id)

    def _sandbox_ok(self) -> bool:
        """Whether each enabled method has its approved principal.

        A Google sign-in in sandbox mode must match the approved email too, so Google needs
        both. A method that is off needs nothing. Apple needs nothing: without an approved
        Apple subject, sandbox mode refuses every Apple sign-in.
        """
        if {"email", "google"} & self.methods and (
            not self.allowed_email or normalized_email(self.allowed_email) != self.allowed_email
        ):
            return False
        subject = self.allowed_google_subject
        if "google" in self.methods and (
            not subject
            or not subject.isascii()
            or not 1 <= len(subject) <= 255
            or not subject.isprintable()
        ):
            return False
        if "sms" in self.methods:
            number = self.allowed_phone_number
            try:
                return bool(number) and self.sms.normalize(number) == number
            except ValueError:
                return False
        return True

    def permits_email(self, email):
        return self.mode != "sandbox" or email == self.allowed_email

    def permits_google(self, subject, email):
        return self.permits_email(email) and (
            self.mode != "sandbox" or subject == self.allowed_google_subject
        )

    def permits_apple(self, subject):
        return self.mode != "sandbox" or (
            bool(self.allowed_apple_subject) and subject == self.allowed_apple_subject
        )

    def permits_phone(self, number):
        return self.mode != "sandbox" or (
            bool(self.allowed_phone_number) and number == self.allowed_phone_number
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


async def count_rate(db, key: str, step: int, *, expires_at: int) -> int:
    """Add `step` to a counter row, which this call creates if needed. Return the new count."""
    insert = pg_insert if db.bind.dialect.name == "postgresql" else sqlite_insert
    await db.execute(
        insert(CustomerRate)
        .values(key=key, count=0, expires_at=expires_at)
        .on_conflict_do_nothing(index_elements=["key"])
    )
    return await db.scalar(
        update(CustomerRate)
        .where(CustomerRate.key == key)
        .values(count=CustomerRate.count + step)
        .returning(CustomerRate.count)
    )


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

    async def add(dimension: str, step: int = 1) -> int:
        key = runtime.mac(f"{window}:{dimension}")
        return await count_rate(db, key, step, expires_at=(window + 1) * CODE_TTL)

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
    before 0.6.0-pilot raises AccountUpgradeRequired, and an account that waits for
    deletion raises AccountPendingDeletion. Both are subclasses of LookupError.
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
    if _customer_owned(account).status != ACTIVE:
        raise AccountPendingDeletion("the customer asked to delete this account")
    return account


async def _google_account(db, subject):
    identity = await db.get(CustomerIdentity, (GOOGLE_ISSUER, subject))
    return await db.get(PersonalAccount, identity.account_id) if identity else None


async def resolve_identity(db, issuer, subject, contact, *, purpose, target):
    """The account for a verified method, or None. See `_resolve`."""
    account, _ = await _resolve(db, issuer, subject, contact, purpose=purpose, target=target)
    return account


async def lock_account(db, account_id) -> PersonalAccount | None:
    """Lock the account row for the rest of the transaction, and read it again.

    On Postgres this is `FOR NO KEY UPDATE`. Two links, or a link and a deletion
    request, still wait for each other. A write that refers to the account, such as
    a new session of a sign-in in another tab, takes only a shared key lock on the
    account row. That lock does not wait for this one, so the two cannot wait on
    each other. The lock query does not flush pending writes first. A deletion
    request also locks the account row before it ends the sessions, so the two take
    these locks in the same order.
    """
    with db.no_autoflush:
        return await db.scalar(
            select(PersonalAccount)
            .where(PersonalAccount.id == account_id)
            .with_for_update(key_share=True)
            .execution_options(populate_existing=True)
        )


async def revoke_live_session(db, account_id: str, token: str):
    """End a session of the account that is not ended yet.

    Return its (sign-in time, method, expiry time), or None. One UPDATE checks and
    ends the session. If a sign-in in another tab or a logout ended it first, this
    returns None after that transaction commits. The UPDATE can wait, so the caller
    reads the clock after it and checks the expiry time.
    """
    row = (
        await db.execute(
            update(CustomerSession)
            .where(
                CustomerSession.token_hash == digest(token),
                CustomerSession.account_id == account_id,
                CustomerSession.revoked.is_(False),
                CustomerSession.purpose == "session",
            )
            .values(revoked=True)
            .returning(
                CustomerSession.authenticated_at,
                CustomerSession.method,
                CustomerSession.expires_at,
            )
        )
    ).first()
    return None if row is None else (row.authenticated_at, row.method, row.expires_at)


async def _resolve(db, issuer, subject, contact, *, purpose, target, private_relay=False):
    """Return (account or None, whether this call created the account).

    A sign-in can return an account that waits for deletion. The caller then
    offers a restore, never a session.

    Raise AccountUpgradeRequired before any write when the account is from
    before 0.6.0-pilot. Raise MethodAlreadyLinked for a link of a kind that the
    target account already has, also the same identity again. The link start
    checks this too. This check catches a link that another link of its kind
    finished first.

    A link locks the account row first (`lock_account`). Two links of one kind on
    two intents then finish one after the other, and the second one sees the first
    one's identity.
    """
    if purpose == "link":
        locked = await lock_account(db, target)
        # The wait can be long: a deletion request can stop the account in that time.
        if locked is None or locked.status != ACTIVE:
            return None, False
        _customer_owned(locked)
        if await has_method(db, target, METHOD_BY_ISSUER[issuer]):
            raise MethodAlreadyLinked("the account already has a method of this kind")
    identity = await db.get(CustomerIdentity, (issuer, subject))
    if identity:
        if target and identity.account_id != target:
            return None, False
        account = _customer_owned(await db.get(PersonalAccount, identity.account_id))
        identity.contact_email = contact
        identity.private_relay = private_relay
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
            issuer=issuer,
            subject=subject,
            account_id=account.id,
            contact_email=contact,
            private_relay=private_relay,
        )
    )
    await db.flush()
    return account, created


async def complete_identity(
    db, config, issuer, subject, contact, *, purpose, target, private_relay=False
):
    """Commit receipt only for a genuinely new owner; delivery follows the transaction.

    Only a sign-in that creates the account in this transaction is a registration.
    A host Google user who signs in as a customer for the first time gets a new
    customer account, so that counts. An account that a host session created
    earlier for linking does not.

    A text-code sign-up has no email address. Its receipt stores an empty
    `recipient_email`, so the schema needs no change. The first link of a method with
    a verified address (email code, Google, or Apple) fills it in. Each receipt write
    skips an address that `receipt_address` refuses.
    """
    account, created = await _resolve(
        db, issuer, subject, contact, purpose=purpose, target=target, private_relay=private_relay
    )
    event = None
    if account and created and purpose == "signin":
        event = VerifiedRegistration(
            event_id=str(uuid.uuid5(uuid.NAMESPACE_URL, "customer-registration:" + account.id)),
            account_id=account.id,
            owner_id=account.owner_id,
            verified_at=config.now(),
            recipient_ref=str(uuid.uuid4()),
            method=METHOD_BY_ISSUER[issuer],
        )
        db.add(
            CustomerRegistration(
                event_id=event.event_id,
                account_id=event.account_id,
                verified_at=event.verified_at,
                recipient_ref=event.recipient_ref,
                # An address that the lifecycle-email recipe refuses would stop its feed, so
                # the receipt stays empty. Sign-in accepts the address, as before.
                recipient_email=contact if receipt_address(contact) else "",
            )
        )
        await db.flush()
    elif account and purpose == "link" and receipt_address(contact):
        # A phone-only account's receipt has no address. The first link that brings a
        # usable verified address fills it, with the link time as its signup time. Its IDs
        # stay, and no new event fires. A later link never changes an address. The link
        # holds the account lock, and the receipt row comes after it, as in the purge.
        await db.execute(
            update(CustomerRegistration)
            .where(
                CustomerRegistration.account_id == account.id,
                CustomerRegistration.recipient_email == "",
            )
            .values(recipient_email=contact, verified_at=config.now())
        )
    return account, event


def receipt_address(address) -> bool:
    """Whether the lifecycle-email recipe accepts the address (its `VerifiedSignup` rules).

    Migration `recipe_customer_v4` has a copy of this rule, because a migration imports no
    app code.
    """
    return (
        isinstance(address, str)
        and 3 <= len(address) <= 320
        and address.count("@") == 1
        and not any(char.isspace() or not char.isprintable() for char in address)
    )


async def fill_empty_receipt(db, config, account_id) -> None:
    """Give an empty receipt the account's first usable address, as `recipe_customer_v4` does.

    Call it while the transaction holds the account lock. The address comes from the email
    code, Google, and Apple identities, in issuer and subject order.
    """
    addresses = await db.scalars(
        select(CustomerIdentity.contact_email)
        .where(
            CustomerIdentity.account_id == account_id,
            CustomerIdentity.issuer.in_((EMAIL_ISSUER, GOOGLE_ISSUER, APPLE_ISSUER)),
            CustomerIdentity.contact_email.is_not(None),
        )
        .order_by(CustomerIdentity.issuer, CustomerIdentity.subject)
    )
    address = next((value for value in addresses if receipt_address(value)), None)
    if address is not None:
        await db.execute(
            update(CustomerRegistration)
            .where(
                CustomerRegistration.account_id == account_id,
                CustomerRegistration.recipient_email == "",
            )
            .values(recipient_email=address, verified_at=config.now())
        )


async def verified_contact(db, account_id, *, app_verified=False):
    # Provider contacts remain useful for admission. A deletion code from the phone app goes
    # only to an app-verified contact (app_verified=True).
    return await db.scalar(
        select(CustomerIdentity.contact_email)
        .where(
            CustomerIdentity.account_id == account_id,
            CustomerIdentity.contact_email.is_not(None),
            *([CustomerIdentity.issuer == EMAIL_ISSUER] if app_verified else []),
        )
        .order_by(CustomerIdentity.issuer, CustomerIdentity.subject)
        .limit(1)
    )


async def account_phone(db, account_id) -> str | None:
    """The account's phone number in E.164 form, or None. An account has at most one."""
    return await db.scalar(
        select(CustomerIdentity.subject).where(
            CustomerIdentity.account_id == account_id, CustomerIdentity.issuer == PHONE_ISSUER
        )
    )


def masked_email(contact: str | None) -> str:
    """Enough of an address for its owner to know it, and not enough for another person."""
    name, _, domain = (contact or "").partition("@")
    return f"{name[:1]}…@{domain}" if domain else ""


def masked_phone(number: str) -> str:
    """The last two digits only. A phone company can give the number to a new person."""
    return f"the phone number ending in {number[-2:]}"


async def account_admitted(db, config, account_id) -> bool:
    """Whether the mode admits this account. An account with no usable method is refused.

    A text-code sign-up makes an account with a phone number and no email address. The
    mode admits it by its number: every number in public mode, the approved one in sandbox.
    """
    contact = await verified_contact(db, account_id)
    if contact and config.permits_email(contact):
        return True
    phone = await account_phone(db, account_id)
    if phone and config.permits_phone(phone):
        return True
    if config.mode != "sandbox" or not config.allowed_apple_subject:
        return False
    # In sandbox mode, the approved Apple account can have a private relay address.
    identity = await db.get(CustomerIdentity, (APPLE_ISSUER, config.allowed_apple_subject))
    return identity is not None and identity.account_id == account_id


async def linked_identities(db, account_id) -> list[CustomerIdentity]:
    return list(
        await db.scalars(
            select(CustomerIdentity)
            .where(CustomerIdentity.account_id == account_id)
            .order_by(CustomerIdentity.issuer, CustomerIdentity.subject)
        )
    )


async def proof_methods(db, account_id) -> set[str]:
    """The methods whose fresh sign-in proves the owner: every method linked to the account."""
    return {METHOD_BY_ISSUER[i.issuer] for i in await linked_identities(db, account_id)}


async def has_owner_proof(db, config, session: CustomerSession) -> bool:
    """True when this browser session is a fresh sign-in with a linked method that is on.

    Every linked method counts, a text code too. The window is `config.fresh_seconds`.
    """
    return (
        0 <= config.now() - session.authenticated_at <= config.fresh_seconds
        and config.offers(session.method)
        and session.method in await proof_methods(db, session.account_id)
    )


async def live_session(db, token: str, now: int, *, purpose: str = "session"):
    # Read the row again when this transaction already has it: a restore calls this twice.
    session = await db.get(CustomerSession, digest(token), populate_existing=True)
    if (
        not session
        or session.revoked
        or session.expires_at <= now
        or session.purpose != purpose
    ):
        return None
    return session


async def session_account(db, token: str, now: int):
    """The (account, session) of a browser session, or None. Never an account in deletion."""
    session = await live_session(db, token, now)
    if session is None:
        return None
    account = await db.get(PersonalAccount, session.account_id)
    # Permanent deletion can commit between the two reads.
    if account is None or account.status != ACTIVE:
        return None
    return account, session


async def issue_session(
    db, account_id: str, now: int, old_token: str | None, *,
    method: str | None = None, purpose: str = "session", ttl: int = SESSION_TTL,
    authenticated_at: int | None = None,
):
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
            authenticated_at=now if authenticated_at is None else authenticated_at,
            expires_at=now + ttl,
            method=method,
            purpose=purpose,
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

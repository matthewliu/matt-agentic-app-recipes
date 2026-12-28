"""Text-code sign-in for a linked phone number, with Twilio Verify.

Twilio makes, sends, and checks each code. The app never sees or stores one. A
later provider needs a new `SmsVerifier` only.

A sign-in never shows whether a number is linked: the reply is the same, the text
goes out after the reply, and every failed check takes the same time.

With `sms_signup`, a sign-in to a number with no account sends a code too, and the
correct code creates an account whose only method is the number. A separate daily
cap limits these sign-up texts.
"""

import asyncio
import json
import logging
import math
import re
import secrets
import time
import uuid
from dataclasses import dataclass, field
from typing import Protocol

import httpx2
import phonenumbers
from fastapi import APIRouter, BackgroundTasks, Depends, HTTPException, Request, Response
from pydantic import Field
from sqlalchemy import delete, select, update
from sqlalchemy.exc import IntegrityError
from sqlalchemy.ext.asyncio import AsyncSession

from app.auth import customer
from app.auth.middleware import client_ip
from app.customer_methods import flow
from app.db.customer_models import CustomerIdentity, CustomerIntent, PersonalAccount
from app.db.engine import get_db
from app.services.customer_identity import (
    ACTIVE,
    CODE_TTL,
    DAY,
    PHONE_ISSUER,
    AccountUpgradeRequired,
    MethodAlreadyLinked,
    MethodProvider,
    account_phone,
    allow_attempt,
    claim_intent,
    count_rate,
    digest,
    lock_account,
)

KIND = "sms"
router = APIRouter(prefix="/sms", dependencies=[Depends(flow.enabled(KIND))])
logger = logging.getLogger(__name__)

TWILIO_VERIFY = "https://verify.twilio.com/v2/Services/"
PROVIDER_TIMEOUT = 10
# Time that a check keeps for its own work after the provider call.
DEADLINE_MARGIN = 0.2
# Minimum time of a sign-in or link start. A number that gets a text needs more database writes.
START_SECONDS = 0.5
# Premium-rate and toll-free numbers are the usual targets of SMS fraud.
TEXT_NUMBER_TYPES = frozenset(
    {phonenumbers.PhoneNumberType.MOBILE, phonenumbers.PhoneNumberType.FIXED_LINE_OR_MOBILE}
)


class SmsVerifier(Protocol):
    async def start(self, number: str) -> str:
        """Send a code to an E.164 number. Return the provider's ID for this text."""

    async def check(self, reference: str, code: str) -> bool:
        """Whether `code` is the code of that text."""


class TwilioVerify:
    """Twilio Verify through its REST API."""

    def __init__(self, service_sid: str, key_sid: str, key_secret: str, transport=None):
        if not re.fullmatch(r"VA[0-9a-f]{32}", service_sid):
            raise ValueError("Set sms_verify_service_sid to a Verify Service SID")
        if not key_sid.strip() or not key_secret.strip():
            raise ValueError("Twilio API key settings are required")
        self._url = TWILIO_VERIFY + service_sid
        self._options = {
            "auth": (key_sid, key_secret),
            "timeout": PROVIDER_TIMEOUT,
            "follow_redirects": False,
            "trust_env": False,
            **({"transport": transport} if transport is not None else {}),
        }

    async def _post(self, path: str, data: dict) -> httpx2.Response:
        async with httpx2.AsyncClient(**self._options) as client:
            return await client.post(f"{self._url}/{path}", data=data)

    async def start(self, number: str) -> str:
        response = await self._post("Verifications", {"To": number, "Channel": "sms"})
        reference = response.json().get("sid") if response.status_code == 201 else None
        if not isinstance(reference, str) or not re.fullmatch(r"VE[0-9a-f]{32}", reference):
            # The status only: a Twilio error text can hold the phone number.
            raise RuntimeError(f"Twilio Verify refused the text ({response.status_code})")
        return reference

    async def check(self, reference: str, code: str) -> bool:
        response = await self._post(
            "VerificationCheck", {"VerificationSid": reference, "Code": code}
        )
        if response.status_code == 404:
            return False  # Expired, already used, or too many tries.
        if response.status_code not in {200, 201}:
            raise RuntimeError(f"Twilio Verify refused the check ({response.status_code})")
        return response.json().get("status") == "approved"


@dataclass
class FakeSmsVerifier:
    """Records texts in memory for tests and local runs. It sends nothing."""

    messages: list[dict] = field(default_factory=list)

    async def start(self, number: str) -> str:
        reference = f"fake-{uuid.uuid4()}"
        code = f"{secrets.randbelow(1000000):06d}"
        self.messages.append({"number": number, "code": code, "reference": reference})
        return reference

    async def check(self, reference: str, code: str) -> bool:
        for message in self.messages:
            if message["reference"] == reference and message["code"] == code:
                message["code"] = None  # Each code works once.
                return True
        return False


class CountryNotSupported(ValueError):
    pass


class SmsProvider(MethodProvider):
    """The SMS policy (countries and daily caps) around one `SmsVerifier`."""

    kind = KIND

    def __init__(
        self, verifier: SmsVerifier, *, countries=("US", "CA"), per_number: int = 5,
        per_ip: int = 20, per_day: int = 200, failure_seconds: float = 3.0,
        signup: bool = False, per_signup: int = 50,
    ):
        self.verifier = verifier
        self.synthetic = isinstance(verifier, FakeSmsVerifier)
        self.countries = tuple(countries)
        self.per_number, self.per_ip, self.per_day = per_number, per_ip, per_day
        self.failure_seconds = failure_seconds
        # Whether a text code to a number with no account creates an account.
        self.signup, self.per_signup = signup, per_signup
        if not self.countries or not set(self.countries) <= phonenumbers.SUPPORTED_REGIONS:
            raise ValueError("sms_countries must list two-letter country codes")
        if min(per_number, per_ip, per_day, per_signup) < 1:
            raise ValueError("SMS daily caps must be 1 or more")

    @classmethod
    def from_config(cls, config) -> "SmsProvider":
        return cls(
            TwilioVerify(
                config.sms_verify_service_sid,
                config.twilio_api_key_sid,
                config.twilio_api_key_secret.get_secret_value(),
            ),
            countries=config.sms_countries,
            per_number=config.sms_daily_per_number,
            per_ip=config.sms_daily_per_ip,
            per_day=config.sms_daily_global,
            signup=config.sms_signup,
            per_signup=config.sms_daily_signups,
        )

    def normalize(self, raw: str) -> str:
        """The E.164 form of a number that may get a text, or raise ValueError."""
        try:
            # A number without `+` uses the first country in the list.
            number = phonenumbers.parse(raw, self.countries[0])
        except phonenumbers.NumberParseException:
            raise ValueError("invalid phone number") from None
        if number.extension or not phonenumbers.is_valid_number(number):
            raise ValueError("invalid phone number")
        # `+1` covers more than twenty countries, so check the region, not the prefix.
        if phonenumbers.region_code_for_number(number) not in self.countries:
            raise CountryNotSupported
        if phonenumbers.number_type(number) not in TEXT_NUMBER_TYPES:
            raise ValueError("invalid phone number")
        return phonenumbers.format_number(number, phonenumbers.PhoneNumberFormat.E164)


class SmsStart(flow.Start):
    phone: str = Field(max_length=40)


def app_cap(config) -> dict[str, int]:
    """The daily cap that every text shares: the app's largest cost."""
    return {"sms": config.sms.per_day}


def signup_cap(config) -> dict[str, int]:
    """The daily cap of sign-up texts, for the whole app.

    A flood of sign-ups to new numbers then cannot use the whole app cap in one day, so the
    rest of it stays for texts to numbers that already have an account.
    """
    return {"sms-signup": config.sms.per_signup}


def caller_caps(config, ip: str, number: str, purpose: str) -> dict[str, int]:
    """The daily caps of one IP address and one number.

    Every admitted sign-in start uses up these caps: for a number with an account, a new
    number, and a refused number alike. Otherwise the caller's own counters would show
    whether a number has an account. A link uses up only its own caps, so a link has caps
    of its own. A shared cap would show, by a refused link, that the number is linked to
    another account.
    """
    group = "-link" if purpose == "link" else ""
    return {
        f"sms-ip{group}:" + ip: config.sms.per_ip,
        f"sms-number{group}:" + number: config.sms.per_number,
    }


async def allow_text(db, config, caps: dict[str, int], *, now: int) -> bool:
    """Count one text against each daily cap, or refuse it and count nothing in this call.

    A start makes two calls: first with the caller caps, then with the sign-up cap and the
    app cap. A refusal in the second call leaves the counts of the first call in place. Do
    not put all the caps in one call: a refusal of the sign-up cap would then give back the
    caller caps, and the caller's counters would show whether a number has an account. The
    order, after the rows of `allow_attempt`, is always the same, so two requests cannot
    deadlock.
    """
    day = now // DAY
    counted = []
    for dimension, limit in caps.items():
        key = config.mac(f"day:{day}:{dimension}")
        counted.append(key)
        if await count_rate(db, key, 1, expires_at=(day + 1) * DAY) > limit:
            for spent in counted:
                await count_rate(db, spent, -1, expires_at=(day + 1) * DAY)
            cap_reached(day, dimension)
            return False
    return True


# The caps that this process logged as full, for each UTC day.
_reported_caps: set[tuple[int, str]] = set()


def cap_reached(day: int, dimension: str) -> None:
    """Log the first refusal of each cap in one UTC day, in this process.

    The event names the cap only, never the number or the IP address of its key. A full cap
    can show SMS pumping, or new customers who get no text, so alert on it.
    """
    cap = dimension.split(":", 1)[0]
    # A request that read its day before UTC midnight can finish after a log of the new day.
    # The entries of its day are gone by then, so skip every day before the newest one.
    newest = max((logged for logged, _ in _reported_caps), default=day)
    if day < newest or (day, cap) in _reported_caps:
        return
    _reported_caps.difference_update({item for item in _reported_caps if item[0] < day})
    _reported_caps.add((day, cap))
    logger.warning(json.dumps({"event": "customer_sms_cap_reached", "cap": cap}))


async def refund_signup(db, config, day: int) -> None:
    """Give back one place of the sign-up cap and one of the app cap of that day.

    Both together: a sign-up place given back alone would let refused sign-ups use more
    of the app cap than the sign-up cap allows. The order is the order of `allow_text`.
    """
    for dimension in (*signup_cap(config), *app_cap(config)):
        await count_rate(db, config.mac(f"day:{day}:{dimension}"), -1, expires_at=(day + 1) * DAY)


async def phone_identity(db, number: str) -> CustomerIdentity | None:
    return await db.get(CustomerIdentity, (PHONE_ISSUER, number))


async def text_deadline(db, number: str, purpose: str, *, signup: bool = False) -> float:
    """The time until which a text to this number can lead to something. 0 means never.

    A sign-in needs an account that can sign in: after the grace period, a text would cost
    money and open nothing. With `signup`, a sign-in also accepts a number without an
    account, because the code creates one. A link also accepts a number without an account.
    It accepts a number of another active account too: only the code's owner sees that it
    is in use.

    Compare it with a clock that you read after this call. The grace period can end while
    the database answers.
    """
    identity = await phone_identity(db, number)
    if identity is None:
        return math.inf if purpose == "link" or signup else 0
    account = await db.get(PersonalAccount, identity.account_id)
    if account is None:
        # Permanent deletion can commit between the two reads.
        return 0
    return math.inf if account.status == ACTIVE else account.delete_after


async def send_text(
    app, config, intent_id: str, number: str, purpose: str, signup: bool = False,
    day: int | None = None,
) -> bool:
    """Send the text and save its reference. Without a text, use up the intent.

    `signup` is true when the start counted this text as a sign-up text, on the UTC `day`.
    A sign-up text that stops before the provider call, for any reason, gives back its
    places in the sign-up cap and the app cap. After the provider call starts, a refusal or
    a timeout gives nothing back.
    """
    reference, called = None, False
    try:
        # This can run after the reply. The grace period can end before that, or the account
        # can be gone, so check again just before the provider call.
        async with customer.database(app) as db:
            deadline = await text_deadline(db, number, purpose, signup=signup)
        if deadline > config.now():
            called = True
            reference = await asyncio.wait_for(
                config.sms.verifier.start(number), timeout=PROVIDER_TIMEOUT
            )
    except Exception as error:  # noqa: BLE001 -- an error text can hold the number
        if called:
            logger.warning("SMS provider failed to send: %s", type(error).__name__)
        else:
            logger.warning("SMS check before the send failed: %s", type(error).__name__)
    async with customer.database(app) as db, db.begin():
        await db.execute(
            update(CustomerIntent)
            .where(CustomerIntent.id == intent_id)
            .values(**({"provider_ref": reference} if reference else {"consumed": True}))
        )
        if signup and not called and day is not None:
            await refund_signup(db, config, day)
    return reference is not None


@router.post("/start", status_code=202)
async def sms_start(
    data: SmsStart, request: Request, response: Response, background: BackgroundTasks,
    db: AsyncSession = Depends(get_db),
):
    started = time.monotonic()
    config = customer.runtime(request)
    binding = flow.browser_binding(request, config)
    flow.private(response)
    intent_id = str(uuid.uuid4())
    reply = {"message": flow.GENERIC_START, "intent_id": intent_id}
    if not await flow.admitted(request, config):
        if data.purpose != "signin":
            raise HTTPException(401, "verification_failed")
        return reply
    target, send, signup = None, False, False
    async with db.begin():
        if data.purpose == "link":
            # Before the account lookup: a host Google session gets the same 403 as at every
            # other link start, also when it has no customer account.
            await flow.require_owner_proof(request, db, config)
        if data.purpose != "signin":
            target = (await customer.context(request, db, config)).id
        try:
            number = config.sms.normalize(data.phone)
        except CountryNotSupported:
            raise HTTPException(422, "country_not_supported") from None
        except ValueError:
            raise HTTPException(422, "invalid_phone_number") from None
        now, ip = config.now(), client_ip(request)
        if not await allow_attempt(db, config, ip, number, now=now):
            if data.purpose != "signin":
                raise HTTPException(429, "try_later")
            return reply
        caller = caller_caps(config, ip, number, data.purpose)
        if data.purpose == "link":
            if await account_phone(db, target) is not None:
                raise HTTPException(409, "phone_already_linked")
            if not config.permits_phone(number):
                raise HTTPException(401, "verification_failed")
            # Only this customer's own links use up these caps, so a refusal shows nothing
            # about the number.
            if not await allow_text(db, config, caller, now=now):
                raise HTTPException(429, "try_later")
            # A full app cap, or a number of an account past its grace period, gets the reply
            # of a sent text and no text. Another reply would show that the number is linked.
            send = await text_deadline(db, number, "link") > config.now() and await allow_text(
                db, config, app_cap(config), now=now
            )
        else:
            # Every admitted start uses up the caller caps first: for a number with an
            # account, a new number, and a refused number alike. A full sign-up cap or app
            # cap does not give them back. So the caller's own counters show nothing about
            # the number.
            within_caller_caps = await allow_text(db, config, caller, now=now)
            # A sign-in to a number with no account is a sign-up, when the app allows it. It
            # also counts against the sign-up cap. The reply stays the same either way.
            signup = (
                data.purpose == "signin"
                and config.sms.signup
                and await phone_identity(db, number) is None
            )
            send = (
                within_caller_caps
                and config.permits_phone(number)
                and (data.purpose == "signin" or await account_phone(db, target) == number)
                and await text_deadline(db, number, data.purpose, signup=signup) > config.now()
                and await allow_text(
                    db,
                    config,
                    {**(signup_cap(config) if signup else {}), **app_cap(config)},
                    now=now,
                )
            )
        # A number that gets no text still gets an intent, so a check of it does the
        # same work and spends the same attempts.
        intent = CustomerIntent(
            id=intent_id,
            kind=KIND,
            purpose=data.purpose,
            binding=digest(binding),
            phone=number if send else None,
            account_id=target,
            expires_at=config.now() + CODE_TTL,
        )
        flow.record_owner_proof(config, intent)
        db.add(intent)
    if data.purpose == "reauth":
        # The customer's own number: the reply can show a provider failure.
        if send and not await send_text(request.app, config, intent_id, number, "reauth"):
            raise HTTPException(503, "sms_unavailable")
        return reply
    # The text goes out after the reply, so the time of the provider call does not show
    # whether there is one.
    floor = min(START_SECONDS, config.sms.failure_seconds)
    await asyncio.sleep(max(0, floor - (time.monotonic() - started)))
    if send:
        background.add_task(
            send_text, request.app, config, intent_id, number, data.purpose, signup, now // DAY
        )
    return reply


@router.post("/verify")
async def sms_verify(
    data: flow.Verify, request: Request, response: Response, db: AsyncSession = Depends(get_db)
):
    config = customer.runtime(request)
    customer.check_csrf(request, config.origin)
    started = time.monotonic()
    done = await _verify(data, request, db, config, started + config.sms.failure_seconds)
    if done is None:
        # Only a linked number makes a provider call. The call must end before this same
        # deadline, so a slow provider does not show that the number is linked.
        await asyncio.sleep(max(0, config.sms.failure_seconds - (time.monotonic() - started)))
        raise HTTPException(401, "verification_failed", headers={"Cache-Control": "no-store"})
    body = await flow.respond(request, config, done)
    flow.private(response)
    return body


async def _verify(data, request, db, config, deadline: float) -> flow.Completed | None:
    if not re.fullmatch(r"[0-9a-f-]{36}", data.intent_id) or not re.fullmatch(
        r"[0-9]{4,10}", data.code
    ):
        return None
    binding = request.session.get(customer.FLOW, "")
    async with db.begin():
        intent = await claim_intent(db, config, data.intent_id, binding, KIND)
        valid = (
            intent is not None
            and intent.phone is not None
            and intent.provider_ref is not None
            and config.permits_phone(intent.phone)
            and await flow.valid_target(request, db, config, intent)
        )
        reference = intent.provider_ref if valid else None
    if reference is None:
        return None
    try:
        # Outside a transaction: a slow provider must hold no database lock.
        correct = await asyncio.wait_for(
            config.sms.verifier.check(reference, data.code),
            timeout=max(0.05, deadline - DEADLINE_MARGIN - time.monotonic()),
        )
    except Exception as error:  # noqa: BLE001 -- an error text can hold the number
        logger.warning("SMS provider failed to check: %s", type(error).__name__)
        return None
    if correct is not True:
        return None
    try:
        async with db.begin():
            intent = await flow.consume_intent(db, config, data.intent_id, binding)
            if intent is None or not await flow.valid_target(request, db, config, intent):
                return None
            identity = await phone_identity(db, intent.phone)
            if intent.purpose == "link":
                if identity is not None and identity.account_id != intent.account_id:
                    # The customer proved the number, so this tells them nothing new.
                    raise HTTPException(409, "phone_in_use")
            elif identity is None and not (intent.purpose == "signin" and config.sms.signup):
                # Without sign-up, a text code signs in to an account. It never creates one.
                # With sign-up, `finish` creates the account, with the number as its only
                # method. The app checks the setting again here: it can change after a start.
                return None
            return await flow.finish(
                db, config, intent, PHONE_ISSUER, intent.phone, None,
                old_token=request.session.get(customer.TOKEN),
            )
    except IntegrityError:
        # Another link of this number, or of another number to this account, came first. Or
        # another sign-up of this number came first. The customer proved the number, so
        # this tells them nothing new. The transaction rolled back, so use up the intent here.
        await flow.spend_intent(db, data.intent_id)
        raise HTTPException(409, "phone_in_use") from None
    except MethodAlreadyLinked:
        # Another phone link to this account finished first. A phone keeps its own code.
        # The transaction rolled back, so use up the intent here.
        await flow.spend_intent(db, data.intent_id)
        raise HTTPException(409, "phone_already_linked") from None
    except AccountUpgradeRequired:
        customer.upgrade_required()


async def start_deletion(
    request, db, config, *, binding: str, account_id: str, number: str | None
) -> str:
    """Text a deletion code to the account's own number, for the phone app. Return the intent.

    The phone credential does not say when the person signed in, so the deletion carries its
    own proof. The text counts against the same caps as a sign-in text to this number, by the
    same rule: the caller caps first, then the app cap. The counts commit before the account
    check. A deletion request or an unlink that wins the race then costs one count of each.
    """
    if number is None:
        # A deletion or an unlink in another request removed the number after the check.
        raise HTTPException(409, "method_not_linked")
    if not config.permits_phone(number):
        raise HTTPException(503, "sms_unavailable")
    intent_id = str(uuid.uuid4())
    now, ip = config.now(), client_ip(request)
    async with db.begin():
        if not await allow_attempt(db, config, ip, number, now=now):
            raise HTTPException(429, "try_later")
        if not await allow_text(db, config, caller_caps(config, ip, number, "delete"), now=now):
            raise HTTPException(429, "try_later")
        # A full app cap keeps the caller caps used, as for a sign-in start that gets no text.
        within_app_cap = await allow_text(db, config, app_cap(config), now=now)
    if not within_app_cap:
        raise HTTPException(429, "try_later")
    # The counters commit first. The app cap row is shared by every text, so it must not wait
    # here for an account lock. A refusal below keeps the counters used, with no refund.
    async with db.begin():
        # A deletion request, a purge, or an unlink can commit after the route read the
        # number. The account lock holds them off until this transaction ends, before the
        # Twilio call.
        account = await lock_account(db, account_id)
        if account is None or account.status != ACTIVE:
            raise HTTPException(409, "deletion_already_requested")
        if await account_phone(db, account_id) != number:
            raise HTTPException(409, "method_not_linked")
        db.add(
            CustomerIntent(
                id=intent_id, kind=KIND, purpose="delete", binding=digest(binding),
                phone=number, account_id=account_id, expires_at=config.now() + CODE_TTL,
            )
        )
    # The customer's own number: the reply can show a provider failure.
    if not await send_text(request.app, config, intent_id, number, "delete"):
        raise HTTPException(503, "sms_unavailable")
    return intent_id


async def check_code(config, number: str | None, reference: str | None, code: str) -> bool:
    """Whether `code` is the code of the text `reference` to `number`. A provider error is False.

    Call it outside a transaction: a slow provider must hold no database lock.
    """
    if (
        not re.fullmatch(r"[0-9]{4,10}", code)
        or number is None
        or reference is None
        or not config.permits_phone(number)
    ):
        return False
    try:
        correct = await asyncio.wait_for(
            config.sms.verifier.check(reference, code), timeout=PROVIDER_TIMEOUT
        )
    except Exception as error:  # noqa: BLE001 -- an error text can hold the number
        logger.warning("SMS provider failed to check: %s", type(error).__name__)
        return False
    return correct is True


async def cleanup(db, config, account_id) -> None:
    """Delete sign-in attempts that hold this account's number."""
    numbers = select(CustomerIdentity.subject).where(
        CustomerIdentity.account_id == account_id, CustomerIdentity.issuer == PHONE_ISSUER
    )
    await db.execute(delete(CustomerIntent).where(CustomerIntent.phone.in_(numbers)))

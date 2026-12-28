"""Account deletion: the request, the restore, legal hold, and permanent deletion.

1. The customer confirms. The account waits for deletion, and every session ends.
2. During the grace period, a sign-in can only restore the account.
3. After it, `worker` deletes the account, unless the account is on legal hold.

One transaction deletes one account. If any step fails, the transaction rolls back
and the worker tries again an hour later, so an account is never half deleted.
"""

import asyncio
import json
import logging
from contextlib import asynccontextmanager

from sqlalchemy import delete, or_, select, update

from app.auth import customer
from app.customer_methods import load
from app.db.customer_models import (
    CustomerIdentity,
    CustomerIntent,
    CustomerRegistration,
    CustomerSession,
    PersonalAccount,
)
from app.db.models import UserProfile
from app.services.customer_identity import (
    ACTIVE,
    DAY,
    PENDING_DELETION,
    DeletedAccount,
    fill_empty_receipt,
    issue_session,
    live_session,
)

try:
    from app.auth.customer_mobile import delete_phone_rows, end_phone_sessions
except ModuleNotFoundError as missing:
    if missing.name != "app.auth.customer_mobile":
        raise
    # An app without phone customer sign-in does not have the file (RECIPE.md, step 8). It has
    # no customer phone rows either. With the file, the cleanup always runs.
    delete_phone_rows = end_phone_sessions = None

PURGE_INTERVAL = 60 * 60
logger = logging.getLogger("app.auth.middleware")


def log(event: str, account_id: str | None = None, **extra) -> None:
    """One JSON line. An account ID, never an email, a phone number, or an error text."""
    logger.info(json.dumps({"event": event, "account_id": account_id, **extra}))


async def _locked(db, account_id: str) -> PersonalAccount | None:
    return await db.scalar(
        select(PersonalAccount)
        .where(PersonalAccount.id == account_id)
        .with_for_update()
        .execution_options(populate_existing=True)
    )


async def _end_sessions(db, app, account: PersonalAccount) -> None:
    await db.execute(
        update(CustomerSession)
        .where(CustomerSession.account_id == account.id, CustomerSession.revoked.is_(False))
        .values(revoked=True)
    )
    if end_phone_sessions is not None:
        await end_phone_sessions(db, account.owner_id)


async def request_deletion(db, app, config, account_id: str) -> int | None:
    """Stop the account and end its sessions. Return the deletion time, or None.

    The caller checks the owner proof. Call it in a transaction, then call
    `delete_if_due` after the commit.
    """
    account = await _locked(db, account_id)
    if account is None or account.status != ACTIVE:
        return None
    now = config.now()
    account.status = PENDING_DELETION
    account.deletion_requested_at = now
    account.delete_after = now + config.grace_days * DAY
    await _end_sessions(db, app, account)
    # A phone deletion that waits for its code check must not finish after this request.
    # A restore makes the account active again, so only its spent intent shows the change.
    await db.execute(
        update(CustomerIntent)
        .where(
            CustomerIntent.account_id == account.id,
            CustomerIntent.purpose == "delete",
            CustomerIntent.consumed.is_(False),
        )
        .values(consumed=True)
    )
    log("customer_deletion_requested", account.id)
    return account.delete_after


async def restore(db, app, config, token: str) -> tuple[PersonalAccount, str] | None:
    """Open the account again with a restore token. Return it with a new session token."""
    session = await live_session(db, token, config.now(), purpose="restore")
    if session is None:
        return None
    account = await _locked(db, session.account_id)
    # The wait for the lock can be long. The token can expire in that time, or another restore
    # and a new deletion request can end it. So check it again.
    session = await live_session(db, token, config.now(), purpose="restore")
    if (
        session is None
        or account is None
        or account.status != PENDING_DELETION
        or account.delete_after <= config.now()
    ):
        return None
    method, signed_in_at = session.method, session.authenticated_at
    # Also ends a session that a sign-in opened while the deletion request committed.
    await _end_sessions(db, app, account)
    account.status = ACTIVE
    account.deletion_requested_at = None
    account.delete_after = None
    # Migration `recipe_customer_v4` skips an account that waits for deletion. Fill its
    # empty receipt here, under the restore's account lock, so the restore does not miss it.
    await fill_empty_receipt(db, config, account.id)
    log("customer_deletion_restored", account.id)
    return account, await issue_session(
        db, account.id, config.now(), None, method=method, authenticated_at=signed_in_at
    )


async def set_legal_hold(db, account_id: str, hold: bool) -> PersonalAccount | None:
    account = await _locked(db, account_id)
    if account is None:
        return None
    account.legal_hold = hold
    log("customer_legal_hold_set" if hold else "customer_legal_hold_removed", account.id)
    return account


def _due(now: int):
    return (
        PersonalAccount.status == PENDING_DELETION,
        PersonalAccount.legal_hold.is_(False),
        PersonalAccount.delete_after <= now,
    )


def _blank_profile() -> dict:
    """A new profile's value for every column except the ID, also for columns the app added."""
    values = {}
    for column in UserProfile.__table__.columns:
        if column.primary_key:
            continue
        if column.default is not None and column.default.is_scalar:
            values[column.name] = column.default.arg
        elif column.default is not None and column.default.is_callable:
            values[column.name] = column.default.arg(None)
        elif column.server_default is not None:
            values[column.name] = column.server_default.arg
        elif column.nullable:
            values[column.name] = None
        else:
            raise RuntimeError(f"user_profiles.{column.name} has no blank value")
    return values


async def _delete_account(db, app, config, account_id: str) -> bool:
    """Delete one due account in the caller's transaction. False if it is not due now."""
    account = await db.scalar(
        select(PersonalAccount)
        .where(PersonalAccount.id == account_id, *_due(config.now()))
        # Another instance that holds the row is already deleting or restoring it.
        .with_for_update(skip_locked=True)
        .execution_options(populate_existing=True)
    )
    if account is None:
        return False
    deleted = DeletedAccount(account_id=account.id, owner_id=account.owner_id)
    for callback in config.on_delete:
        await callback(db, deleted)
    if delete_phone_rows is not None:
        await delete_phone_rows(db, deleted.owner_id)
    # Every method, also one that the config turned off since: its rows remain.
    # A method can return a last step for its provider, which no rollback can undo.
    last_steps = [await method.cleanup(db, config, deleted.account_id) for method in load()]
    for table in (CustomerSession, CustomerIntent, CustomerRegistration, CustomerIdentity):
        await db.execute(delete(table).where(table.account_id == deleted.account_id))
    await db.execute(delete(PersonalAccount).where(PersonalAccount.id == deleted.account_id))
    profile = UserProfile.user_id == deleted.owner_id
    if config.keep_profile:
        # It keeps its owner ID, a random UUID. No other recipe row now says whose it was.
        await db.execute(update(UserProfile).where(profile).values(_blank_profile()))
    else:
        # An app table that still points at this profile stops the deletion here, so an
        # app cannot keep a person's data by accident.
        await db.execute(delete(UserProfile).where(profile))
    for last_step in filter(None, last_steps):
        await last_step()
    return True


async def delete_if_due(app, config, account_id: str) -> bool:
    """Delete one account if it is due. Log a failure and leave the account for later."""
    try:
        # A link holds its intent row and then locks the account. The deletion locks the
        # account and then deletes the intents. So delete the intents first, in a short
        # transaction without the account lock: it waits for such a link to end. The link
        # then sees an account that waits for deletion and stops.
        async with customer.database(app) as db, db.begin():
            due = select(PersonalAccount.id).where(
                PersonalAccount.id == account_id, *_due(config.now())
            )
            await db.execute(
                delete(CustomerIntent).where(CustomerIntent.account_id.in_(due))
            )
        async with customer.database(app) as db, db.begin():
            done = await _delete_account(db, app, config, account_id)
    except Exception as error:  # noqa: BLE001 -- one account must not stop the others
        log("customer_deletion_failed", account_id, error_type=type(error).__name__)
        return False
    if done:
        log("customer_deleted", account_id)
    return done


async def delete_due_accounts(app, config) -> int:
    """Delete every account that is due, and old sign-in rows. Return the account count."""
    now = config.now()
    async with customer.database(app) as db, db.begin():
        due = list(
            await db.scalars(
                select(PersonalAccount.id).where(*_due(now)).order_by(PersonalAccount.delete_after)
            )
        )
        # Expired sign-in attempts hold an email address or a phone number.
        await db.execute(delete(CustomerIntent).where(CustomerIntent.expires_at <= now - DAY))
        await db.execute(
            delete(CustomerSession).where(
                or_(CustomerSession.expires_at <= now - DAY, CustomerSession.revoked)
            )
        )
    return sum([await delete_if_due(app, config, account_id) for account_id in due])


async def _run(app) -> None:
    while True:
        config = getattr(app.state, "customer_runtime", None)
        if config is not None:
            try:
                await delete_due_accounts(app, config)
            except Exception as error:  # noqa: BLE001 -- a database outage must not end the task
                log("customer_deletion_run_failed", error_type=type(error).__name__)
        await asyncio.sleep(PURGE_INTERVAL)


@asynccontextmanager
async def worker(app):
    """Run permanent deletion at startup and each hour while the app serves requests."""
    task = asyncio.create_task(_run(app))
    try:
        yield
    finally:
        task.cancel()
        await asyncio.gather(task, return_exceptions=True)

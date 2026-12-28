"""Run-owned Postgres 16 rehearsal. Run with the installed fixture's Python.

No image pulls, existing databases, provider calls, or persistent Docker volumes.
The temporary DB password stays in a private env file/process environment.
"""

import argparse
import asyncio
import json
import os
from pathlib import Path
import re
import secrets
import shutil
import subprocess
import sys
import tempfile
import time
import uuid

from sqlalchemy import func, select, text, update
from sqlalchemy.engine import URL
from sqlalchemy.ext.asyncio import async_sessionmaker, create_async_engine

ROOT = Path(__file__).resolve().parents[1]
IMAGE = "postgres:16-alpine"
NOW = 1800000000
# A migration's parent line, with or without a type annotation (the install runner's rule).
# Group 1 is everything before the quoted value. Group 2 is the value.
DOWN_REVISION = r"""^(down_revision(?:\s*:[^=\n]+)?\s*=\s*)["']([^"']+)["']"""


def host_head(app: Path) -> str:
    """Return the parent of the recipe's first revision: the host head before the install.

    The installer chains the recipe to the host's current head.
    """
    first = app / "db" / "migrations" / "versions" / "recipe_customer_auth.py"
    match = re.search(DOWN_REVISION, first.read_text(), re.MULTILINE)
    if match is None:
        raise RuntimeError(f"{first} has no down_revision")
    return match.group(2)


def receipts_migration():
    """The data-only revision `recipe_customer_v4`, loaded from the overlay file."""
    import importlib.util

    path = ROOT / "overlay/app/db/migrations/versions/recipe_customer_receipts.py"
    spec = importlib.util.spec_from_file_location("recipe_customer_receipts", path)
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    return module


def command(args, *, env=None, cwd=None):
    result = subprocess.run(args, env=env, cwd=cwd, capture_output=True, text=True, timeout=60)
    if result.returncode:
        # Never emit subprocess environment, Docker config, or a database URL.
        raise RuntimeError(f"Command failed: {args[0:3]} (exit {result.returncode})")
    return result.stdout.strip()


async def exercise(url):
    from types import SimpleNamespace
    import httpx2
    from fastapi import HTTPException, Request, Response
    from app.db.customer_models import (
        CustomerIdentity,
        CustomerIntent,
        CustomerRate,
        CustomerSession,
        CustomerRegistration,
        PersonalAccount,
    )
    from app.db.models import UserProfile
    from app.customer_methods.email_code import EmailStart, email_start, email_verify
    from app.customer_methods.flow import Verify
    from app.customer_methods.google import GoogleExternal
    from app.services.customer_identity import (
        CODE_TTL,
        CustomerRuntime,
        RecordingEmailSender,
        account_for_owner,
        allow_attempt,
        issue_session,
        resolve_identity,
        EMAIL_ISSUER,
        GOOGLE_ISSUER,
        MethodAlreadyLinked,
    )

    workers = create_async_engine(
        url,
        connect_args={
            "server_settings": {
                "application_name": "recipe_identity_workers",
                "lock_timeout": "10s",
            }
        },
    )
    observers = create_async_engine(url)
    sessions = async_sessionmaker(workers, expire_on_commit=False)
    checks = async_sessionmaker(observers, expire_on_commit=False)

    def no_network(request):
        raise AssertionError("No provider request allowed")

    runtime = CustomerRuntime(
        origin="http://localhost:8000",
        pepper=b"synthetic-pepper-for-pg-check-only",
        sender=RecordingEmailSender(),
        google=GoogleExternal(
            "synthetic-client", "synthetic-secret", httpx2.MockTransport(no_network)
        ),
        clock=lambda: NOW,
    )

    notifications = []

    async def registered(event):
        async with checks() as db:
            assert await db.get(CustomerRegistration, event.event_id) is not None
        notifications.append(event)

    runtime.on_registered = registered

    def request(cookie=None):
        cookie = dict(
            cookie or {"csrf": "synthetic-csrf", "customer_flow": "synthetic-browser-binding"}
        )
        return Request(
            {
                "type": "http",
                "method": "POST",
                "path": "/auth/customer/email/verify",
                "headers": [
                    (b"origin", b"http://localhost:8000"),
                    (b"x-csrf-token", cookie["csrf"].encode()),
                ],
                "client": ("127.0.0.1", 10000),
                "app": SimpleNamespace(state=SimpleNamespace(customer_runtime=runtime)),
                "session": cookie,
            }
        )

    async def blocked(count):
        deadline = asyncio.get_running_loop().time() + 5
        while asyncio.get_running_loop().time() < deadline:
            async with checks() as db:
                n = await db.scalar(
                    text("""SELECT count(*) FROM pg_stat_activity
                    WHERE application_name = 'recipe_identity_workers' AND wait_event_type = 'Lock'
                    AND cardinality(pg_blocking_pids(pid)) > 0""")
                )
            if n >= count:
                return n
            await asyncio.sleep(0.02)
        raise AssertionError("Expected blocked identity workers")

    try:
        async with sessions() as db:
            async with db.begin():
                legacy = await resolve_identity(
                    db, GOOGLE_ISSUER, "legacy", "same@example.com", purpose="signin", target=None
                )
                old_id = legacy.id
                assert legacy.owner_id == "customer:" + legacy.id
                # Host data of the same Google user stays under the host owner ID.
                db.add(UserProfile(user_id="google:legacy", timezone="America/Los_Angeles"))
        async with sessions() as db:
            started = await email_start(
                EmailStart(email="same@example.com"), request(), Response(), db
            )
        proof = Verify(intent_id=started["intent_id"], code=runtime.sender.messages[-1]["code"])

        async def verify():
            async with sessions() as db:
                try:
                    result = await email_verify(proof, request(), Response(), db)
                    return 200, result["account_id"]
                except HTTPException as exc:
                    return exc.status_code, None

        tasks = []
        observed = []
        try:
            async with checks() as guard:
                async with guard.begin():
                    await guard.scalar(
                        select(CustomerIntent)
                        .where(CustomerIntent.id == proof.intent_id)
                        .with_for_update()
                    )
                    for n in (1, 2):
                        tasks.append(asyncio.create_task(verify()))
                        observed.append(await blocked(n))
            results = await asyncio.wait_for(asyncio.gather(*tasks), 10)
        finally:
            for task in tasks:
                if not task.done():
                    task.cancel()
            await asyncio.gather(*tasks, return_exceptions=True)
        assert sorted(status for status, _ in results) == [200, 401], results
        new_id = next(account_id for status, account_id in results if status == 200)
        assert new_id != old_id
        async with checks() as db:
            intent = await db.get(CustomerIntent, proof.intent_id)
            assert intent.consumed and intent.attempts == 1
            assert await db.scalar(select(func.count()).select_from(PersonalAccount)) == 2
            assert await db.scalar(select(func.count()).select_from(CustomerIdentity)) == 2
            assert await db.scalar(select(func.count()).select_from(CustomerSession)) == 1
            profile = await db.get(UserProfile, "google:legacy")
            assert profile.timezone == "America/Los_Angeles"
            assert await db.scalar(select(func.count()).select_from(CustomerRegistration)) == 1
        assert len(notifications) == 1 and notifications[0].account_id == new_id
        print(
            json.dumps(
                {
                    "case": "email_atomic_consume",
                    "statuses": sorted(r[0] for r in results),
                    "blocked_workers": observed,
                    "customer_sessions": 1,
                    "separate_accounts": True,
                    "existing_profile_owner": profile.user_id,
                }
            ),
            flush=True,
        )

        # The new account already has an email, and an account has one method of each kind.
        # So the link goes to the Google-only account. A fresh Google sign-in in this browser
        # is its owner proof. Two verifications of the new address's code must observe the
        # row after the first one commits.
        async with sessions() as db:
            async with db.begin():
                token = await issue_session(db, old_id, NOW, None, method="google")
        link_browser = {
            "csrf": "synthetic-csrf",
            "customer_flow": "synthetic-link-binding",
            "customer_session": token,
        }
        async with sessions() as db:
            linked = await email_start(
                EmailStart(email="second@example.com", purpose="link"),
                request(link_browser),
                Response(),
                db,
            )
        (link_message,) = [
            m for m in runtime.sender.messages if m["intent_id"] == linked["intent_id"]
        ]
        assert link_message["recipient"] == "second@example.com"
        link_proof = Verify(intent_id=linked["intent_id"], code=link_message["code"])

        async def verify_link():
            async with sessions() as db:
                try:
                    result = await email_verify(link_proof, request(link_browser), Response(), db)
                    return 200, result["account_id"]
                except HTTPException as exc:
                    return exc.status_code, None

        tasks, observed = [], []
        try:
            async with checks() as guard:
                async with guard.begin():
                    await guard.scalar(
                        select(CustomerIntent)
                        .where(CustomerIntent.id == link_proof.intent_id)
                        .with_for_update()
                    )
                    for n in (1, 2):
                        tasks.append(asyncio.create_task(verify_link()))
                        observed.append(await blocked(n))
            linked_results = await asyncio.wait_for(asyncio.gather(*tasks), 10)
        finally:
            for task in tasks:
                if not task.done():
                    task.cancel()
            await asyncio.gather(*tasks, return_exceptions=True)
        assert sorted(s for s, _ in linked_results) == [200, 401], linked_results
        assert [a for s, a in linked_results if s == 200] == [old_id], linked_results
        print(
            json.dumps(
                {
                    "case": "link_proof_once",
                    "statuses": sorted(s for s, _ in linked_results),
                    "blocked_workers": observed,
                    "registration_callbacks": len(notifications),
                }
            ),
            flush=True,
        )

        # One method of each kind. Two email links on two intents, from two browsers of one
        # Google-only account, finish at the same time. The second must see the first one's
        # email under the account lock and get 409.
        async with sessions() as db:
            async with db.begin():
                kind_account = (
                    await resolve_identity(
                        db, GOOGLE_ISSUER, "kind-race", "kind-race@example.com",
                        purpose="signin", target=None,
                    )
                ).id
                tokens = [
                    await issue_session(db, kind_account, NOW, None, method="google")
                    for _ in (1, 2)
                ]
        kind_browsers = [
            {
                "csrf": "synthetic-csrf",
                "customer_flow": f"synthetic-kind-binding-{n}",
                "customer_session": token,
            }
            for n, token in enumerate(tokens)
        ]
        kind_proofs = []
        for n, browser in enumerate(kind_browsers):
            address = f"kind-{n}@example.com"
            async with sessions() as db:
                started = await email_start(
                    EmailStart(email=address, purpose="link"), request(browser), Response(), db
                )
            (message,) = [
                m for m in runtime.sender.messages if m["intent_id"] == started["intent_id"]
            ]
            kind_proofs.append(Verify(intent_id=started["intent_id"], code=message["code"]))

        async def verify_kind(proof, browser):
            async with sessions() as db:
                try:
                    await email_verify(proof, request(browser), Response(), db)
                    return 200
                except HTTPException as exc:
                    return (exc.status_code, exc.detail)

        async def lock_account(account_id):
            return await guard.scalar(
                select(PersonalAccount).where(PersonalAccount.id == account_id).with_for_update()
            )

        tasks, observed = [], []
        try:
            async with checks() as guard:
                async with guard.begin():
                    await lock_account(kind_account)
                    pairs = zip(kind_proofs, kind_browsers, strict=True)
                    for n, (proof, browser) in enumerate(pairs):
                        tasks.append(asyncio.create_task(verify_kind(proof, browser)))
                        observed.append(await blocked(n + 1))
            kind_results = await asyncio.wait_for(asyncio.gather(*tasks), 10)
        finally:
            for task in tasks:
                if not task.done():
                    task.cancel()
            await asyncio.gather(*tasks, return_exceptions=True)
        assert sorted(kind_results, key=str) == [(409, "method_already_linked"), 200], kind_results
        async with checks() as db:
            emails = await db.scalar(
                select(func.count())
                .select_from(CustomerIdentity)
                .where(
                    CustomerIdentity.account_id == kind_account,
                    CustomerIdentity.issuer == EMAIL_ISSUER,
                )
            )
        assert emails == 1, emails

        # The same for two Google identities that link to one email-only account at once.
        async with sessions() as db:
            async with db.begin():
                google_target = (
                    await resolve_identity(
                        db, EMAIL_ISSUER, "kind-g@example.com", "kind-g@example.com",
                        purpose="signin", target=None,
                    )
                ).id

        async def link_google(subject):
            async with sessions() as db:
                try:
                    async with db.begin():
                        await resolve_identity(
                            db, GOOGLE_ISSUER, subject, f"{subject}@example.com",
                            purpose="link", target=google_target,
                        )
                    return 200
                except MethodAlreadyLinked:
                    return 409

        tasks, google_observed = [], []
        try:
            async with checks() as guard:
                async with guard.begin():
                    await lock_account(google_target)
                    for n, subject in enumerate(("kind-g-1", "kind-g-2")):
                        tasks.append(asyncio.create_task(link_google(subject)))
                        google_observed.append(await blocked(n + 1))
            google_results = await asyncio.wait_for(asyncio.gather(*tasks), 10)
        finally:
            for task in tasks:
                if not task.done():
                    task.cancel()
            await asyncio.gather(*tasks, return_exceptions=True)
        assert sorted(google_results) == [200, 409], google_results
        async with checks() as db:
            googles = await db.scalar(
                select(func.count())
                .select_from(CustomerIdentity)
                .where(
                    CustomerIdentity.account_id == google_target,
                    CustomerIdentity.issuer == GOOGLE_ISSUER,
                )
            )
        assert googles == 1, googles
        print(
            json.dumps(
                {
                    "case": "one_method_of_each_kind_race",
                    "email_statuses": sorted(kind_results, key=str),
                    "google_statuses": sorted(google_results),
                    "blocked_workers": observed + google_observed,
                }
            ),
            flush=True,
        )

        # Two first requests from one host Google user race to bind its identity.
        # Both must end with the one bound account and leave no extra rows.
        async def host_account():
            async with sessions() as db:
                async with db.begin():
                    account = await account_for_owner(
                        db, "google:race-sub", email="race@example.com"
                    )
                    return account.id

        async def account_rows():
            async with checks() as db:
                return [
                    await db.scalar(select(func.count()).select_from(model))
                    for model in (PersonalAccount, UserProfile, CustomerIdentity)
                ]

        before = await account_rows()
        tasks, observed = [], []
        try:
            async with checks() as guard:
                async with guard.begin():
                    winner = await resolve_identity(
                        guard, GOOGLE_ISSUER, "race-sub", "race@example.com",
                        purpose="signin", target=None,
                    )
                    for n in (1, 2):
                        tasks.append(asyncio.create_task(host_account()))
                        observed.append(await blocked(n))
            raced = await asyncio.wait_for(asyncio.gather(*tasks), 10)
        finally:
            for task in tasks:
                if not task.done():
                    task.cancel()
            await asyncio.gather(*tasks, return_exceptions=True)
        assert raced == [winner.id, winner.id], raced
        assert await account_rows() == [count + 1 for count in before]
        print(
            json.dumps(
                {
                    "case": "host_first_request_race",
                    "blocked_workers": observed,
                    "same_account": True,
                    "extra_rows": 0,
                }
            ),
            flush=True,
        )

        async def limited():
            async with sessions() as db:
                async with db.begin():
                    return await allow_attempt(db, runtime, "rate-ip", "limited@example.com")

        limits = await asyncio.gather(*(limited() for _ in range(7)))
        assert sum(limits) == 5
        print(
            json.dumps(
                {
                    "case": "concurrent_email_rate",
                    "requests": 7,
                    "allowed": sum(limits),
                    "denied": len(limits) - sum(limits),
                }
            ),
            flush=True,
        )

        global_key = runtime.mac(f"{NOW // CODE_TTL}:global")

        async def global_count():
            async with checks() as db:
                return await db.scalar(
                    select(CustomerRate.count).where(CustomerRate.key == global_key)
                ) or 0

        async def attempt(ip, number):
            async with sessions() as db:
                async with db.begin():
                    allowed = await allow_attempt(db, runtime, ip, f"burst{number}@example.com")
            return ip, allowed

        async def burst(attempts):
            outcomes = await asyncio.wait_for(
                asyncio.gather(*(attempt(*a) for a in attempts)), 60
            )
            return sum(ok for _, ok in outcomes)

        # The earlier cases made 9 allowed attempts in this window. The 2 that
        # concurrent_email_rate refused must not count. A link sends no owner code
        # since 0.9.0-pilot, so the link case takes one attempt, not two. The kind race
        # takes two.
        before = await global_count()
        assert before == 9, before
        # One IP sends 40 concurrent attempts. The per-IP limit allows 20, and the 20
        # refused attempts give their global count back.
        flood = await burst([("flood-ip", n) for n in range(40)])
        after_flood = await global_count()
        assert (flood, after_flood) == (20, 29), (flood, after_flood)
        # 60 other IPs then ask twice each. Demand is over the budget, so the count must
        # end at exactly 100. A lost refund leaves it above 100; a double refund lets more in.
        others = await burst([(f"burst-ip-{n % 60}", 100 + n) for n in range(120)])
        after = await global_count()
        assert (others, after) == (71, 100), (others, after)
        print(
            json.dumps(
                {
                    "case": "concurrent_global_refund",
                    "requests": 160,
                    "global_before": before,
                    "flood_ip_allowed": flood,
                    "global_after_flood": after_flood,
                    "others_allowed": others,
                    "global_after": after,
                }
            ),
            flush=True,
        )

        # A new window starts with no counter rows, so every first call takes the
        # insert-on-conflict path. This case runs last, because it moves the clock.
        runtime.clock = lambda: NOW + CODE_TTL
        global_key = runtime.mac(f"{NOW // CODE_TTL + 1}:global")

        class Refused(Exception):
            pass

        async def google_start_attempt():
            # A Google start has no address, so only the global and per-IP limits apply.
            async with sessions() as db:
                async with db.begin():
                    return await allow_attempt(db, runtime, "google-ip", None)

        async def step_up(number):
            # Two rate checks in one transaction: a new address, then one shared address.
            # A refused second call raises, so the whole attempt rolls back.
            try:
                async with sessions() as db:
                    async with db.begin():
                        ip = "link-ip"
                        if not await allow_attempt(db, runtime, ip, f"link{number}@example.com"):
                            return False
                        if not await allow_attempt(db, runtime, ip, "owner@example.com"):
                            raise Refused
                return True
            except Refused:
                return False

        address = await burst([(f"cold-ip-{n}", "cold") for n in range(10)])
        cold = await global_count()
        google = sum(
            await asyncio.wait_for(
                asyncio.gather(*(google_start_attempt() for _ in range(25))), 60
            )
        )
        after_google = await global_count()
        linked = sum(await asyncio.wait_for(asyncio.gather(*(step_up(n) for n in range(10))), 60))
        after_link = await global_count()
        # 5 sends to one address from 10 new IPs, 20 Google starts from one IP, and
        # 5 double checks before the shared address's limit. Each allowed call counts once,
        # so an allowed double check counts twice. A refused one leaves no count.
        assert (address, cold) == (5, 5), (address, cold)
        assert (google, after_google) == (20, 25), (google, after_google)
        assert (linked, after_link) == (5, 35), (linked, after_link)

        async def rate_rows():
            async with checks() as db:
                return await db.scalar(select(func.count()).select_from(CustomerRate))

        # The address is at its limit. 500 new IPs ask for it at once: each refused call
        # must delete the per-IP row it created and give back its global count.
        rows = await rate_rows()
        sprayed = await burst([(f"spray-ip-{n}", "cold") for n in range(500)])
        assert (sprayed, await rate_rows(), await global_count()) == (0, rows, 35), (
            sprayed,
            rows,
        )
        # Two windows later, the first window's rows are past their grace period. One
        # session holds a lock on one of them. Cleanup must skip that row and not wait.
        first_global = runtime.mac(f"{NOW // CODE_TTL}:global")
        runtime.clock = lambda: NOW + 3 * CODE_TTL
        async with sessions() as holder:
            async with holder.begin():
                await holder.execute(
                    select(CustomerRate.key)
                    .where(CustomerRate.key == first_global)
                    .with_for_update()
                )
                async with sessions() as db:
                    async with db.begin():
                        cleaned = await asyncio.wait_for(
                            allow_attempt(db, runtime, "late-ip", "late@example.com"), 5
                        )
                async with checks() as db:
                    held = await db.scalar(
                        select(func.count())
                        .select_from(CustomerRate)
                        .where(CustomerRate.key == first_global)
                    )
                    stale = await db.scalar(
                        select(func.count())
                        .select_from(CustomerRate)
                        .where(CustomerRate.expires_at <= NOW + 2 * CODE_TTL)
                    )
        # Every other row from the first two windows is gone; the held row stays.
        assert (cleaned, held, stale) == (True, 1, 1), (cleaned, held, stale)
        # After the holder ends, the next attempt deletes the skipped row.
        async with sessions() as db:
            async with db.begin():
                await allow_attempt(db, runtime, "late-ip", "late2@example.com")
        async with checks() as db:
            left = await db.scalar(
                select(func.count())
                .select_from(CustomerRate)
                .where(CustomerRate.expires_at <= NOW + 2 * CODE_TTL)
            )
        assert left == 0, left
        print(
            json.dumps(
                {
                    "case": "cleanup_skips_locked_rows",
                    "allowed": cleaned,
                    "held_row_kept": held,
                    "stale_rows_left": stale,
                }
            ),
            flush=True,
        )
        print(
            json.dumps(
                {
                    "case": "concurrent_cold_window_refund",
                    "address_allowed": address,
                    "google_allowed": google,
                    "link_allowed": linked,
                    "global_after": after_link,
                    "refused_new_ips": 500,
                    "rate_rows": rows,
                }
            ),
            flush=True,
        )
    finally:
        await workers.dispose()
        await observers.dispose()


OLD_ACCOUNT = "00000000-0000-4000-8000-000000000071"
OLD_EMAIL = "from-0.7@example.com"
# Rows as version 0.7.1 writes them: an account, its email, a session, and a profile.
OLD_ROWS = f"""
INSERT INTO user_profiles (user_id, timezone) VALUES ('customer:{OLD_ACCOUNT}', 'Asia/Tokyo');
INSERT INTO recipe_customer_accounts (id, owner_id)
  VALUES ('{OLD_ACCOUNT}', 'customer:{OLD_ACCOUNT}');
INSERT INTO recipe_customer_identities (issuer, subject, account_id, contact_email)
  VALUES ('email-code', '{OLD_EMAIL}', '{OLD_ACCOUNT}', '{OLD_EMAIL}');
INSERT INTO recipe_customer_sessions (token_hash, account_id, authenticated_at, expires_at, revoked)
  VALUES (encode(sha256('old-token'), 'hex'), '{OLD_ACCOUNT}', {NOW}, {NOW + 3600}, false);
"""

# Two phone-only accounts that linked an email code under 0.10, so their receipts are
# empty. One waits for deletion. Revision recipe_customer_v4 fills only the active one.
V3_LINKED = "00000000-0000-4000-8000-000000000101"
V3_WAITING = "00000000-0000-4000-8000-000000000102"
V3_ROWS = "".join(
    f"""
INSERT INTO user_profiles (user_id, timezone) VALUES ('customer:{account}', 'UTC');
INSERT INTO recipe_customer_accounts (id, owner_id, status, deletion_requested_at, delete_after)
  VALUES ('{account}', 'customer:{account}', '{status}', {requested}, {after});
INSERT INTO recipe_customer_identities (issuer, subject, account_id, contact_email)
  VALUES ('phone', '+1415555260{n}', '{account}', NULL),
         ('email-code', 'v3-{n}@example.com', '{account}', 'v3-{n}@example.com');
INSERT INTO recipe_customer_registrations
  (event_id, account_id, verified_at, recipient_ref, recipient_email)
  VALUES ('{account}', '{account}', {NOW}, '{account[:-3]}20{n}', '');
"""
    for n, account, status, requested, after in (
        (1, V3_LINKED, "active", "NULL", "NULL"),
        (2, V3_WAITING, "pending_deletion", NOW, NOW + 30 * 86400),
    )
)
V3_RECEIPTS = (
    "SELECT account_id || '=' || recipient_email FROM recipe_customer_registrations"
    f" WHERE account_id IN ('{V3_LINKED}', '{V3_WAITING}') ORDER BY account_id;"
)
V3_CLEANUP = "".join(
    f"""
DELETE FROM recipe_customer_registrations WHERE account_id = '{account}';
DELETE FROM recipe_customer_identities WHERE account_id = '{account}';
DELETE FROM recipe_customer_accounts WHERE id = '{account}';
DELETE FROM user_profiles WHERE user_id = 'customer:{account}';
"""
    for account in (V3_LINKED, V3_WAITING)
)


async def exercise_deletion(url):
    """The 0.7.1 account after the upgrade, then races of phone links, restore, deletion, and
    phone sign-ups."""
    from types import SimpleNamespace

    import httpx2
    from fastapi import HTTPException
    from sqlalchemy.exc import IntegrityError

    from app.customer_methods import flow
    from app.customer_methods.google import GoogleExternal
    from app.db.customer_models import (
        CustomerIdentity,
        CustomerIntent,
        CustomerRegistration,
        CustomerSession,
        PersonalAccount,
    )
    from app.db.engine import get_db
    from app.db.models import UserProfile
    from app.routes import customer_account
    from app.services import customer_deletion
    from app.services.customer_identity import (
        DAY,
        EMAIL_ISSUER,
        GOOGLE_ISSUER,
        PHONE_ISSUER,
        CustomerRuntime,
        RecordingEmailSender,
        complete_identity,
        digest,
        issue_session,
        proof_methods,
        resolve_identity,
        session_account,
    )

    def named(name):
        settings = {"application_name": name, "lock_timeout": "10s"}
        return create_async_engine(url, connect_args={"server_settings": settings})

    # The deletion code opens its own sessions from `sessions`.
    engine = named("recipe_deletion_workers")
    sessions = async_sessionmaker(engine, expire_on_commit=False)
    lockers = named("recipe_lock_workers")
    racing = async_sessionmaker(lockers, expire_on_commit=False)

    async def database():
        async with sessions() as db:
            yield db

    app = SimpleNamespace(state=SimpleNamespace(), dependency_overrides={get_db: database})
    clock = {"now": NOW}

    def no_network(request):
        raise AssertionError("No provider request allowed")

    runtime = CustomerRuntime(
        origin="http://localhost:8000",
        pepper=b"synthetic-pepper-for-pg-check-only",
        sender=RecordingEmailSender(),
        google=GoogleExternal(
            "synthetic-client", "synthetic-secret", httpx2.MockTransport(no_network)
        ),
        clock=lambda: clock["now"],
    )

    async def sign_in(email):
        async with sessions() as db, db.begin():
            account = await resolve_identity(
                db, EMAIL_ISSUER, email, email, purpose="signin", target=None
            )
            return account.id

    async def link_phone(account_id, number):
        async with sessions() as db, db.begin():
            db.add(CustomerIdentity(issuer=PHONE_ISSUER, subject=number, account_id=account_id))

    try:
        # A 0.7.1 account keeps its ID, its profile, and its session.
        assert await sign_in(OLD_EMAIL) == OLD_ACCOUNT
        async with sessions() as db:
            account, session = await session_account(db, "old-token", NOW + 1)
            profile = await db.get(UserProfile, account.owner_id)
            assert (account.id, account.status, account.legal_hold) == (
                OLD_ACCOUNT, "active", False,
            )
            assert profile.timezone == "Asia/Tokyo"
            # The old session names no method, so it proves nothing until a new sign-in.
            assert session.method is None
            assert await proof_methods(db, OLD_ACCOUNT) == {"email"}
        print(json.dumps({"case": "upgrade_from_0.7.1", "account_kept": True}), flush=True)

        # Two accounts race for one number, and one account races for two numbers.
        first, second = await sign_in("race1@example.com"), await sign_in("race2@example.com")
        for name, links in {
            "one_number_two_accounts": [(first, "+14155552671"), (second, "+14155552671")],
            "one_account_two_numbers": [(second, "+14155552672"), (second, "+14155552673")],
        }.items():
            async with sessions() as db, db.begin():
                await db.execute(
                    text("DELETE FROM recipe_customer_identities WHERE issuer = 'phone'")
                )
            results = await asyncio.gather(
                *(link_phone(*link) for link in links), return_exceptions=True
            )
            refused = [result for result in results if isinstance(result, IntegrityError)]
            assert len(refused) == 1 and results.count(None) == 1, results
            print(json.dumps({"case": name, "linked": 1, "refused": 1}), flush=True)

        # Deletion waits, and then two workers delete each due account once.
        due = [await sign_in(f"due{number}@example.com") for number in range(5)]
        for account_id in due:
            async with sessions() as db, db.begin():
                assert await customer_deletion.request_deletion(db, app, runtime, account_id)
        assert await customer_deletion.delete_due_accounts(app, runtime) == 0
        async with sessions() as db, db.begin():
            await customer_deletion.set_legal_hold(db, due[0], True)
        clock["now"] = NOW + 30 * DAY
        counts = await asyncio.gather(
            *(customer_deletion.delete_due_accounts(app, runtime) for _ in range(3))
        )
        assert sum(counts) == 4, counts
        async with sessions() as db:
            left = set(await db.scalars(select(PersonalAccount.id)))
        assert left == {OLD_ACCOUNT, first, second, due[0]}, left
        print(
            json.dumps({"case": "concurrent_workers", "deleted": sum(counts), "held": 1}),
            flush=True,
        )

        # An app record with a foreign key stops the deletion, unless the app keeps the profile.
        clock["now"] = NOW
        async with sessions() as db, db.begin():
            await db.execute(
                text(
                    "CREATE TABLE check_orders"
                    " (owner_id varchar NOT NULL REFERENCES user_profiles(user_id))"
                )
            )
            await db.execute(
                text("INSERT INTO check_orders VALUES (:owner)"), {"owner": f"customer:{second}"}
            )
            await customer_deletion.request_deletion(db, app, runtime, second)
        clock["now"] = NOW + 30 * DAY
        assert await customer_deletion.delete_due_accounts(app, runtime) == 0
        runtime.keep_profile = True
        assert await customer_deletion.delete_due_accounts(app, runtime) == 1
        async with sessions() as db, db.begin():
            assert await db.scalar(text("SELECT count(*) FROM check_orders")) == 1
            assert await db.get(PersonalAccount, second) is None
            await db.execute(text("DROP TABLE check_orders"))
        print(json.dumps({"case": "kept_order", "account_deleted": True}), flush=True)

        # Two restores of one token: one works. A restored account is not deleted.
        clock["now"] = NOW
        async with sessions() as db, db.begin():
            await customer_deletion.request_deletion(db, app, runtime, first)
            token = await issue_session(
                db, first, NOW, None, method="email", purpose="restore", ttl=600
            )

        async def restore():
            async with sessions() as db, db.begin():
                return await customer_deletion.restore(db, app, runtime, token)

        restored = await asyncio.gather(restore(), restore())
        assert sum(result is not None for result in restored) == 1, restored
        async with sessions() as db:
            live = await db.scalar(
                select(func.count())
                .select_from(CustomerSession)
                .where(CustomerSession.account_id == first, CustomerSession.revoked.is_(False))
            )
        assert live == 1, live
        print(json.dumps({"case": "concurrent_restore", "restored": 1}), flush=True)

        # A link finishes at the same time as other work on its account. Each worker below
        # runs the shipped `finish` or deletion code in its own transaction.
        clock["now"] = NOW

        async def link_intent(account_id):
            intent_id = str(uuid.uuid4())
            async with sessions() as db, db.begin():
                db.add(
                    CustomerIntent(
                        id=intent_id, kind="google", purpose="link",
                        binding=digest("synthetic-race-binding"), account_id=account_id,
                        expires_at=clock["now"] + 600, step_up_verified_at=clock["now"],
                    )
                )
            return intent_id

        async def claim(db, intent_id):
            # The route's claim: an UPDATE that locks the intent row until the commit.
            return await db.scalar(
                update(CustomerIntent)
                .where(CustomerIntent.id == intent_id, CustomerIntent.consumed.is_(False))
                .values(consumed=True)
                .returning(CustomerIntent)
            )

        async def finish_link(intent_id, token, subject):
            try:
                async with racing() as db, db.begin():
                    intent = await claim(db, intent_id)
                    done = await flow.finish(
                        db, runtime, intent, GOOGLE_ISSUER, subject, f"{subject}@example.com",
                        old_token=token,
                    )
                    # A refused proof commits, as in the routes: the intent stays spent.
                    return "refused" if done is None else "linked"
            except IntegrityError:
                # The routes answer 401. The transaction rolled back.
                return "conflict"

        async def waiting(count, name="recipe_lock_workers"):
            deadline = asyncio.get_running_loop().time() + 5
            while asyncio.get_running_loop().time() < deadline:
                async with sessions() as db:
                    n = await db.scalar(
                        text("""SELECT count(*) FROM pg_stat_activity
                        WHERE application_name = :name AND wait_event_type = 'Lock'
                        AND cardinality(pg_blocking_pids(pid)) > 0"""),
                        {"name": name},
                    )
                if n >= count:
                    return n
                await asyncio.sleep(0.02)
            raise AssertionError("Expected a blocked lock worker")

        async def googles(account_id):
            async with sessions() as db:
                return await db.scalar(
                    select(func.count())
                    .select_from(CustomerIdentity)
                    .where(
                        CustomerIdentity.account_id == account_id,
                        CustomerIdentity.issuer == GOOGLE_ISSUER,
                    )
                )

        # A sign-in in another tab of the same browser rotates the session that started the
        # link. The sign-in revokes the old session first and then adds its new session. The
        # link must not wait for the sign-in while the sign-in waits for the link.
        rotated = await sign_in("rotate@example.com")
        async with sessions() as db, db.begin():
            token = await issue_session(db, rotated, NOW, None, method="email")
        intent_id = await link_intent(rotated)
        task = None
        try:
            async with racing() as other, other.begin():
                await other.execute(
                    update(CustomerSession)
                    .where(CustomerSession.token_hash == digest(token))
                    .values(revoked=True)
                )
                task = asyncio.create_task(finish_link(intent_id, token, "rotate-sub"))
                rotation_blocked = await waiting(1)
                await issue_session(other, rotated, NOW, None, method="email")
            rotation_result = await asyncio.wait_for(task, 10)
        finally:
            if task is not None and not task.done():
                task.cancel()
                await asyncio.gather(task, return_exceptions=True)
        # The sign-in ended the session that the link needs, so the link changes nothing.
        assert rotation_result == "refused", rotation_result
        assert await googles(rotated) == 0
        async with sessions() as db:
            live = await db.scalar(
                select(func.count())
                .select_from(CustomerSession)
                .where(CustomerSession.account_id == rotated, CustomerSession.revoked.is_(False))
            )
            assert (await db.get(CustomerIntent, intent_id)).consumed is True
        assert live == 1, live
        print(
            json.dumps(
                {
                    "case": "link_and_session_rotation",
                    "link": rotation_result,
                    "blocked_workers": rotation_blocked,
                    "live_sessions": live,
                }
            ),
            flush=True,
        )

        # Permanent deletion starts while a link holds its intent. Deletion must not take
        # the account first and then wait for the intent, while the link waits for the account.
        purged = await sign_in("purge-race@example.com")
        async with sessions() as db, db.begin():
            token = await issue_session(db, purged, NOW, None, method="email")
        intent_id = await link_intent(purged)
        task = None
        runtime.grace_days = 0
        try:
            async with racing() as link_db:
                link = await link_db.begin()
                intent = await claim(link_db, intent_id)
                # The link checked the account and its session before the deletion request.
                async with sessions() as db, db.begin():
                    assert await customer_deletion.request_deletion(db, app, runtime, purged)
                task = asyncio.create_task(customer_deletion.delete_if_due(app, runtime, purged))
                purge_blocked = await waiting(1, "recipe_deletion_workers")
                # The link goes on in the transaction that holds its intent.
                done = await asyncio.wait_for(
                    flow.finish(
                        link_db, runtime, intent, GOOGLE_ISSUER, "purge-sub",
                        "purge-sub@example.com", old_token=token,
                    ),
                    10,
                )
                purge_link = "refused" if done is None else "linked"
                # A refused proof commits, as in the routes: the intent stays spent.
                await link.commit()
            purged_now = await asyncio.wait_for(task, 10)
        finally:
            runtime.grace_days = 30
            if task is not None and not task.done():
                task.cancel()
                await asyncio.gather(task, return_exceptions=True)
        assert purge_link == "refused", purge_link
        assert purged_now is True, purged_now
        async with sessions() as db:
            assert await db.get(PersonalAccount, purged) is None
            assert await db.get(CustomerIntent, intent_id) is None
        print(
            json.dumps(
                {
                    "case": "link_and_purge",
                    "link": purge_link,
                    "deleted": purged_now,
                    "blocked_workers": purge_blocked,
                }
            ),
            flush=True,
        )

        async def live_sessions(account_id):
            async with sessions() as db:
                return await db.scalar(
                    select(func.count())
                    .select_from(CustomerSession)
                    .where(
                        CustomerSession.account_id == account_id,
                        CustomerSession.revoked.is_(False),
                    )
                )

        # In another tab of the same browser, a first sign-in with a new Google identity
        # creates an account, while a link adds the same identity. The sign-in writes the
        # identity and then ends the browser's old session. The link must take the two rows
        # in the same order, or each one waits for the other.
        linking = await sign_in("same-identity@example.com")
        async with sessions() as db, db.begin():
            token = await issue_session(db, linking, NOW, None, method="email")
        intent_id = await link_intent(linking)
        task = None
        try:
            async with racing() as other, other.begin():
                created = await resolve_identity(
                    other, GOOGLE_ISSUER, "same-sub", "same-sub@example.com",
                    purpose="signin", target=None,
                )
                task = asyncio.create_task(finish_link(intent_id, token, "same-sub"))
                identity_blocked = await waiting(1)
                await issue_session(other, created.id, NOW, token, method="google")
            identity_result = await asyncio.wait_for(task, 10)
        finally:
            if task is not None and not task.done():
                task.cancel()
                await asyncio.gather(task, return_exceptions=True)
        # The sign-in won. The link wrote nothing: no identity and no session.
        assert identity_result in {"conflict", "refused"}, identity_result
        assert await googles(linking) == 0
        assert await googles(created.id) == 1
        assert await live_sessions(linking) == 0
        assert await live_sessions(created.id) == 1
        print(
            json.dumps(
                {
                    "case": "link_and_sign_up_of_one_identity",
                    "link": identity_result,
                    "blocked_workers": identity_blocked,
                }
            ),
            flush=True,
        )

        # The link waits for the old session row. The other transaction rolls back after
        # the intent expired. The link must check its deadlines again after the wait.
        waited = await sign_in("session-wait@example.com")
        async with sessions() as db, db.begin():
            token = await issue_session(db, waited, NOW, None, method="email")
        intent_id = await link_intent(waited)
        task = None
        try:
            async with racing() as other:
                held = await other.begin()
                await other.execute(
                    update(CustomerSession)
                    .where(CustomerSession.token_hash == digest(token))
                    .values(revoked=True)
                )
                task = asyncio.create_task(finish_link(intent_id, token, "wait-sub"))
                wait_blocked = await waiting(1)
                clock["now"] = NOW + 601
                await held.rollback()
            wait_result = await asyncio.wait_for(task, 10)
        finally:
            clock["now"] = NOW
            if task is not None and not task.done():
                task.cancel()
                await asyncio.gather(task, return_exceptions=True)
        # The refused link committed its spent intent and nothing else.
        assert wait_result == "refused", wait_result
        assert await googles(waited) == 0
        assert await live_sessions(waited) == 1
        async with sessions() as db:
            assert (await db.get(CustomerIntent, intent_id)).consumed is True
        print(
            json.dumps(
                {
                    "case": "link_waits_past_its_deadline",
                    "link": wait_result,
                    "blocked_workers": wait_blocked,
                    "old_session_live": True,
                }
            ),
            flush=True,
        )

        # Two text-code sign-ups for one new number: one account, and no orphan rows. Both
        # transactions look up the number and find no identity before either one inserts.
        # So the unique key, not the lookup, must stop the second sign-up.
        both_looked = asyncio.Barrier(2)

        async def phone_sign_up():
            async with sessions() as db, db.begin():
                real_get, looked = db.get, []

                async def get_then_wait(entity, ident, **options):
                    found = await real_get(entity, ident, **options)
                    if entity is CustomerIdentity and not looked:
                        looked.append(found)
                        await asyncio.wait_for(both_looked.wait(), 15)
                    return found

                db.get = get_then_wait
                account, event = await complete_identity(
                    db, runtime, PHONE_ISSUER, "+14155552679", None, purpose="signin", target=None
                )
                assert looked == [None], looked
                return account.id, event

        async def totals():
            async with sessions() as db:
                return [
                    await db.scalar(select(func.count()).select_from(table))
                    for table in (
                        PersonalAccount, UserProfile, CustomerRegistration, CustomerIdentity
                    )
                ]

        before = await totals()
        results = await asyncio.gather(phone_sign_up(), phone_sign_up(), return_exceptions=True)
        refused = [result for result in results if isinstance(result, IntegrityError)]
        created = [result for result in results if isinstance(result, tuple)]
        assert len(refused) == 1 and len(created) == 1, results
        after = await totals()
        assert [now - prior for now, prior in zip(after, before, strict=True)] == [1, 1, 1, 1]
        async with sessions() as db:
            receipt = await db.scalar(
                select(CustomerRegistration).where(
                    CustomerRegistration.account_id == created[0][0]
                )
            )
        assert receipt.recipient_email == "" and created[0][1].method == "sms"
        print(
            json.dumps({"case": "concurrent_phone_sign_up", "created": 1, "refused": 1}),
            flush=True,
        )

        # The phone app confirms a deletion while the purge deletes the same account. The
        # website asked for the deletion with no grace period first. Both wait for the
        # deletion intent. Neither may wait for the other, and nothing may fail.
        # This case proves that the confirm and the purge finish with no deadlock and no
        # failed purge. It does not prove the lock order: the old order (intent row first,
        # then the account) also passes, because the purge skips a held account row and
        # tries again. The unit test of the lock order checks the order itself.
        clock["now"] = NOW
        doomed = await sign_in("phone-delete-race@example.com")
        delete_binding = "synthetic-phone-binding"
        delete_intent = str(uuid.uuid4())
        runtime.grace_days = 0
        async with sessions() as db, db.begin():
            assert await customer_deletion.request_deletion(db, app, runtime, doomed)
        # The request uses up open deletion intents, so add the intent after it. Then both
        # workers wait for the intent row.
        async with sessions() as db, db.begin():
            db.add(
                CustomerIntent(
                    id=delete_intent, kind="email", purpose="delete",
                    binding=digest(delete_binding), account_id=doomed,
                    expires_at=clock["now"] + 600,
                )
            )

        async def phone_confirm():
            try:
                async with racing() as db, db.begin():
                    done = await customer_account.finish_deletion(
                        db, app, runtime, doomed, delete_intent, delete_binding
                    )
                    return "already_requested" if done is None else "requested"
            except HTTPException as error:
                return f"refused {error.status_code}"

        failures = []
        real_log = customer_deletion.log

        def recording_log(event, account_id=None, **extra):
            if event == "customer_deletion_failed":
                failures.append(extra)
            real_log(event, account_id, **extra)

        customer_deletion.log = recording_log
        tasks = []
        try:
            async with racing() as holder, holder.begin():
                # Another request holds the intent row, so both workers queue behind it.
                await holder.execute(
                    select(CustomerIntent)
                    .where(CustomerIntent.id == delete_intent)
                    .with_for_update()
                )
                tasks.append(asyncio.create_task(phone_confirm()))
                confirm_blocked = await waiting(1)
                tasks.append(
                    asyncio.create_task(customer_deletion.delete_if_due(app, runtime, doomed))
                )
                purge_blocked = await waiting(1, "recipe_deletion_workers")
            confirm_result, purged_once = await asyncio.wait_for(asyncio.gather(*tasks), 15)
            # A purge that found the account row held skips it. The worker tries again.
            purged_now = purged_once or await customer_deletion.delete_if_due(
                app, runtime, doomed
            )
        finally:
            customer_deletion.log = real_log
            runtime.grace_days = 30
            for task in tasks:
                if not task.done():
                    task.cancel()
            await asyncio.gather(*tasks, return_exceptions=True)
        assert failures == [], failures
        # The purge can delete the intent first (403), or the confirm finds the account
        # already waiting for deletion (already requested).
        assert confirm_result in {"already_requested", "refused 403"}, confirm_result
        assert purged_now is True, purged_now
        async with sessions() as db:
            assert await db.get(PersonalAccount, doomed) is None
            assert await db.get(CustomerIntent, delete_intent) is None
        print(
            json.dumps(
                {
                    "case": "phone_deletion_and_purge",
                    "confirm": confirm_result,
                    "deleted": purged_now,
                    "blocked_workers": [confirm_blocked, purge_blocked],
                }
            ),
            flush=True,
        )

        # The phone app starts a text-code deletion while another request holds the account
        # row. The start must commit its rate counters before it waits for the account lock.
        # Otherwise a text start for another account waits behind it on the shared app cap.
        from app.customer_methods import sms

        clock["now"] = NOW
        locked_account = await sign_in("phone-delete-lock@example.com")
        locked_number, free_number = "+14155552681", "+14155552682"
        await link_phone(locked_account, locked_number)
        verifier = sms.FakeSmsVerifier()
        runtime.sms = sms.SmsProvider(verifier)
        request = SimpleNamespace(
            app=app, client=SimpleNamespace(host="203.0.113.7"), headers={}
        )

        async def phone_delete_start():
            async with racing() as db:
                return await sms.start_deletion(
                    request, db, runtime, binding="synthetic-phone-binding",
                    account_id=locked_account, number=locked_number,
                )

        async def other_start():
            # Another caller's sign-in start counts its own caps, then the shared app cap.
            async with sessions() as db, db.begin():
                caps = sms.caller_caps(runtime, "203.0.113.8", free_number, "signin")
                assert await sms.allow_text(db, runtime, caps, now=runtime.now())
                return await sms.allow_text(db, runtime, sms.app_cap(runtime), now=runtime.now())

        tasks = []
        try:
            async with racing() as holder, holder.begin():
                await holder.execute(
                    select(PersonalAccount)
                    .where(PersonalAccount.id == locked_account)
                    .with_for_update(key_share=True)
                )
                tasks.append(asyncio.create_task(phone_delete_start()))
                start_blocked = await waiting(1)
                other_counted = await asyncio.wait_for(other_start(), 3)
            started_intent = await asyncio.wait_for(tasks[0], 15)
        finally:
            runtime.sms = None
            for task in tasks:
                if not task.done():
                    task.cancel()
            await asyncio.gather(*tasks, return_exceptions=True)
        assert other_counted is True, other_counted
        assert [message["number"] for message in verifier.messages] == [locked_number]
        async with sessions() as db:
            intent = await db.get(CustomerIntent, started_intent)
            assert (intent.purpose, intent.account_id) == ("delete", locked_account)
            assert intent.provider_ref == verifier.messages[0]["reference"]
        print(
            json.dumps(
                {
                    "case": "phone_deletion_start_and_other_text",
                    "other_start_waited": False,
                    "blocked_workers": start_blocked,
                }
            ),
            flush=True,
        )

        async def phone_sign_up(number):
            async with sessions() as db, db.begin():
                account, _ = await complete_identity(
                    db, runtime, PHONE_ISSUER, number, None, purpose="signin", target=None
                )
                return account.id

        async def receipt(account_id):
            async with sessions() as db:
                row = await db.scalar(
                    select(CustomerRegistration).where(
                        CustomerRegistration.account_id == account_id
                    )
                )
                return row.recipient_email, row.verified_at, row.event_id, row.recipient_ref

        # A phone-only account gets a Google link and an email-code link that finish at the
        # same time, in two browsers. Both links add their method. The receipt gets exactly
        # one address: the address of the link that took the account lock first. The second
        # link changes neither the address nor the time.
        clock["now"] = NOW
        both = await phone_sign_up("+14155552691")
        signed_up = await receipt(both)
        links = []
        for kind, issuer, subject, contact in (
            ("google", GOOGLE_ISSUER, "both-sub", "both-google@example.com"),
            ("email", EMAIL_ISSUER, "both-code@example.com", "both-code@example.com"),
        ):
            async with sessions() as db, db.begin():
                token = await issue_session(db, both, NOW, None, method="sms")
                intent_id = str(uuid.uuid4())
                db.add(
                    CustomerIntent(
                        id=intent_id, kind=kind, purpose="link",
                        binding=digest("synthetic-race-binding"), account_id=both,
                        expires_at=clock["now"] + 600, step_up_verified_at=clock["now"],
                    )
                )
            links.append((intent_id, token, issuer, subject, contact))

        async def finish_kind(intent_id, token, issuer, subject, contact):
            async with racing() as db, db.begin():
                intent = await claim(db, intent_id)
                done = await flow.finish(
                    db, runtime, intent, issuer, subject, contact, old_token=token
                )
                return "refused" if done is None else "linked"

        async def between_links():
            # Waits in the lock queue between the two links. So it reads the receipt after
            # the first link commits and before the second link takes the account lock.
            async with racing() as db, db.begin():
                await db.execute(
                    select(PersonalAccount)
                    .where(PersonalAccount.id == both)
                    .with_for_update(key_share=True)
                )
                seen = await db.execute(
                    select(CustomerRegistration.recipient_email, CustomerRegistration.verified_at)
                    .where(CustomerRegistration.account_id == both)
                )
                # A second link that changed the receipt would write this later time.
                clock["now"] = NOW + 10
                return tuple(seen.one())

        tasks, observer = [], None
        try:
            async with racing() as holder, holder.begin():
                await holder.execute(
                    select(PersonalAccount)
                    .where(PersonalAccount.id == both)
                    .with_for_update(key_share=True)
                )
                # The lock queue is first come, first served: first link, reader, second link.
                tasks.append(asyncio.create_task(finish_kind(*links[0])))
                await waiting(1)
                observer = asyncio.create_task(between_links())
                await waiting(2)
                tasks.append(asyncio.create_task(finish_kind(*links[1])))
                both_blocked = await waiting(3) - 1
                clock["now"] = NOW + 5
            first_commit = await asyncio.wait_for(observer, 15)
            both_results = await asyncio.wait_for(asyncio.gather(*tasks), 15)
        finally:
            clock["now"] = NOW
            started = [task for task in (*tasks, observer) if task is not None]
            for task in started:
                if not task.done():
                    task.cancel()
            await asyncio.gather(*started, return_exceptions=True)
        assert both_results == ["linked", "linked"], both_results
        # After the first commit, the receipt has the first link's address and time.
        assert first_commit == (links[0][4], NOW + 5), first_commit
        # The second link finished and changed neither of them. Its IDs stay too.
        filled = await receipt(both)
        assert filled[:2] == first_commit, (first_commit, filled)
        assert signed_up[0] == "" and filled[2:] == signed_up[2:], (signed_up, filled)
        print(
            json.dumps(
                {
                    "case": "two_email_links_of_a_phone_only_account",
                    "links": both_results,
                    "addresses_on_receipt": 1,
                    "blocked_workers": both_blocked,
                }
            ),
            flush=True,
        )

        # Revision recipe_customer_v4 runs while a deletion request holds an account that it
        # would fill. Under 0.10, a link left both receipts empty. The migration waits for the
        # account lock, finds the account waiting for deletion, and skips it. It fills the
        # other account. A second run changes nothing.
        migration = receipts_migration()
        old_link = await phone_sign_up("+14155552692")
        held = await phone_sign_up("+14155552693")
        async with sessions() as db, db.begin():
            for account_id, address in (
                (old_link, "old-link@example.com"),
                (held, "held@example.com"),
            ):
                db.add(
                    CustomerIdentity(
                        issuer=EMAIL_ISSUER, subject=address, account_id=account_id,
                        contact_email=address,
                    )
                )
        before = await receipt(old_link)

        async def run_migration(at):
            async with lockers.connect() as conn:
                filled = await conn.run_sync(lambda sync: migration.fill_receipts(sync, at))
                await conn.commit()
                return filled

        task = None
        try:
            async with racing() as holder, holder.begin():
                # The deletion request locks the account and ends its sessions.
                assert await customer_deletion.request_deletion(holder, app, runtime, held)
                task = asyncio.create_task(run_migration(NOW + 100))
                migration_blocked = await waiting(1)
            first_run = await asyncio.wait_for(task, 15)
        finally:
            if task is not None and not task.done():
                task.cancel()
                await asyncio.gather(task, return_exceptions=True)
        second_run = await run_migration(NOW + 200)
        assert (first_run, second_run) == (1, 0), (first_run, second_run)
        assert await receipt(old_link) == ("old-link@example.com", NOW + 100, *before[2:])
        assert (await receipt(held))[:2] == ("", NOW)
        async with sessions() as db:
            assert (await db.get(PersonalAccount, held)).status == "pending_deletion"
        print(
            json.dumps(
                {
                    "case": "receipts_migration_and_deletion_request",
                    "filled": first_run,
                    "held_account": "pending_deletion, receipt empty",
                    "second_run_filled": second_run,
                    "blocked_workers": migration_blocked,
                }
            ),
            flush=True,
        )
    finally:
        await engine.dispose()
        await lockers.dispose()


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("app_root", type=Path, help="Disposable installed Google-mode host")
    source_app = parser.parse_args().app_root.resolve() / "app"
    base = host_head(source_app)
    image_id = command(["docker", "image", "inspect", IMAGE, "--format", "{{.Id}}"])
    print(f"Cached image: {IMAGE} {image_id}", flush=True)
    with tempfile.TemporaryDirectory(prefix="identity-postgres-") as scratch:
        scratch = Path(scratch)
        app = scratch / "app"
        app.mkdir()
        (app / "__init__.py").touch()
        for name in ("config.py", "config_files.py"):
            shutil.copy2(source_app / name, app / name)
        config_dir = scratch / "config"
        config_dir.mkdir()
        (config_dir / "app.toml").write_text('[customer_auth]\nmode = "synthetic"\n')
        shutil.copytree(
            source_app / "db",
            app / "db",
            ignore=shutil.ignore_patterns(
                "__pycache__",
                "mobile_models.py",
                "recipe_mobile_auth.py",
                "checkout_models.py",
                "recipe_checkout*.py",
            ),
        )
        shutil.copytree(ROOT / "overlay/app", app, dirs_exist_ok=True)
        # The catalog copy chains to 002. Keep the installed parent (the guide's migration rule).
        first = app / "db/migrations/versions/recipe_customer_auth.py"
        rewritten, count = re.subn(
            DOWN_REVISION,
            lambda match: f'{match.group(1)}"{base}"',
            first.read_text(),
            count=1,
            flags=re.MULTILINE,
        )
        if count != 1:
            raise RuntimeError(f"{first} has no down_revision to rewrite")
        first.write_text(rewritten)
        migration_env = app / "db/migrations/env.py"
        migration_env.write_text(
            "\n".join(
                "from app.db import customer_models"
                if line.startswith("from app.db import ")
                else line
                for line in migration_env.read_text().split("\n")
            )
        )
        (app / "services/__init__.py").touch()
        (app / "auth/__init__.py").touch()
        shutil.copy2(source_app / "auth/middleware.py", app / "auth/middleware.py")
        for name in ("agent_keys.py", "key_store.py", "mobile.py"):
            path = source_app / "auth" / name
            if path.exists() or name != "mobile.py":
                shutil.copy2(path, app / "auth" / name)
        if (source_app / "db/mobile_models.py").exists():
            shutil.copy2(source_app / "db/mobile_models.py", app / "db/mobile_models.py")
        os.environ["SESSION_SECRET"] = secrets.token_urlsafe(48)
        sys.path.insert(0, str(scratch))
        password = secrets.token_urlsafe(32)
        env_file = scratch / "postgres.env"
        env_file.touch(mode=0o600)
        env_file.write_text(
            "POSTGRES_USER=recipe_test\nPOSTGRES_DB=recipe_checkout_test\n"
            + "POSTGRES_PASSWORD="
            + password
            + "\n"
        )
        name = "recipe-identity-pg-" + uuid.uuid4().hex[:12]
        container_id = None
        try:
            container_id = command(
                [
                    "docker",
                    "run",
                    "--detach",
                    "--pull=never",
                    "--name",
                    name,
                    "--label",
                    "recipe-check=identity-auth-postgres",
                    "--env-file",
                    str(env_file),
                    "--publish",
                    "127.0.0.1::5432",
                    "--tmpfs",
                    "/var/lib/postgresql/data:rw,nosuid,size=256m",
                    IMAGE,
                ]
            )
            env_file.unlink()
            binding = json.loads(
                command(
                    [
                        "docker",
                        "inspect",
                        "--format",
                        "{{json .NetworkSettings.Ports}}",
                        container_id,
                    ]
                )
            )["5432/tcp"]
            assert len(binding) == 1 and binding[0]["HostIp"] == "127.0.0.1", binding
            port = int(binding[0]["HostPort"])
            print(
                f"Run-owned container: {name} {container_id}; binding 127.0.0.1:{port}", flush=True
            )
            for _attempt in range(60):
                ready = subprocess.run(
                    [
                        "docker",
                        "exec",
                        container_id,
                        "pg_isready",
                        "-h",
                        "127.0.0.1",
                        "-U",
                        "recipe_test",
                        "-d",
                        "recipe_checkout_test",
                    ],
                    capture_output=True,
                    timeout=5,
                )
                if ready.returncode == 0:
                    break
                time.sleep(0.25)
            else:
                raise RuntimeError("Fresh Postgres did not become ready")
            url = URL.create(
                "postgresql+asyncpg",
                username="recipe_test",
                password=password,
                host="127.0.0.1",
                port=port,
                database="recipe_checkout_test",
            )
            env = dict(
                os.environ,
                DATABASE_URL=url.render_as_string(hide_password=False),
                PYTHONPATH=str(scratch),
            )

            def sql(statement: str) -> str:
                return command(
                    [
                        "docker", "exec", container_id, "psql", "-v", "ON_ERROR_STOP=1",
                        "-U", "recipe_test", "-d", "recipe_checkout_test", "-Atc", statement,
                    ]
                )

            for args in (
                ["upgrade", "recipe_customer_v2"],
                ["upgrade", "recipe_customer_v3"],
                ["upgrade", "head"],
                ["check"],
            ):
                result = command(
                    [sys.executable, "-m", "alembic", "-c", "app/db/migrations/alembic.ini", *args],
                    env=env,
                    cwd=scratch,
                )
                print("alembic " + " ".join(args) + ": PASS " + result, flush=True)
                if args[-1] == "recipe_customer_v2":
                    sql(OLD_ROWS)
                if args[-1] == "recipe_customer_v3":
                    sql(V3_ROWS)
                if args[-1] == "head":
                    receipts = sql(V3_RECEIPTS).splitlines()
                    assert receipts == [f"{V3_LINKED}=v3-1@example.com", f"{V3_WAITING}="], receipts
                    print("recipe_customer_v4 fills the active receipt only: PASS", flush=True)
                    sql(V3_CLEANUP)
            asyncio.run(exercise_deletion(url))
            downgrade = [
                sys.executable, "-m", "alembic", "-c", "app/db/migrations/alembic.ini",
                "downgrade",
            ]
            refused = subprocess.run(
                [*downgrade, "recipe_customer_v2"],
                env=env, cwd=scratch, capture_output=True, text=True, timeout=60,
            )
            assert refused.returncode != 0 and "Read the recipe's Rollback" in refused.stderr
            print("alembic downgrade with a held or phone account: refused", flush=True)
            # The other checks count every row, so they start from empty tables.
            sql(
                "TRUNCATE recipe_customer_accounts, recipe_customer_rates CASCADE;"
                "DELETE FROM user_profiles;"
            )
            asyncio.run(exercise(url))
            command(
                [
                    sys.executable,
                    "-m",
                    "alembic",
                    "-c",
                    "app/db/migrations/alembic.ini",
                    "downgrade",
                    base,
                ],
                env=env,
                cwd=scratch,
            )
            tables = command(
                [
                    "docker",
                    "exec",
                    container_id,
                    "psql",
                    "-U",
                    "recipe_test",
                    "-d",
                    "recipe_checkout_test",
                    "-Atc",
                    "SELECT count(*) FROM information_schema.tables "
                    "WHERE table_name IN ('recipe_customer_accounts','recipe_customer_identities',"
                    "'recipe_customer_intents','recipe_customer_sessions','recipe_customer_rates',"
                    "'recipe_customer_registrations','recipe_customer_apple_tokens');",
                ]
            )
            assert tables == "0", tables
            # The database must stop at the host head, not below it.
            version = command(
                [
                    "docker",
                    "exec",
                    container_id,
                    "psql",
                    "-U",
                    "recipe_test",
                    "-d",
                    "recipe_checkout_test",
                    "-Atc",
                    "SELECT version_num FROM alembic_version;",
                ]
            )
            assert version == base, version
            print(
                f"alembic downgrade {base}: PASS; customer tables remaining: 0; version: {version}",
                flush=True,
            )
        finally:
            if container_id is not None:
                command(["docker", "rm", "--force", container_id])
                remaining = command(
                    ["docker", "ps", "--all", "--quiet", "--filter", f"id={container_id}"]
                )
                assert remaining == "", remaining
                print(f"Removed run-owned container: {container_id}; remaining: 0", flush=True)


if __name__ == "__main__":
    main()

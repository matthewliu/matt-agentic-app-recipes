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

from sqlalchemy import func, select, text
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
    from app.routes.customer_auth import link_verify
    from app.services.customer_identity import (
        CODE_TTL,
        CustomerRuntime,
        RecordingEmailSender,
        account_for_owner,
        allow_attempt,
        resolve_identity,
        GOOGLE_ISSUER,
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

        browser_sessions = []

        async def verify():
            async with sessions() as db:
                try:
                    browser = request()
                    result = await email_verify(proof, browser, Response(), db)
                    browser_sessions.append(dict(browser.session))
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

        # Two owner-code requests must observe the row after the first one commits.
        async with sessions() as db:
            linked = await email_start(
                EmailStart(email="second@example.com", purpose="link"),
                request(browser_sessions[0]),
                Response(),
                db,
            )
        owner_code = next(
            m["code"]
            for m in runtime.sender.messages
            if m["intent_id"] == linked["intent_id"] + ":owner"
        )
        owner_proof = Verify(intent_id=linked["intent_id"], code=owner_code)

        async def confirm_owner():
            async with sessions() as db:
                try:
                    return (
                        await link_verify(owner_proof, request(browser_sessions[0]), db)
                    ).status_code
                except HTTPException as exc:
                    return exc.status_code

        tasks, observed = [], []
        try:
            async with checks() as guard:
                async with guard.begin():
                    await guard.scalar(
                        select(CustomerIntent)
                        .where(CustomerIntent.id == owner_proof.intent_id)
                        .with_for_update()
                    )
                    for n in (1, 2):
                        tasks.append(asyncio.create_task(confirm_owner()))
                        observed.append(await blocked(n))
            statuses = await asyncio.wait_for(asyncio.gather(*tasks), 10)
        finally:
            for task in tasks:
                if not task.done():
                    task.cancel()
            await asyncio.gather(*tasks, return_exceptions=True)
        assert sorted(statuses) == [204, 401], statuses
        print(
            json.dumps(
                {
                    "case": "owner_proof_once",
                    "statuses": sorted(statuses),
                    "blocked_workers": observed,
                    "registration_callbacks": len(notifications),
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

        # The earlier cases made 8 allowed attempts in this window. The 2 that
        # concurrent_email_rate refused must not count.
        before = await global_count()
        assert before == 8, before
        # One IP sends 40 concurrent attempts. The per-IP limit allows 20, and the 20
        # refused attempts give their global count back.
        flood = await burst([("flood-ip", n) for n in range(40)])
        after_flood = await global_count()
        assert (flood, after_flood) == (20, 28), (flood, after_flood)
        # 60 other IPs then ask twice each. Demand is over the budget, so the count must
        # end at exactly 100. A lost refund leaves it above 100; a double refund lets more in.
        others = await burst([(f"burst-ip-{n % 60}", 100 + n) for n in range(120)])
        after = await global_count()
        assert (others, after) == (72, 100), (others, after)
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
            # Like a link start: the new contact, then the owner contact, in one
            # transaction. A refused owner call raises, so the whole attempt rolls back.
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
        # 5 link starts before the owner contact's limit. Each allowed call counts once,
        # so an allowed link start counts twice. A refused link start leaves no count.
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


async def exercise_deletion(url):
    """The 0.7.1 account after the upgrade, then phone links, restore, and deletion in races."""
    from types import SimpleNamespace

    import httpx2
    from sqlalchemy.exc import IntegrityError

    from app.customer_methods.google import GoogleExternal
    from app.db.customer_models import CustomerIdentity, CustomerSession, PersonalAccount
    from app.db.engine import get_db
    from app.db.models import UserProfile
    from app.services import customer_deletion
    from app.services.customer_identity import (
        DAY,
        EMAIL_ISSUER,
        PHONE_ISSUER,
        CustomerRuntime,
        RecordingEmailSender,
        issue_session,
        proof_methods,
        resolve_identity,
        session_account,
    )

    engine = create_async_engine(url)
    sessions = async_sessionmaker(engine, expire_on_commit=False)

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
    finally:
        await engine.dispose()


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

            for args in (["upgrade", "recipe_customer_v2"], ["upgrade", "head"], ["check"]):
                result = command(
                    [sys.executable, "-m", "alembic", "-c", "app/db/migrations/alembic.ini", *args],
                    env=env,
                    cwd=scratch,
                )
                print("alembic " + " ".join(args) + ": PASS " + result, flush=True)
                if args[-1] == "recipe_customer_v2":
                    sql(OLD_ROWS)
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

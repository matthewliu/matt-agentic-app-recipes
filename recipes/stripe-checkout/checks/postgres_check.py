"""Run-owned Postgres 16 rehearsal. Run with the installed fixture's Python.

No image pulls, existing databases, provider calls, or persistent Docker volumes.
The temporary DB password stays in a private env file/process environment.
"""

import argparse
import asyncio
import hashlib
import hmac
import json
import os
from pathlib import Path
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
SIGNING_BYTES = b"synthetic-postgres-fixtures-only!!"


def command(args, *, env=None, cwd=None):
    result = subprocess.run(args, env=env, cwd=cwd, capture_output=True, text=True, timeout=60)
    if result.returncode:
        # Never emit subprocess environment, Docker config, or a database URL.
        raise RuntimeError(f"Command failed: {args[0:3]} (exit {result.returncode})")
    return result.stdout.strip()


def event(kind, obj, suffix):
    return {
        "id": f"evt_{suffix}",
        "type": kind,
        "created": NOW,
        "livemode": False,
        "api_version": "2024-06-20",
        "data": {"object": obj},
    }


def signed(payload):
    body = json.dumps(payload).encode()
    digest = hmac.new(SIGNING_BYTES, str(NOW).encode() + b"." + body, hashlib.sha256).hexdigest()
    return body, f"t={NOW},v1={digest}"


async def exercise(url):
    # Imported after preparing an app fixture from the actual overlay and host models.
    from app.db.checkout_models import CheckoutEvent, CheckoutOrder
    from app.services.checkout import CatalogItem, MockCheckout, accept_webhook, account_access
    from app.services.checkout import start_checkout

    worker_engine = create_async_engine(
        url,
        connect_args={
            "server_settings": {
                "application_name": "recipe_checkout_workers",
                "lock_timeout": "10s",
            }
        },
    )
    observer_engine = create_async_engine(
        url, connect_args={"server_settings": {"application_name": "recipe_checkout_observer"}}
    )
    sessions = async_sessionmaker(worker_engine, expire_on_commit=False)
    observers = async_sessionmaker(observer_engine, expire_on_commit=False)
    provider = MockCheckout(
        {
            "month": CatalogItem("price_mock_month", "subscription", 202, "usd", "sample_access"),
        },
        SIGNING_BYTES,
    )

    async def deliver(payload):
        async with sessions() as db:
            return await accept_webhook(db, provider, *signed(payload), now=NOW)

    async def new_order(suffix):
        async with sessions() as db:
            order = await start_checkout(db, provider, f"google:{suffix}", "month", suffix)
            order_id, session_id = order.id, order.session_id
        await deliver(
            event(
                "checkout.session.completed",
                {
                    "id": session_id,
                    "mode": "subscription",
                    "amount_total": 202,
                    "currency": "usd",
                    "customer": f"cus_{suffix}",
                    "subscription": f"sub_{suffix}",
                    "payment_status": "paid",
                },
                f"bind_{suffix}",
            )
        )
        await deliver(
            event(
                "customer.subscription.updated",
                {
                    "id": f"sub_{suffix}",
                    "customer": f"cus_{suffix}",
                    "status": "active",
                },
                f"active_{suffix}",
            )
        )
        return order_id

    def invoice(suffix, label, end):
        return event(
            "invoice.paid",
            {
                "id": f"in_{suffix}_{label}",
                "payment_intent": f"pi_{suffix}_{label}",
                "subscription": f"sub_{suffix}",
                "customer": f"cus_{suffix}",
                "status": "paid",
                "paid": True,
                "amount_paid": 202,
                "currency": "usd",
                "lines": {
                    "has_more": False,
                    "data": [
                        {
                            "price": {"id": "price_mock_month"},
                            "quantity": 1,
                            "subscription": f"sub_{suffix}",
                            "proration": False,
                            "period": {"start": NOW - 3600, "end": end},
                        }
                    ],
                },
            },
            f"invoice_{suffix}_{label}",
        )

    async def wait_for_blocked(count):
        deadline = asyncio.get_running_loop().time() + 5
        while asyncio.get_running_loop().time() < deadline:
            async with observers() as db:
                value = await db.scalar(
                    text("""
                    SELECT count(*) FROM pg_stat_activity
                    WHERE application_name = 'recipe_checkout_workers'
                      AND wait_event_type = 'Lock'
                      AND cardinality(pg_blocking_pids(pid)) > 0
                """)
                )
            if value >= count:
                return value
            await asyncio.sleep(0.02)
        raise AssertionError(f"Expected {count} blocked worker sessions")

    async def overlap(order_id, payloads):
        tasks = []
        observed = []
        try:
            async with observers() as guard:
                async with guard.begin():
                    await guard.scalar(
                        select(CheckoutOrder).where(CheckoutOrder.id == order_id).with_for_update()
                    )
                    for index, payload in enumerate(payloads, 1):
                        tasks.append(asyncio.create_task(deliver(payload)))
                        observed.append(await wait_for_blocked(index))
                # Releasing this separate transaction lets the real handlers finish.
            results = await asyncio.wait_for(asyncio.gather(*tasks), timeout=10)
            return results, observed
        finally:
            for task in tasks:
                if not task.done():
                    task.cancel()
            await asyncio.gather(*tasks, return_exceptions=True)

    try:
        async with observers() as db:
            version = await db.scalar(text("SHOW server_version"))
            isolation = await db.scalar(text("SHOW transaction_isolation"))
        print(json.dumps({"postgres": version, "isolation": isolation}))
        outsider_id = await new_order("outsider")
        for suffix, labels in (
            ("duplicate", ["long", "long"]),
            ("short_first", ["short", "long"]),
            ("long_first", ["long", "short"]),
        ):
            order_id = await new_order(suffix)
            payloads = [
                invoice(suffix, label, NOW + (7200 if label == "long" else 3600))
                for label in labels
            ]
            results, blocked = await overlap(order_id, payloads)
            expected = (
                ["access_updated", "duplicate"]
                if suffix == "duplicate"
                else ["access_updated", "access_updated"]
            )
            assert sorted(results) == sorted(expected), results
            async with observers() as db:
                order = await db.get(CheckoutOrder, order_id)
                outsider = await db.get(CheckoutOrder, outsider_id)
                access = await account_access(db, f"google:{suffix}", now=NOW + 3601)
                expiry_access = await account_access(db, f"google:{suffix}", now=NOW + 7200)
                other_access = await account_access(db, "google:outsider", now=NOW)
                receipts = await db.scalar(
                    select(func.count())
                    .select_from(CheckoutEvent)
                    .where(CheckoutEvent.event_id.in_([payload["id"] for payload in payloads]))
                )
                assert order.paid_until == NOW + 7200
                assert order.subscription_status == "active"
                assert access == ["sample_access"] and expiry_access == []
                assert other_access == [] and outsider.paid_until == 0
                assert receipts == len(set(payload["id"] for payload in payloads))
                print(
                    json.dumps(
                        {
                            "case": suffix,
                            "results": results,
                            "blocked_workers": blocked,
                            "invoice_receipts": receipts,
                            "paid_until": order.paid_until,
                            "access_after_short_period": access,
                            "access_at_long_expiry": expiry_access,
                            "other_owner_access": other_access,
                            "other_owner_paid_until": outsider.paid_until,
                        }
                    )
                )
        await exercise_hosted(sessions)
    finally:
        await worker_engine.dispose()
        await observer_engine.dispose()


async def exercise_hosted(sessions):
    from urllib.parse import parse_qs

    import httpx

    from app.services.checkout import CatalogItem, CheckoutError, start_checkout
    from app.services.stripe_sandbox import StripeSandboxCheckout

    entered = asyncio.Event()
    both_in_transport = asyncio.Event()
    release = asyncio.Event()
    creates = []

    async def transport(request):
        if request.method == "GET":
            return httpx.Response(
                200,
                json={
                    "id": "price_test_once",
                    "object": "price",
                    "livemode": False,
                    "active": True,
                    "type": "one_time",
                    "unit_amount": 101,
                    "currency": "usd",
                },
            )
        creates.append(request.headers["idempotency-key"])
        entered.set()
        if len(creates) == 2:
            both_in_transport.set()
        await release.wait()
        params = {k: v[0] for k, v in parse_qs(request.content.decode()).items()}
        return httpx.Response(
            200,
            json={
                "id": "cs_test_concurrent",
                "object": "checkout.session",
                "livemode": False,
                "url": "https://checkout.stripe.com/c/pay/cs_test_concurrent",
                "mode": "payment",
                "amount_total": 101,
                "currency": "usd",
                "payment_method_types": ["card"],
                "success_url": params["success_url"],
                "cancel_url": params["cancel_url"],
                "client_reference_id": params["client_reference_id"],
                "metadata": {k[9:-1]: v for k, v in params.items() if k.startswith("metadata[")},
                "line_items": {
                    "has_more": False,
                    "data": [{"quantity": 1, "price": {"id": "price_test_once"}}],
                },
            },
        )

    provider = StripeSandboxCheckout(
        {"once": CatalogItem("price_test_once", "payment", 101, "usd", "sample_access")},
        secret_key="sk_test_synthetic_only",
        webhook_secret="whsec_synthetic_endpoint_only_123456789",
        app_origin="https://app.example.test",
        success_url="https://app.example.test/success",
        cancel_url="https://app.example.test/cancel",
        transport=httpx.MockTransport(transport),
    )

    async def worker():
        async with sessions() as db:
            order = await start_checkout(db, provider, "google:concurrent", "once", "same")
            return order.id, order.session_id

    first = asyncio.create_task(worker())
    second = None
    try:
        await asyncio.wait_for(entered.wait(), timeout=5)
        second = asyncio.create_task(worker())
        await asyncio.wait_for(both_in_transport.wait(), timeout=5)
        release.set()
        results = await asyncio.wait_for(asyncio.gather(first, second), timeout=10)
        assert results[0] == results[1] and len(creates) == 2 and len(set(creates)) == 1
        print(
            json.dumps(
                {
                    "case": "concurrent_hosted_create",
                    "both_workers_in_transport": True,
                    "provider_attempts": len(creates),
                    "same_provider_idempotency_key": True,
                    "same_session": True,
                }
            )
        )
    except CheckoutError as exc:
        raise AssertionError(exc.detail) from None
    finally:
        release.set()
        for task in (first, second):
            if task is not None and not task.done():
                task.cancel()
        await asyncio.gather(*(t for t in (first, second) if t is not None), return_exceptions=True)


def installed_host_head(first_revision: Path) -> str:
    """Return the host head that the installed first recipe revision builds on."""
    if not first_revision.is_file():
        raise SystemExit(f"Install the recipe first: {first_revision} is missing.")
    for line in first_revision.read_text().splitlines():
        if line.startswith("down_revision = "):
            return line.split("=", 1)[1].strip().strip("\"'")
    raise SystemExit(f"No down_revision line in {first_revision}.")


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument(
        "--app-root",
        type=Path,
        required=True,
        help="Generated app with the standalone recipe installed",
    )
    source_app = parser.parse_args().app_root.resolve() / "app"
    image_id = command(["docker", "image", "inspect", IMAGE, "--format", "{{.Id}}"])
    print(f"Cached image: {IMAGE} {image_id}", flush=True)
    with tempfile.TemporaryDirectory(prefix="checkout-postgres-") as scratch:
        scratch = Path(scratch)
        app = scratch / "app"
        app.mkdir()
        (app / "__init__.py").touch()
        for name in ("config.py", "config_files.py"):
            shutil.copy2(source_app / name, app / name)
        config_dir = scratch / "config"
        config_dir.mkdir()
        (config_dir / "app.toml").touch()
        shutil.copytree(
            source_app / "db",
            app / "db",
            ignore=shutil.ignore_patterns(
                "__pycache__",
                "mobile_models.py",
                "recipe_mobile_auth.py",
                "customer_models.py",
                "recipe_customer*.py",
            ),
        )
        # Keep the installed recipe migrations. The installer chained the first one to
        # the host head before the install.
        shutil.copytree(
            ROOT / "overlay/app",
            app,
            dirs_exist_ok=True,
            ignore=shutil.ignore_patterns("recipe_checkout*.py"),
        )
        host_head = installed_host_head(app / "db/migrations/versions/recipe_checkout.py")
        migration_env = app / "db/migrations/env.py"
        migration_env.write_text(
            "\n".join(
                "from app.db import checkout_models"
                if line.startswith("from app.db import ")
                else line
                for line in migration_env.read_text().split("\n")
            )
        )
        (app / "services/__init__.py").touch()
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
        name = "recipe-checkout-pg-" + uuid.uuid4().hex[:12]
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
                    "recipe-check=identity-payments-postgres",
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
            for args in (["upgrade", "head"], ["check"]):
                result = command(
                    [sys.executable, "-m", "alembic", "-c", "app/db/migrations/alembic.ini", *args],
                    env=env,
                    cwd=scratch,
                )
                print("alembic " + " ".join(args) + ": PASS " + result, flush=True)
            asyncio.run(exercise(url))
            refused = subprocess.run(
                [
                    sys.executable,
                    "-m",
                    "alembic",
                    "-c",
                    "app/db/migrations/alembic.ini",
                    "downgrade",
                    "recipe_checkout_grants_v2",
                ],
                env=env,
                cwd=scratch,
                capture_output=True,
                text=True,
                timeout=60,
            )
            assert refused.returncode != 0 and "Retain sandbox orders" in refused.stderr
            print("sandbox-history downgrade guard: PASS", flush=True)
            # Only this run-owned disposable database is cleared for rollback verification.
            command(
                [
                    "docker",
                    "exec",
                    container_id,
                    "psql",
                    "-U",
                    "recipe_test",
                    "-d",
                    "recipe_checkout_test",
                    "-c",
                    "DELETE FROM recipe_checkout_orders WHERE provider_mode = 'stripe_sandbox'",
                ]
            )
            command(
                [
                    sys.executable,
                    "-m",
                    "alembic",
                    "-c",
                    "app/db/migrations/alembic.ini",
                    "downgrade",
                    host_head,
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
                    "WHERE table_name IN ('recipe_checkout_orders','recipe_checkout_events');",
                ]
            )
            assert tables == "0", tables
            print("alembic downgrade 002: PASS; checkout tables remaining: 0", flush=True)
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

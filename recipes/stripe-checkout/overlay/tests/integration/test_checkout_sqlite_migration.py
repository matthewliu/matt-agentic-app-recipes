"""Preserve existing mock payments when SQLite rebuilds the checkout table."""

import sqlite3
import subprocess
import sys
from contextlib import closing

from app.db.migrate import ALEMBIC_INI


def test_sandbox_migration_preserves_orders_and_grants(tmp_path, monkeypatch):
    path = tmp_path / "checkout.db"
    monkeypatch.setenv("DATABASE_URL", f"sqlite+aiosqlite:///{path}")
    previous = "recipe_checkout_grants_v2"
    # Match the pre-deploy process. Alembic's logging config belongs to that process.
    alembic = [sys.executable, "-m", "alembic", "-c", str(ALEMBIC_INI)]
    subprocess.run([*alembic, "upgrade", previous], check=True)
    with closing(sqlite3.connect(path)) as db, db:
        db.execute("INSERT INTO user_profiles (user_id) VALUES ('google:test')")
        db.execute("""
            INSERT INTO recipe_checkout_orders
                (id, account_id, request_key, item_key, price_id, mode, amount, currency,
                 entitlement, session_id, paid, paid_until, subscription_status, status_at)
            VALUES
                ('order-1', 'google:test', 'request-1', 'once', 'price-test', 'payment',
                 101, 'usd', 'access', 'cs_mock_test', 1, 0, 'none', 0)
        """)
        db.execute("""
            INSERT INTO recipe_checkout_grants
                (provider, source_id, account_id, owner_id, order_id, feature_key,
                 payment_id, amount, currency)
            VALUES
                ('stripe_test', 'source-1', 'google:test', 'google:test', 'order-1',
                 'access', 'payment-1', 101, 'usd')
        """)

    subprocess.run([*alembic, "upgrade", "recipe_checkout_sandbox_v3"], check=True)
    with closing(sqlite3.connect(path)) as db:
        assert db.execute(
            "SELECT session_id, provider_mode FROM recipe_checkout_orders"
        ).fetchall() == [("cs_mock_test", "mock")]
        assert db.execute("PRAGMA foreign_key_check").fetchall() == []

    subprocess.run([*alembic, "downgrade", previous], check=True)
    with closing(sqlite3.connect(path)) as db:
        assert db.execute("SELECT session_id FROM recipe_checkout_orders").fetchall() == [
            ("cs_mock_test",)
        ]
        assert db.execute("SELECT order_id FROM recipe_checkout_grants").fetchall() == [
            ("order-1",)
        ]
        assert db.execute("PRAGMA foreign_key_check").fetchall() == []

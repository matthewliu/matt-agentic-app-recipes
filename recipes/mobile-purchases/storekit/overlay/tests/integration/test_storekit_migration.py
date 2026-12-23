"""The StoreKit migration adds its tables and leaves native sign-in alone, both ways."""

import sqlite3
import subprocess
import sys
from contextlib import closing

import pytest
from alembic.config import Config
from alembic.script import ScriptDirectory

from app.db.migrate import ALEMBIC_INI

TABLES = {"storekit_accounts", "storekit_lineages", "storekit_transactions"}


def _tables(db) -> set[str]:
    return {row[0] for row in db.execute("SELECT name FROM sqlite_master WHERE type = 'table'")}


def test_storekit_migration_round_trip_keeps_native_sessions(tmp_path, monkeypatch):
    path = tmp_path / "storekit.db"
    monkeypatch.setenv("DATABASE_URL", f"sqlite+aiosqlite:///{path}")
    alembic = [sys.executable, "-m", "alembic", "-c", str(ALEMBIC_INI)]
    revision = "storekit_purchases"
    scripts = ScriptDirectory.from_config(Config(str(ALEMBIC_INI)))
    parent = scripts.get_revision(revision).down_revision
    subprocess.run([*alembic, "upgrade", parent], check=True)
    with closing(sqlite3.connect(path)) as db, db:
        columns = "token_hash, actor, email, created_at, last_used_at, expires_at"
        fields = ("test@example.invalid", "2030-01-01", "2030-01-01", "2099-01-01")
        rows = [("hash", "google:1", *fields)]
        schema = db.execute("PRAGMA table_info(mobile_sessions)")
        if "subject_kind" in {column[1] for column in schema}:
            columns += ", subject_kind"
            rows = [
                ("hash", "google:1", *fields, "google"),
                ("hash2", "customer:test-account", *fields, "customer"),
            ]
        placeholders = ", ".join("?" for _ in rows[0])
        db.executemany(f"INSERT INTO mobile_sessions ({columns}) VALUES ({placeholders})", rows)
    session_query = f"SELECT {columns} FROM mobile_sessions ORDER BY token_hash"
    subprocess.run([*alembic, "upgrade", revision], check=True)
    with closing(sqlite3.connect(path)) as db, db:
        assert TABLES <= _tables(db)
        assert db.execute(session_query).fetchall() == rows
        db.execute("PRAGMA foreign_keys = ON")
        db.execute("""INSERT INTO storekit_accounts (id, owner_id, app_account_token)
                   VALUES ('a1', 'google:1', '00000000-0000-4000-8000-000000000001')""")
        with pytest.raises(sqlite3.IntegrityError):
            db.execute("""INSERT INTO storekit_accounts (id, owner_id, app_account_token)
                       VALUES ('a2', 'google:1', '00000000-0000-4000-8000-000000000002')""")
        with pytest.raises(sqlite3.IntegrityError):
            db.execute("""INSERT INTO storekit_lineages (original_transaction_id, account_id)
                       VALUES ('t1', 'missing')""")
    subprocess.run([*alembic, "downgrade", parent], check=True)
    with closing(sqlite3.connect(path)) as db:
        assert not TABLES & _tables(db)
        assert db.execute(session_query).fetchall() == rows

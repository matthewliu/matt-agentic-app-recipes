"""Add account deletion state, method proof on sessions, phone and Apple data.

Every new column on an existing table is nullable or has a server default, so a
0.7 process that still runs during the deploy can keep writing its rows.
"""

from alembic import op
import sqlalchemy as sa

revision = "recipe_customer_v3"
down_revision = "recipe_customer_v2"
branch_labels = None
depends_on = None

PHONE_INDEX = "uq_recipe_customer_identities_one_phone"


def upgrade():
    op.add_column(
        "recipe_customer_accounts",
        sa.Column("status", sa.String(16), nullable=False, server_default="active"),
    )
    op.add_column("recipe_customer_accounts", sa.Column("deletion_requested_at", sa.BigInteger()))
    op.add_column("recipe_customer_accounts", sa.Column("delete_after", sa.BigInteger()))
    op.add_column(
        "recipe_customer_accounts",
        sa.Column("legal_hold", sa.Boolean(), nullable=False, server_default=sa.false()),
    )
    # Batch mode: SQLite before 3.53 cannot change a column in place.
    with op.batch_alter_table("recipe_customer_identities") as batch:
        batch.alter_column("contact_email", existing_type=sa.String(320), nullable=True)
    op.add_column(
        "recipe_customer_identities",
        sa.Column("private_relay", sa.Boolean(), nullable=False, server_default=sa.false()),
    )
    op.create_index(
        PHONE_INDEX,
        "recipe_customer_identities",
        ["account_id"],
        unique=True,
        postgresql_where=sa.text("issuer = 'phone'"),
        sqlite_where=sa.text("issuer = 'phone'"),
    )
    op.add_column("recipe_customer_sessions", sa.Column("method", sa.String(16)))
    op.add_column(
        "recipe_customer_sessions",
        sa.Column("purpose", sa.String(16), nullable=False, server_default="session"),
    )
    op.add_column("recipe_customer_intents", sa.Column("phone", sa.String(16)))
    op.add_column("recipe_customer_intents", sa.Column("provider_ref", sa.String(64)))
    op.create_table(
        "recipe_customer_apple_tokens",
        sa.Column("subject", sa.String(255), primary_key=True),
        sa.Column("client_id", sa.String(255), primary_key=True),
        sa.Column(
            "account_id",
            sa.String(36),
            sa.ForeignKey("recipe_customer_accounts.id"),
            nullable=False,
        ),
        sa.Column("sealed_token", sa.Text(), nullable=False),
        sa.Column("updated_at", sa.BigInteger(), nullable=False),
    )
    op.create_index(
        "ix_recipe_customer_apple_tokens_account_id",
        "recipe_customer_apple_tokens",
        ["account_id"],
    )


def downgrade():
    # Version 0.7 knows no account status. It would sign a customer in to an account
    # that is waiting for deletion, and it cannot revoke an Apple token.
    blocked = op.get_bind().scalar(
        sa.text(
            "SELECT (SELECT count(*) FROM recipe_customer_accounts"
            " WHERE status <> 'active' OR legal_hold)"
            " + (SELECT count(*) FROM recipe_customer_identities WHERE contact_email IS NULL)"
            " + (SELECT count(*) FROM recipe_customer_apple_tokens)"
        )
    )
    if blocked:
        raise RuntimeError(
            "Accounts use deletion, a legal hold, a phone, or Apple. Read the recipe's Rollback."
        )
    op.drop_index(
        "ix_recipe_customer_apple_tokens_account_id", table_name="recipe_customer_apple_tokens"
    )
    op.drop_table("recipe_customer_apple_tokens")
    op.drop_column("recipe_customer_intents", "provider_ref")
    op.drop_column("recipe_customer_intents", "phone")
    # A restore row must not become a normal session for version 0.7.
    op.execute("DELETE FROM recipe_customer_sessions WHERE purpose <> 'session'")
    op.drop_column("recipe_customer_sessions", "purpose")
    op.drop_column("recipe_customer_sessions", "method")
    op.drop_index(PHONE_INDEX, table_name="recipe_customer_identities")
    op.drop_column("recipe_customer_identities", "private_relay")
    # Batch mode: SQLite before 3.53 cannot change a column in place.
    with op.batch_alter_table("recipe_customer_identities") as batch:
        batch.alter_column("contact_email", existing_type=sa.String(320), nullable=False)
    for column in ("legal_hold", "delete_after", "deletion_requested_at", "status"):
        op.drop_column("recipe_customer_accounts", column)

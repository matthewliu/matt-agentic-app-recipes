"""Add personal accounts without rewriting any host owner or credential subject."""

from alembic import op
import sqlalchemy as sa

revision = "recipe_customer_v1"
down_revision = "002"  # Adapt to the inspected host head; no Stripe dependency.
branch_labels = None
depends_on = None


def upgrade():
    op.create_table(
        "recipe_customer_accounts",
        sa.Column("id", sa.String(36), primary_key=True),
        sa.Column(
            "owner_id",
            sa.String(),
            sa.ForeignKey("user_profiles.user_id"),
            nullable=False,
            unique=True,
        ),
    )
    op.create_table(
        "recipe_customer_identities",
        sa.Column("issuer", sa.String(64), primary_key=True),
        sa.Column("subject", sa.String(320), primary_key=True),
        sa.Column(
            "account_id",
            sa.String(36),
            sa.ForeignKey("recipe_customer_accounts.id"),
            nullable=False,
        ),
        sa.Column("contact_email", sa.String(320), nullable=False),
    )
    op.create_index(
        "ix_recipe_customer_identities_account_id", "recipe_customer_identities", ["account_id"]
    )
    op.create_table(
        "recipe_customer_intents",
        sa.Column("id", sa.String(36), primary_key=True),
        sa.Column("kind", sa.String(16), nullable=False),
        sa.Column("purpose", sa.String(16), nullable=False),
        sa.Column("binding", sa.String(64), nullable=False),
        sa.Column("email", sa.String(320)),
        sa.Column("code_hash", sa.String(64)),
        sa.Column("account_id", sa.String(36), sa.ForeignKey("recipe_customer_accounts.id")),
        sa.Column("expires_at", sa.BigInteger(), nullable=False),
        sa.Column("attempts", sa.Integer(), nullable=False),
        sa.Column("consumed", sa.Boolean(), nullable=False),
    )
    op.create_table(
        "recipe_customer_sessions",
        sa.Column("token_hash", sa.String(64), primary_key=True),
        sa.Column(
            "account_id",
            sa.String(36),
            sa.ForeignKey("recipe_customer_accounts.id"),
            nullable=False,
        ),
        sa.Column("authenticated_at", sa.BigInteger(), nullable=False),
        sa.Column("expires_at", sa.BigInteger(), nullable=False),
        sa.Column("revoked", sa.Boolean(), nullable=False),
    )
    op.create_index(
        "ix_recipe_customer_sessions_account_id", "recipe_customer_sessions", ["account_id"]
    )
    op.create_table(
        "recipe_customer_rates",
        sa.Column("key", sa.String(64), primary_key=True),
        sa.Column("count", sa.Integer(), nullable=False),
        sa.Column("expires_at", sa.BigInteger(), nullable=False),
    )


def downgrade():
    op.drop_table("recipe_customer_rates")
    op.drop_index("ix_recipe_customer_sessions_account_id", table_name="recipe_customer_sessions")
    op.drop_table("recipe_customer_sessions")
    op.drop_table("recipe_customer_intents")
    op.drop_index(
        "ix_recipe_customer_identities_account_id", table_name="recipe_customer_identities"
    )
    op.drop_table("recipe_customer_identities")
    op.drop_table("recipe_customer_accounts")

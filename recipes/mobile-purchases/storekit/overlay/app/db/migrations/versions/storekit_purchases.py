"""StoreKit purchase accounts and verified transactions.

The tables bind to the Bootstrap person (the actor ID). The migration does not
touch Bootstrap's mobile sign-in tables, so no one is signed out.
"""

import sqlalchemy as sa
from alembic import op

revision = "storekit_purchases"
down_revision = "002"  # Adapt to the inspected host head before install.
branch_labels = None
depends_on = None


def upgrade():
    op.create_table(
        "storekit_accounts",
        sa.Column("id", sa.String(36), primary_key=True),
        sa.Column("owner_id", sa.String(300), nullable=False, unique=True),
        sa.Column("app_account_token", sa.String(36), nullable=False, unique=True),
        sa.Column("created_at", sa.DateTime(timezone=True),
                  server_default=sa.func.now(), nullable=False),
    )
    op.create_table(
        "storekit_lineages",
        sa.Column("original_transaction_id", sa.String(200), primary_key=True),
        sa.Column("account_id", sa.String(36), sa.ForeignKey("storekit_accounts.id"),
                  nullable=False),
    )
    op.create_index("ix_storekit_lineages_account_id", "storekit_lineages", ["account_id"])
    op.create_table(
        "storekit_transactions",
        sa.Column("transaction_id", sa.String(200), primary_key=True),
        sa.Column("original_transaction_id", sa.String(200),
                  sa.ForeignKey("storekit_lineages.original_transaction_id"), nullable=False),
        sa.Column("product_id", sa.String(200), nullable=False),
        sa.Column("feature_key", sa.String(200), nullable=False),
        sa.Column("environment", sa.String(32), nullable=False),
        sa.Column("signed_date", sa.BigInteger, nullable=False),
        sa.Column("expires_date", sa.BigInteger, nullable=False),
        sa.Column("revocation_date", sa.BigInteger),
    )
    op.create_index(
        "ix_storekit_transactions_original_transaction_id",
        "storekit_transactions", ["original_transaction_id"],
    )


def downgrade():
    # Rollback deletes the verified purchase history. Export it first if needed.
    op.drop_index("ix_storekit_transactions_original_transaction_id", "storekit_transactions")
    op.drop_table("storekit_transactions")
    op.drop_index("ix_storekit_lineages_account_id", "storekit_lineages")
    op.drop_table("storekit_lineages")
    op.drop_table("storekit_accounts")

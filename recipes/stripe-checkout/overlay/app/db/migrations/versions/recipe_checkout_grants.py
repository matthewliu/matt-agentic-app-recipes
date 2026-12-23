"""Add source-scoped synthetic grants; old summaries cannot reconstruct payment proofs."""

from alembic import op
import sqlalchemy as sa

revision = "recipe_checkout_grants_v2"
down_revision = "recipe_checkout_v1"
branch_labels = None
depends_on = None


def upgrade():
    # The earlier prototype retained only event hashes. Never invent source grants from summaries.
    if op.get_bind().scalar(sa.text("SELECT count(*) FROM recipe_checkout_orders")):
        raise RuntimeError(
            "Use a fresh synthetic fixture; old orders need verified source reconciliation"
        )
    op.create_table(
        "recipe_checkout_accounts",
        sa.Column(
            "owner_id", sa.String(), sa.ForeignKey("user_profiles.user_id"), primary_key=True
        ),
        sa.Column("account_id", sa.String(300), nullable=False, unique=True),
    )
    op.create_table(
        "recipe_checkout_grants",
        sa.Column("provider", sa.String(32), primary_key=True),
        sa.Column("source_id", sa.String(100), primary_key=True),
        sa.Column("account_id", sa.String(300), nullable=False),
        sa.Column("owner_id", sa.String(), sa.ForeignKey("user_profiles.user_id"), nullable=False),
        sa.Column(
            "order_id", sa.String(36), sa.ForeignKey("recipe_checkout_orders.id"), nullable=False
        ),
        sa.Column("feature_key", sa.String(80), nullable=False),
        sa.Column("payment_id", sa.String(100), nullable=False, unique=True),
        sa.Column("amount", sa.Integer(), nullable=False),
        sa.Column("currency", sa.String(3), nullable=False),
        sa.Column("valid_until", sa.BigInteger()),
        sa.Column("revoked_at", sa.BigInteger()),
    )
    op.create_index(
        "ix_recipe_checkout_grants_account_id", "recipe_checkout_grants", ["account_id"]
    )


def downgrade():
    op.drop_index("ix_recipe_checkout_grants_account_id", table_name="recipe_checkout_grants")
    op.drop_table("recipe_checkout_grants")
    op.drop_table("recipe_checkout_accounts")

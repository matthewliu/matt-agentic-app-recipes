"""Mock checkout ledger. Set down_revision to the inspected host head before install."""

from alembic import op
import sqlalchemy as sa

revision = "recipe_checkout_v1"
down_revision = "002"
branch_labels = None
depends_on = None


def upgrade():
    op.create_table(
        "recipe_checkout_orders",
        sa.Column("id", sa.String(36), primary_key=True),
        sa.Column(
            "account_id", sa.String(), sa.ForeignKey("user_profiles.user_id"), nullable=False
        ),
        sa.Column("request_key", sa.String(80), nullable=False),
        sa.Column("item_key", sa.String(80), nullable=False),
        sa.Column("price_id", sa.String(100), nullable=False),
        sa.Column("mode", sa.String(16), nullable=False),
        sa.Column("amount", sa.Integer(), nullable=False),
        sa.Column("currency", sa.String(3), nullable=False),
        sa.Column("entitlement", sa.String(80), nullable=False),
        sa.Column("session_id", sa.String(100), nullable=False, unique=True),
        sa.Column("customer_id", sa.String(100)),
        sa.Column("subscription_id", sa.String(100), unique=True),
        sa.Column("paid", sa.Boolean(), nullable=False),
        sa.Column("paid_until", sa.BigInteger(), nullable=False),
        sa.Column("subscription_status", sa.String(32), nullable=False),
        sa.Column("status_at", sa.BigInteger(), nullable=False),
        sa.UniqueConstraint("account_id", "request_key"),
    )
    op.create_index(
        "ix_recipe_checkout_orders_account_id", "recipe_checkout_orders", ["account_id"]
    )
    op.create_table(
        "recipe_checkout_events",
        sa.Column("event_id", sa.String(100), primary_key=True),
        sa.Column("digest", sa.String(64), nullable=False),
        sa.Column("outcome", sa.String(32), nullable=False),
    )


def downgrade():
    op.drop_table("recipe_checkout_events")
    op.drop_index("ix_recipe_checkout_orders_account_id", table_name="recipe_checkout_orders")
    op.drop_table("recipe_checkout_orders")

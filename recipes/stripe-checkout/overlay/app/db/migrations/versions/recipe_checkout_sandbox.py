"""Persist sandbox create reservations without changing existing paid account bindings."""

from alembic import op
import sqlalchemy as sa

revision = "recipe_checkout_sandbox_v3"
down_revision = "recipe_checkout_grants_v2"
branch_labels = None
depends_on = None


def upgrade():
    # SQLite on older systems cannot alter a column's nullability directly.
    with op.batch_alter_table("recipe_checkout_orders") as orders:
        orders.alter_column("session_id", existing_type=sa.String(100), nullable=True)
        orders.add_column(
            sa.Column("provider_mode", sa.String(32), nullable=False, server_default="mock")
        )
        orders.add_column(sa.Column("create_started_at", sa.BigInteger()))
        for name in ("checkout_url", "success_url", "cancel_url"):
            orders.add_column(sa.Column(name, sa.String(2048)))


def downgrade():
    if op.get_bind().scalar(
        sa.text("SELECT count(*) FROM recipe_checkout_orders WHERE provider_mode != 'mock'")
    ):
        raise RuntimeError("Retain sandbox orders and receipts; reconcile before removal")
    with op.batch_alter_table("recipe_checkout_orders") as orders:
        for name in (
            "cancel_url", "success_url", "checkout_url", "create_started_at", "provider_mode"
        ):
            orders.drop_column(name)
        orders.alter_column("session_id", existing_type=sa.String(100), nullable=False)

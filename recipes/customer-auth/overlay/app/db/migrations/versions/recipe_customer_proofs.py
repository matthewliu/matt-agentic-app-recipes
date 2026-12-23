"""Add per-link owner proof and committed registration receipts."""

from alembic import op
import sqlalchemy as sa

revision = "recipe_customer_v2"
down_revision = "recipe_customer_v1"
branch_labels = None
depends_on = None


def upgrade():
    op.add_column("recipe_customer_intents", sa.Column("step_up_hash", sa.String(64)))
    op.add_column("recipe_customer_intents", sa.Column("step_up_contact", sa.String(320)))
    op.add_column("recipe_customer_intents", sa.Column("step_up_verified_at", sa.BigInteger()))
    op.create_table(
        "recipe_customer_registrations",
        sa.Column("event_id", sa.String(36), primary_key=True),
        sa.Column(
            "account_id",
            sa.String(36),
            sa.ForeignKey("recipe_customer_accounts.id"),
            nullable=False,
            unique=True,
        ),
        sa.Column("verified_at", sa.BigInteger(), nullable=False),
        sa.Column("recipient_ref", sa.String(36), nullable=False, unique=True),
        sa.Column("recipient_email", sa.String(320), nullable=False),
    )


def downgrade():
    op.drop_table("recipe_customer_registrations")
    for column in ("step_up_verified_at", "step_up_contact", "step_up_hash"):
        op.drop_column("recipe_customer_intents", column)

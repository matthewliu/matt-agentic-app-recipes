"""Lifecycle email state. Set down_revision to the inspected host head before install."""

from alembic import op
import sqlalchemy as sa

revision = "recipe_lifecycle_email_v1"
down_revision = "002"  # Adapt to the inspected host head. No other recipe is needed.
branch_labels = None
depends_on = None


def upgrade():
    op.create_table(
        "recipe_lifecycle_signups",
        sa.Column("event_id", sa.String(36), primary_key=True),
        sa.Column("account_id", sa.String(36), nullable=False, unique=True),
        sa.Column("recipient_ref", sa.String(36), nullable=False, unique=True),
        sa.Column("recipient_email", sa.String(320), nullable=False),
        sa.Column("verified_at", sa.BigInteger(), nullable=False),
        sa.Column("recorded_at", sa.BigInteger(), nullable=False),
    )
    op.create_index(
        "ix_recipe_lifecycle_signups_verified_at", "recipe_lifecycle_signups", ["verified_at"]
    )
    op.create_table(
        "recipe_lifecycle_signup_rejections",
        sa.Column("event_id", sa.String(36), primary_key=True),
        sa.Column("reason", sa.String(32), nullable=False),
        sa.Column("rejected_at", sa.BigInteger(), nullable=False),
    )
    op.create_table(
        "recipe_lifecycle_enrollments",
        sa.Column("id", sa.String(36), primary_key=True),
        sa.Column("campaign_id", sa.String(64), nullable=False),
        sa.Column(
            "signup_event_id",
            sa.String(36),
            sa.ForeignKey("recipe_lifecycle_signups.event_id"),
            nullable=False,
        ),
        sa.Column("account_id", sa.String(36), nullable=False),
        sa.Column("recipient_ref", sa.String(36), nullable=False),
        sa.Column("state", sa.String(16), nullable=False),
        sa.Column("signed_up_at", sa.BigInteger(), nullable=False),
        sa.Column("created_at", sa.BigInteger(), nullable=False),
        sa.Column("started_at", sa.BigInteger()),
        sa.Column("ended_at", sa.BigInteger()),
        sa.UniqueConstraint("campaign_id", "signup_event_id"),
    )
    op.create_index(
        "ix_recipe_lifecycle_enrollments_account_id", "recipe_lifecycle_enrollments", ["account_id"]
    )
    op.create_index(
        "ix_recipe_lifecycle_enrollments_recipient_ref",
        "recipe_lifecycle_enrollments",
        ["recipient_ref"],
    )
    op.create_index(
        "ix_recipe_lifecycle_enrollments_state", "recipe_lifecycle_enrollments", ["state"]
    )
    op.create_table(
        "recipe_lifecycle_sends",
        sa.Column("id", sa.String(36), primary_key=True),
        sa.Column(
            "enrollment_id",
            sa.String(36),
            sa.ForeignKey("recipe_lifecycle_enrollments.id"),
            nullable=False,
        ),
        sa.Column("step_key", sa.String(32), nullable=False),
        sa.Column("idempotency_key", sa.String(200), nullable=False, unique=True),
        sa.Column("due_at", sa.BigInteger(), nullable=False),
        sa.Column("available_at", sa.BigInteger(), nullable=False),
        sa.Column("status", sa.String(16), nullable=False),
        sa.Column("attempts", sa.Integer(), nullable=False),
        sa.Column("claim_token", sa.String(36)),
        sa.Column("first_attempt_at", sa.BigInteger()),
        sa.Column("dispatched_at", sa.BigInteger()),
        sa.Column("payload_sha256", sa.String(64)),
        sa.Column("sent_at", sa.BigInteger()),
        sa.Column("provider_message_id", sa.String(256)),
        sa.Column("last_error", sa.String(64)),
        sa.UniqueConstraint("enrollment_id", "step_key"),
    )
    op.create_index(
        "ix_recipe_lifecycle_sends_enrollment_id", "recipe_lifecycle_sends", ["enrollment_id"]
    )
    op.create_index(
        "ix_recipe_lifecycle_sends_available_at", "recipe_lifecycle_sends", ["available_at"]
    )
    op.create_index("ix_recipe_lifecycle_sends_status", "recipe_lifecycle_sends", ["status"])
    op.create_table(
        "recipe_lifecycle_consents",
        sa.Column("id", sa.String(36), primary_key=True),
        sa.Column("account_id", sa.String(36), nullable=False),
        sa.Column("recipient_ref", sa.String(36), nullable=False),
        sa.Column("topic", sa.String(64), nullable=False),
        sa.Column("action", sa.String(16), nullable=False),
        sa.Column("policy_version", sa.String(64)),
        sa.Column("source", sa.String(32), nullable=False),
        sa.Column("created_at", sa.BigInteger(), nullable=False),
    )
    op.create_index(
        "ix_recipe_lifecycle_consents_account_id", "recipe_lifecycle_consents", ["account_id"]
    )
    op.create_index(
        "ix_recipe_lifecycle_consents_recipient_ref",
        "recipe_lifecycle_consents",
        ["recipient_ref"],
    )
    op.create_table(
        "recipe_lifecycle_audience",
        sa.Column("recipient_ref", sa.String(36), primary_key=True),
        sa.Column("topic", sa.String(64), primary_key=True),
        sa.Column("account_id", sa.String(36), nullable=False),
        sa.Column("consent", sa.String(16), nullable=False),
        sa.Column("changed_at", sa.BigInteger(), nullable=False),
        sa.Column("policy_version", sa.String(64)),
        sa.Column("evidence_id", sa.String(36), nullable=False),
    )
    op.create_index(
        "ix_recipe_lifecycle_audience_account_id", "recipe_lifecycle_audience", ["account_id"]
    )
    op.create_table(
        "recipe_lifecycle_suppressions",
        sa.Column("address_hash", sa.String(64), primary_key=True),
        sa.Column("topic", sa.String(64), primary_key=True),
        sa.Column("reason", sa.String(16), nullable=False),
        sa.Column("created_at", sa.BigInteger(), nullable=False),
    )


def downgrade():
    # Consent records and suppressions are evidence. Export them before a downgrade.
    op.drop_table("recipe_lifecycle_suppressions")
    op.drop_table("recipe_lifecycle_audience")
    op.drop_table("recipe_lifecycle_consents")
    op.drop_table("recipe_lifecycle_sends")
    op.drop_table("recipe_lifecycle_enrollments")
    op.drop_table("recipe_lifecycle_signup_rejections")
    op.drop_table("recipe_lifecycle_signups")

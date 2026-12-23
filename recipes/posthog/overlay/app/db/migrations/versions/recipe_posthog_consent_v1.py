"""Add account-specific consent for PostHog replay."""

import sqlalchemy as sa
from alembic import op

revision = "recipe_posthog_consent_v1"
down_revision = "002"  # Chain to the app current migration head when installing.
branch_labels = None
depends_on = None


def upgrade():
    op.create_table(
        "recipe_posthog_replay_consent",
        sa.Column("owner_id", sa.String(), primary_key=True),
        sa.Column("allowed", sa.Boolean(), nullable=False),
        sa.Column("revision", sa.Integer(), nullable=False),
        sa.Column(
            "updated_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False,
        ),
        sa.ForeignKeyConstraint(["owner_id"], ["user_profiles.user_id"], ondelete="CASCADE"),
    )


def downgrade():
    op.drop_table("recipe_posthog_replay_consent")

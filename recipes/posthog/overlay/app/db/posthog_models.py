"""Customer replay permission, separate from other account settings."""

from datetime import datetime

from sqlalchemy import Boolean, DateTime, ForeignKey, func
from sqlalchemy.orm import Mapped, mapped_column

from app.db.models import Base


class ReplayConsent(Base):
    __tablename__ = "recipe_posthog_replay_consent"

    owner_id: Mapped[str] = mapped_column(
        ForeignKey("user_profiles.user_id", ondelete="CASCADE"), primary_key=True,
    )
    allowed: Mapped[bool] = mapped_column(Boolean)
    revision: Mapped[int]
    updated_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())

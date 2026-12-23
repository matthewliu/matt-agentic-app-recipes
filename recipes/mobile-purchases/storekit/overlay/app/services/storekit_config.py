"""Load Xcode test policy from the app's TOML settings."""

from typing import ClassVar

from pydantic import BaseModel, ConfigDict, Field

from app.config import FileConfigSettings


class StoreKitOffer(BaseModel):
    model_config = ConfigDict(extra="forbid")
    offer_id: str = Field(min_length=1, max_length=200)
    product_id: str = Field(min_length=1, max_length=200)
    feature_key: str = Field(min_length=1, max_length=200)


class StoreKitSettings(FileConfigSettings):
    """Public verification policy from [storekit]. No environment fields."""

    config_section: ClassVar[str] = "storekit"
    bundle_id: str = Field(default="", max_length=200)
    offers: list[StoreKitOffer] = Field(default_factory=list, max_length=1)
    allowed_environments: list[str] = Field(default_factory=list)
    xcode_certificate: str = ""
    clock_skew_seconds: int = Field(default=60, ge=0, le=300)

    @property
    def enabled(self) -> bool:
        return bool(self.bundle_id and self.offers and self.allowed_environments == ["Xcode"])


storekit_settings = StoreKitSettings()

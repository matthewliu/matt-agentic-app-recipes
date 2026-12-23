"""Optional PostHog capture and authenticated client configuration."""

from dataclasses import dataclass, field
from functools import cache
import hashlib
import logging
from typing import Annotated, ClassVar, Literal

import httpx
from fastapi import APIRouter, Depends, HTTPException, Request, Response
from pydantic import BaseModel, ConfigDict, Field, StrictBool, ValidationInfo, field_validator
from sqlalchemy import case, func, select, update
from sqlalchemy.dialects.postgresql import insert as pg_insert
from sqlalchemy.dialects.sqlite import insert as sqlite_insert
from sqlalchemy.ext.asyncio import AsyncSession

from app.analytics import Sender, policy
from app.auth import middleware as auth
from app.auth.mobile import is_native_authorization
from app.config import FileConfigSettings
from app.db.engine import get_db
from app.db.posthog_models import ReplayConsent
from app.telemetry import ProductEvent, current_actor_email, get_request_context


ReplayPath = Annotated[str, Field(max_length=200, pattern=r"^(?:/|(?:/[a-z0-9][a-z0-9-]*)+)$")]
TesterEmail = Annotated[str, Field(max_length=254, pattern=r"^[^\s@]+@[^\s@]+$")]
DEFAULT_REPLAY_PATHS = ("/home", "/dashboard", "/feed", "/market", "/pricing", "/")
PROTECTED_PATH_SEGMENTS = frozenset({
    "login", "sign-in", "signin", "sign-up", "signup", "auth", "oauth",
    "settings",
    "payment", "payments", "billing", "checkout", "contact", "contacts", "contact-picker",
})


class PostHogConfig(FileConfigSettings):
    config_section: ClassVar[str] = "posthog"
    # This project token is public. Personal and secret API keys are refused.
    project_token: str = Field("", pattern=r"^(?:phc_[a-zA-Z0-9]+)?$")
    host: Literal["https://us.i.posthog.com", "https://eu.i.posthog.com"] = "https://us.i.posthog.com"
    replay_enabled: bool = False
    send_person_email: bool = False
    native_replay_enabled: bool = False
    native_replay_paths: tuple[ReplayPath, ...] = DEFAULT_REPLAY_PATHS
    native_replay_consented_emails: tuple[TesterEmail, ...] = ()
    customer_replay_enabled: bool = False
    customer_web_replay_paths: tuple[ReplayPath, ...] = ("/home",)
    customer_native_replay_paths: tuple[ReplayPath, ...] = ()

    @field_validator(
        "native_replay_paths", "customer_web_replay_paths", "customer_native_replay_paths",
    )
    @classmethod
    def protect_sensitive_paths(
        cls, paths: tuple[str, ...], info: ValidationInfo,
    ) -> tuple[str, ...]:
        if info.field_name == "native_replay_paths":
            blocked = any(PROTECTED_PATH_SEGMENTS.intersection(path.split("/")) for path in paths)
        else:
            protected = PROTECTED_PATH_SEGMENTS | {"account", "accounts", "chat"}
            blocked = any(
                f"-{word}-" in f"-{segment}-"
                for path in paths
                for segment in path.split("/")
                for word in protected
            )
        if blocked:
            raise ValueError("Sensitive routes cannot be recorded")
        return paths


router = APIRouter(prefix="/analytics/posthog", include_in_schema=False)
logger = logging.getLogger(__name__)


@cache
def _load_settings() -> PostHogConfig | None:
    try:
        return PostHogConfig()
    except ValueError:
        logger.warning("PostHog settings are invalid. PostHog delivery is disabled.")
        return None


def _active_settings() -> PostHogConfig | None:
    return _load_settings() if policy.provider == "posthog" else None


@dataclass(frozen=True, slots=True)
class PostHogEvent(ProductEvent):
    email: str = field(repr=False)


def prepare_event(event: ProductEvent) -> ProductEvent:
    """Read the verified email before the request context is cleared."""
    settings = _active_settings()
    if (
        settings is not None
        and settings.send_person_email
        and event.context.subject_kind == "google"
    ):
        email = current_actor_email()
        if email:
            return PostHogEvent(event.name, event.timestamp, event.context, email)
    return event


def make_sender(client: httpx.AsyncClient) -> Sender | None:
    settings = _active_settings()
    if settings is None or not settings.project_token:
        return None
    endpoint = settings.host + "/i/v0/e/"
    project_token = settings.project_token

    async def send(event: ProductEvent) -> None:
        if event.context.user_id is None:
            return
        person_properties = {}
        if (
            settings.send_person_email
            and event.context.subject_kind == "google"
            and isinstance(event, PostHogEvent)
        ):
            person_properties["$set"] = {"email": event.email}
        response = await client.post(
            endpoint,
            json={
                "api_key": project_token,
                "event": event.name,
                "distinct_id": event.context.user_id,
                "timestamp": event.timestamp.isoformat(),
                "properties": {
                    "request_id": event.context.request_id,
                    "caller_kind": event.context.caller_kind,
                    "$geoip_disable": True,
                    **person_properties,
                },
            },
        )
        response.raise_for_status()

    return send


class BrowserConfig(BaseModel):
    project_token: str
    host: str
    user_id: str | None
    replay_enabled: bool
    customer_replay_paths: tuple[str, ...]
    replay_revision: int | None


def _privacy_opt_out(request: Request) -> bool:
    return request.headers.get("sec-gpc") == "1" or request.headers.get("dnt") == "1"


async def _replay_revision(db: AsyncSession, owner_id: str) -> int | None:
    return await db.scalar(select(ReplayConsent.revision).where(
        ReplayConsent.owner_id == owner_id, ReplayConsent.allowed.is_(True),
    ))

@router.get("/config")
async def browser_config(
    request: Request, response: Response, db: Annotated[AsyncSession, Depends(get_db)],
) -> BrowserConfig | None:
    response.headers["Cache-Control"] = "private, no-store"
    response.headers["Vary"] = "Cookie"
    if _privacy_opt_out(request):
        return None
    settings = _active_settings()
    if settings is None or not settings.project_token:
        return None
    if "authorization" in request.headers:
        return None
    user_id = None
    # Customer-auth sets a flow nonce and CSRF token before sign-in.
    signed_out = request.session.keys() <= {auth.SESSION_CSRF, "customer_flow"}
    customer_replay_paths = ()
    replay_revision = None
    if not signed_out:
        try:
            claims = await auth.validate_token(request, db)
        except HTTPException:
            return None
        context = get_request_context()
        if context is None or context.user_id is None or context.subject_kind is None:
            return None
        user_id = context.user_id
        if context.subject_kind == "customer" and settings.customer_replay_enabled:
            replay_revision = await _replay_revision(db, claims["sub"])
            if replay_revision is not None:
                customer_replay_paths = settings.customer_web_replay_paths
    return BrowserConfig(
        project_token=settings.project_token,
        host=settings.host,
        user_id=user_id,
        replay_enabled=settings.replay_enabled and signed_out,
        customer_replay_paths=customer_replay_paths,
        replay_revision=replay_revision,
    )


class NativeConfig(BaseModel):
    project_token: str
    host: str
    user_id: str
    account_binding: str
    screen_paths: tuple[str, ...]
    replay_paths: tuple[str, ...]
    replay_revision: int | None


@router.get("/mobile-config")
async def native_config(
    request: Request,
    response: Response,
    claims: Annotated[dict, Depends(auth.validate_token)],
    db: Annotated[AsyncSession, Depends(get_db)],
) -> NativeConfig | None:
    response.headers["Cache-Control"] = "private, no-store"
    if not is_native_authorization(request.headers.get("authorization", "")):
        raise HTTPException(403, "native_session_required")
    if _privacy_opt_out(request):
        return None
    settings = _active_settings()
    if settings is None or not settings.project_token:
        return None
    context = get_request_context()
    if context is None or context.subject_kind is None or context.user_id is None:
        return None
    replay_paths = ()
    replay_revision = None
    if settings.native_replay_enabled and context.subject_kind == "google":
        verified_email = claims["email"].casefold()
        if any(
            email.casefold() == verified_email for email in settings.native_replay_consented_emails
        ):
            replay_paths = settings.native_replay_paths
    elif (
        settings.customer_replay_enabled
        and settings.native_replay_enabled
        and settings.customer_native_replay_paths
        and context.subject_kind == "customer"
    ):
        replay_revision = await _replay_revision(db, claims["sub"])
        if replay_revision is not None:
            replay_paths = settings.customer_native_replay_paths
    screen_paths = settings.native_replay_paths
    if context.subject_kind == "customer":
        screen_paths = tuple(dict.fromkeys((*screen_paths, *settings.customer_native_replay_paths)))
    # The client matches this grant to its current account before using it.
    # The binding stays between the app and its API.
    account_binding = hashlib.sha256(
        f"{context.user_id}\0{context.subject_kind}\0{claims['sub']}".encode()
    ).hexdigest()
    return NativeConfig(
        project_token=settings.project_token,
        host=settings.host,
        user_id=context.user_id,
        account_binding=account_binding,
        screen_paths=screen_paths,
        replay_paths=replay_paths,
        replay_revision=replay_revision,
    )


class ReplayChoice(BaseModel):
    model_config = ConfigDict(extra="forbid")

    allowed: StrictBool
    revision: Annotated[int, Field(strict=True, ge=0, le=2_147_483_647)] | None = None


class ReplayPreference(BaseModel):
    allowed: bool
    revision: int


def _customer_owner(request: Request, claims: dict) -> str:
    context = get_request_context()
    if context is None or context.subject_kind != "customer" or claims["auth_method"] != "customer":
        raise HTTPException(403, "customer_session_required")
    if "authorization" in request.headers and not is_native_authorization(
        request.headers["authorization"],
    ):
        raise HTTPException(403, "customer_session_required")
    return claims["sub"]


@router.get("/replay-consent")
async def get_replay_consent(
    request: Request,
    response: Response,
    claims: Annotated[dict, Depends(auth.validate_token)],
    db: Annotated[AsyncSession, Depends(get_db)],
) -> ReplayPreference:
    response.headers["Cache-Control"] = "private, no-store"
    owner = _customer_owner(request, claims)
    row = await db.get(ReplayConsent, owner)
    if row is None:
        return ReplayPreference(allowed=False, revision=0)
    return ReplayPreference(allowed=row.allowed, revision=row.revision)


@router.put("/replay-consent")
async def set_replay_consent(
    request: Request,
    response: Response,
    preference: ReplayChoice,
    claims: Annotated[dict, Depends(auth.validate_token)],
    db: Annotated[AsyncSession, Depends(get_db)],
) -> ReplayPreference:
    response.headers["Cache-Control"] = "private, no-store"
    owner = _customer_owner(request, claims)
    if preference.allowed:
        if preference.revision is None:
            raise HTTPException(422, "consent_revision_required")
        settings = _active_settings()
        if _privacy_opt_out(request) or not (
            settings and settings.project_token and settings.customer_replay_enabled
        ):
            raise HTTPException(409, "customer_replay_unavailable")
    values = {
        "allowed": preference.allowed,
        "updated_at": case(
            (ReplayConsent.allowed != preference.allowed, func.now()),
            else_=ReplayConsent.updated_at,
        ),
        "revision": ReplayConsent.revision + 1,
    }
    if preference.allowed and preference.revision != 0:
        statement = update(ReplayConsent).where(
            ReplayConsent.owner_id == owner, ReplayConsent.revision == preference.revision,
        ).values(**values)
    else:
        # Even a withdrawal from the default off state fences earlier opt-ins.
        insert = sqlite_insert if db.get_bind().dialect.name == "sqlite" else pg_insert
        statement = insert(ReplayConsent).values(
            owner_id=owner, allowed=preference.allowed, revision=1,
        ).on_conflict_do_update(
            index_elements=[ReplayConsent.owner_id],
            set_=values,
            where=ReplayConsent.revision == 0 if preference.allowed else None,
        )
    result = await db.execute(statement.returning(ReplayConsent.revision))
    revision = result.scalar_one_or_none()
    if revision is None:
        raise HTTPException(409, "consent_changed")
    await db.commit()
    return ReplayPreference(allowed=preference.allowed, revision=revision)

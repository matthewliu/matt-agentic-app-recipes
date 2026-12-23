"""AI endpoints for a person in the browser or the phone app; absent from OpenAPI/MCP discovery."""

from contextlib import aclosing
from functools import lru_cache

from fastapi import APIRouter, Depends, HTTPException, Request
from pydantic import ValidationError
from starlette.responses import StreamingResponse

from app.auth.middleware import require_configured, session_claims, validate_token
from app.db.engine import AsyncSessionLocal
from app.services.recipe_ai import AIRuntime, AISettings, ChatRequest, LimitError

try:
    from app.auth.mobile import is_native_authorization
except ImportError:
    # A Vite host has no Expo native sign-in. A Vite app that installed the removed expo-shell
    # recipe has its own `app.auth.mobile` without this function. Then every Authorization header
    # is refused.
    is_native_authorization = None

router = APIRouter(prefix="/api/ai", include_in_schema=False)


async def browser_user(request: Request) -> str:
    authorization = request.headers.get("authorization")
    if authorization is not None:
        # Only the phone app's `mbl1.` credential passes. The host checks it, and refuses it
        # unless the host lists this handler in NATIVE_APP_OPERATIONS (app/auth/mobile.py).
        # Every other Authorization header, including CLI and MCP agent keys, stays refused.
        if is_native_authorization is None or not is_native_authorization(authorization):
            raise HTTPException(403, "browser_session_required")
        # A short-lived database session, so a long reply stream holds no connection.
        async with AsyncSessionLocal() as db:
            claims = await validate_token(request, db)
        return claims["sub"]
    # The host adapter validates its current browser session and CSRF, then
    # returns the owner used by the host API. Keep bearer handling outside it.
    resolver = getattr(request.app.state, "recipe_ai_browser_owner", None)
    if resolver is not None:
        owner = await resolver(request)
        if not isinstance(owner, str) or not owner.strip():
            raise HTTPException(401, "browser_session_required")
        return owner
    require_configured()
    return session_claims(request, check_csrf=True)["sub"]


@lru_cache(maxsize=1)
def runtime() -> AIRuntime:
    return AIRuntime(AISettings())


async def bounded_body(request: Request) -> ChatRequest:
    if request.headers.get("content-type", "").split(";")[0] != "application/json":
        raise HTTPException(415, "json_required")
    body = bytearray()
    async for chunk in request.stream():
        if len(body) + len(chunk) > 98304:
            raise HTTPException(413, "request_too_large")
        body.extend(chunk)
    try:
        return ChatRequest.model_validate_json(body)
    except ValidationError:
        # Pydantic's default response can echo the submitted text.
        raise HTTPException(422, "invalid_chat_request") from None


class LeasedStream(StreamingResponse):
    """Release even if disconnected before the iterator's first step."""

    def __init__(self, content, limiter, user):
        super().__init__(
            content,
            media_type="application/x-ndjson",
            headers={
                "Cache-Control": "no-store",
                "X-Accel-Buffering": "no",
                "X-Content-Type-Options": "nosniff",
            },
        )
        self.limiter = limiter
        self.user = user

    async def __call__(self, scope, receive, send):
        try:
            await super().__call__(scope, receive, send)
        finally:
            # On ASGI 2.4 send failures Starlette may leave the iterator open.
            try:
                await self.body_iterator.aclose()
            finally:
                self.limiter.release(self.user)


@router.post("/chat")
async def chat(request: Request, user: str = Depends(browser_user)):
    body = await bounded_body(request)
    try:
        service = runtime()
    except (ValidationError, ValueError):
        raise HTTPException(503, "ai_not_configured") from None
    try:
        service.limiter.acquire(user)
    except LimitError as exc:
        raise HTTPException(429, str(exc), headers={"Retry-After": "60"}) from None

    async def events():
        async with aclosing(service.events(body.messages)) as stream:
            async for event in stream:
                yield event

    return LeasedStream(events(), service.limiter, user)

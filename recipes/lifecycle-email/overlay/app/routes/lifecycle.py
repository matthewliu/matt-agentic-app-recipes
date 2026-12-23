"""Lifecycle email routes: account status and opt-in, unsubscribe, operator summary.

The host builds the router with `create_lifecycle_router` and sets
`app.state.lifecycle_runtime` at startup, also when sending is off, so that
unsubscribe links keep working.

Security boundaries:
- Account routes take the account ID only from the host's `account_id`
  dependency, never from the request. That dependency must check the session,
  and the CSRF token on writes.
- Unsubscribe is public by design (RFC 8058 one-click). The HMAC token is its
  only proof, and it can only stop mail. A GET never changes anything, because
  mail scanners open links.
- The operator summary exists only when the host passes an `operator`
  dependency. Addresses in it are masked.
"""

import html
from collections.abc import Callable
from urllib.parse import parse_qs

from fastapi import APIRouter, Depends, HTTPException, Query, Request, Response
from fastapi.responses import HTMLResponse
from sqlalchemy.ext.asyncio import AsyncSession

from app.db.engine import get_db
from app.models.lifecycle import (
    LifecycleConsentRequest,
    LifecycleStatusResponse,
    LifecycleSummaryResponse,
    LifecycleUnsubscribeCheck,
    LifecycleUnsubscribeResponse,
)
from app.services import lifecycle_sequence as sequence
from app.services.lifecycle_sequence import (
    UNSUBSCRIBE_API_PATH,
    UNSUBSCRIBE_PAGE_PATH,
    LifecycleRuntime,
)
from app.services.lifecycle_unsubscribe import MAX_TOKEN_LENGTH, UnsubscribeTarget, check_token

_TOKEN_QUERY = Query("", alias="t", max_length=MAX_TOKEN_LENGTH)
_MAX_FORM_BYTES = 1024
_PAGE_CSP = (
    "default-src 'none'; style-src 'unsafe-inline'; form-action 'self'; frame-ancestors 'none'"
)


def private(response: Response) -> None:
    response.headers["Cache-Control"] = "no-store"
    response.headers["Referrer-Policy"] = "no-referrer"


def lifecycle_runtime(request: Request) -> LifecycleRuntime:
    runtime = getattr(request.app.state, "lifecycle_runtime", None)
    if not isinstance(runtime, LifecycleRuntime):
        raise HTTPException(503, "lifecycle_disabled")
    return runtime


async def _unsubscribe(
    db: AsyncSession, runtime: LifecycleRuntime, token: str
) -> UnsubscribeTarget | None:
    target = check_token(runtime.unsubscribe_key, token)
    if target is None or not await sequence.unsubscribe(db, runtime, target):
        await db.rollback()
        return None
    await db.commit()
    return target


def _page(title: str, body: str, *, status_code: int = 200) -> HTMLResponse:
    document = (
        "<!doctype html><html lang=\"en\"><head><meta charset=\"utf-8\">"
        "<meta name=\"viewport\" content=\"width=device-width, initial-scale=1\">"
        f"<title>{html.escape(title)}</title>"
        "<style>body{font-family:system-ui,sans-serif;max-width:32rem;margin:4rem auto;"
        "padding:0 1rem;line-height:1.5}button{font:inherit;padding:.5rem 1rem}</style>"
        f"</head><body><main><h1>{html.escape(title)}</h1>{body}</main></body></html>"
    )
    response = HTMLResponse(document, status_code=status_code)
    private(response)
    response.headers["Content-Security-Policy"] = _PAGE_CSP
    response.headers["X-Frame-Options"] = "DENY"
    return response


_INVALID_LINK = (
    "<p>This unsubscribe link is not valid. Sign in to change your email choices.</p>"
)


def create_lifecycle_router(
    *,
    account_id: Callable,
    operator: Callable | None = None,
    unsubscribe_page: bool = True,
) -> APIRouter:
    """Build the lifecycle routes.

    `account_id`: a FastAPI dependency that returns the signed-in account ID or
    raises 401. It must check the CSRF token on POST.
    `operator`: a FastAPI dependency that raises 403 for anyone but an operator.
    Without it, the summary route is not added.
    `unsubscribe_page`: add a no-JavaScript page at `/lifecycle/unsubscribe`.
    Set it to False when the host frontend serves that path.
    """
    router = APIRouter(tags=["lifecycle"])

    @router.get(
        "/api/lifecycle/me", response_model=LifecycleStatusResponse, include_in_schema=False
    )
    async def my_status(
        response: Response,
        account: str = Depends(account_id),
        runtime: LifecycleRuntime = Depends(lifecycle_runtime),
        db: AsyncSession = Depends(get_db),
    ):
        private(response)
        # Copies a signup that the runner has not read yet. Only bookkeeping.
        await sequence.find_signup(db, runtime, account)
        await db.commit()
        return await sequence.account_status(
            db, runtime.settings, account, enabled=runtime.sending, now=runtime.now()
        )

    @router.post(
        "/api/lifecycle/consent", response_model=LifecycleStatusResponse, include_in_schema=False
    )
    async def set_consent(
        data: LifecycleConsentRequest,
        response: Response,
        account: str = Depends(account_id),
        runtime: LifecycleRuntime = Depends(lifecycle_runtime),
        db: AsyncSession = Depends(get_db),
    ):
        if data.granted and not runtime.sending:
            raise HTTPException(503, "lifecycle_disabled")
        outcome = None
        if data.granted:
            outcome = await sequence.grant_consent(db, runtime, account)
            found = outcome != "no_signup"
        else:
            signup = await sequence.find_signup(db, runtime, account)
            found = signup is not None
            if found:
                await sequence.withdraw_consent(
                    db,
                    runtime,
                    account_id=account,
                    recipient_ref=signup.recipient_ref,
                    topic=runtime.settings.topic,
                    source="onboarding_page",
                )
        # Commit also for "closed": an opt-in after the window expires the enrollment.
        await db.commit()
        if not found:
            raise HTTPException(404, "verified_signup_required")
        if outcome == "closed":
            raise HTTPException(409, "opt_in_closed")
        if outcome == "started":
            runtime.wake()
        private(response)
        return await sequence.account_status(
            db, runtime.settings, account, enabled=runtime.sending, now=runtime.now()
        )

    @router.get(
        UNSUBSCRIBE_API_PATH, response_model=LifecycleUnsubscribeCheck, include_in_schema=False
    )
    async def check_unsubscribe(
        response: Response,
        t: str = _TOKEN_QUERY,
        runtime: LifecycleRuntime = Depends(lifecycle_runtime),
    ):
        """Say whether a link is valid. Changes nothing."""
        private(response)
        target = check_token(runtime.unsubscribe_key, t)
        if target is None:
            return LifecycleUnsubscribeCheck(valid=False)
        return LifecycleUnsubscribeCheck(valid=True, topic=target.topic)

    @router.post(
        UNSUBSCRIBE_API_PATH, response_model=LifecycleUnsubscribeResponse, include_in_schema=False
    )
    async def one_click_unsubscribe(
        response: Response,
        t: str = _TOKEN_QUERY,
        runtime: LifecycleRuntime = Depends(lifecycle_runtime),
        db: AsyncSession = Depends(get_db),
    ):
        """RFC 8058 one-click: mail providers POST `List-Unsubscribe=One-Click` with no cookie."""
        private(response)
        target = await _unsubscribe(db, runtime, t)
        if target is None:
            raise HTTPException(400, "invalid_unsubscribe_link")
        return LifecycleUnsubscribeResponse(status="unsubscribed", topic=target.topic)

    if unsubscribe_page:

        @router.get(UNSUBSCRIBE_PAGE_PATH, include_in_schema=False)
        async def unsubscribe_form(
            t: str = _TOKEN_QUERY, runtime: LifecycleRuntime = Depends(lifecycle_runtime)
        ):
            """Show a button. Opening the link changes nothing."""
            target = check_token(runtime.unsubscribe_key, t)
            if target is None:
                return _page("Unsubscribe", _INVALID_LINK, status_code=400)
            body = (
                f"<p>Unsubscribe to get no more {html.escape(target.topic)} emails.</p>"
                f"<form method=\"post\" action=\"{UNSUBSCRIBE_PAGE_PATH}\">"
                f"<input type=\"hidden\" name=\"t\" value=\"{html.escape(t, quote=True)}\">"
                "<button type=\"submit\">Unsubscribe</button></form>"
            )
            return _page("Unsubscribe", body)

        @router.post(UNSUBSCRIBE_PAGE_PATH, include_in_schema=False)
        async def unsubscribe_submit(
            request: Request,
            runtime: LifecycleRuntime = Depends(lifecycle_runtime),
            db: AsyncSession = Depends(get_db),
        ):
            raw = bytearray()
            async for chunk in request.stream():
                raw.extend(chunk)
                if len(raw) > _MAX_FORM_BYTES:
                    return _page("Unsubscribe", _INVALID_LINK, status_code=413)
            values = parse_qs(raw.decode("ascii", errors="replace")).get("t", [""])
            target = await _unsubscribe(db, runtime, values[0] if len(values) == 1 else "")
            if target is None:
                return _page("Unsubscribe", _INVALID_LINK, status_code=400)
            return _page(
                "Unsubscribed",
                f"<p>You are unsubscribed. You will get no more "
                f"{html.escape(target.topic)} emails.</p>",
            )

    if operator is not None:

        @router.get(
            "/api/lifecycle/summary",
            response_model=LifecycleSummaryResponse,
            operation_id="lifecycle_summary",
            summary="Lifecycle email summary for the operator. Addresses are masked.",
            dependencies=[Depends(operator)],
        )
        async def operator_summary(
            response: Response,
            runtime: LifecycleRuntime = Depends(lifecycle_runtime),
            db: AsyncSession = Depends(get_db),
        ):
            private(response)
            return await sequence.operator_summary(db, runtime.settings, enabled=runtime.sending)

    return router

# AI backend

Recipe ID `ai-backend`, version `0.6.0-prototype`.

Add a text streaming endpoint to FastAPI for the signed-in person, in the browser or in the Expo phone app. The default fake provider returns fixed text without network calls. The backend works without `page-chat`. It stores no conversations and executes no tools.

## Compatibility and ownership

The install fixture uses the [public Bootstrap pin](../../tests/recipe_install/bootstrap.toml). Use a Google app with Python 3.12 or newer, FastAPI, Pydantic 2, pydantic-settings, and HTTPX. The host supplies `require_configured` and `session_claims(request, check_csrf=True)` in `app.auth.middleware` and the existing session middleware. The optional host adapter below can use another browser session.

The recipe owns:

- `app/services/recipe_ai.py`
- `app/routes/recipe_ai.py`
- `tests/recipe_ai/test_recipe_ai.py`

It adds no database tables, dependencies beyond those already in this Bootstrap app, mobile files, CLI commands, or MCP tools. The router is excluded from OpenAPI so automatic operation discovery cannot expose it to CLI/MCP. On an Expo host, the phone app's `mbl1.` credential works on the chat route because the install lists its handler in `NATIVE_APP_OPERATIONS`. Every other Authorization header is rejected, including CLI and MCP agent keys and any header sent beside a valid browser cookie. Existing browser CSRF, allowlist and session-expiry checks run before the request body is read. Existing credential routes and scopes stay intact.

## Install

Use a Google Bootstrap app with `app.config.FileConfigSettings` and `config/app.toml`. Migrate an older app's settings before updating this recipe.

Record the catalog revision and the app's current commit. Copy `overlay/` into the app on a reviewable branch. Resolve existing destination files before copying; do not overwrite local edits. From the catalog recipe folder, this command copies the files and keeps any existing destination file:

```sh
cp -Rn overlay/. <app root>/
```

The installed files become app source and have no runtime catalog dependency.

Add this `[ai]` table to `config/app.toml` (local runs and tests) and to `config/render.toml` (Render). On Render the app reads only `config/render.toml`, so a table that is only in `config/app.toml` has no effect there:

```toml
[ai]
# The fake provider makes no network calls.
# AI_API_KEY is a secret. Set it in the environment, never in this file.
provider = "fake"
live_enabled = false
retention_policy_approved = false
model = ""
max_output_tokens = 512
max_output_chars = 8000
timeout_seconds = 45
requests_per_window = 10
output_tokens_per_window = 5120
window_seconds = 3600
max_users = 1000
max_concurrent = 8
app_budget_usd = 0
user_budget_usd = 0
request_reservation_usd = 0
```

Do not put `api_key` in a TOML file. The settings class reads it only from the environment. Write a dollar amount as a TOML string or an integer, such as `request_reservation_usd = "0.05"`. A TOML float can lose precision before the app converts it to `Decimal`.

Make this shared edit in `app/main.py` before its SPA fallback:

```python
from app.routes import recipe_ai

app.include_router(recipe_ai.router)
```

On an Expo host (the app has `app/auth/mobile.py`), make one more shared edit so the phone app can call chat. Add its handler to `NATIVE_APP_OPERATIONS` in `app/auth/mobile.py`:

```python
NATIVE_APP_OPERATIONS = frozenset(
    {
        # ... the host's existing handlers ...
        # Recipe ai-backend: allow the phone app to call chat.
        "app.routes.recipe_ai:chat",
    }
)
```

Do not add any other handler for this recipe. The host refuses the phone app's credential on every route that is not in this list. A backend-only app has no `app/auth/mobile.py`. Skip the native handler edit in that app.

Keep the existing session middleware. Add only `AI_API_KEY` to the host's `.env.example` with an empty value. Declare it in `render.yaml` under the web service's `envVars` with `sync: false`, and set the value in the Render dashboard only when you enable a live provider:

```yaml
      - key: AI_API_KEY
        sync: false
```

Set policy in the `[ai]` table of `config/app.toml` and `config/render.toml`. Retain `--no-access-log`. Do not enable body/header logging, HTTPX debug logging, or prompt/response tracing. Never place `AI_API_KEY` in frontend settings, URLs, exception messages or installed-recipe metadata.

Record owned files and the shared edits in `.recipes/installed.json`, following the [catalog format](../../README.md#record-and-update-a-recipe). The shared files are `app/main.py`, `.env.example`, `render.yaml`, `config/app.toml`, and `config/render.toml`. Include installed hashes and the app base commit. A repeat install with matching hashes is a no-op; compare both catalog versions and local edits before updating.

## Independent install and customer sessions

The standalone install needs only the generated Google-mode app. Keep `provider=fake` and `live_enabled=false`. It needs no chat UI, customer-auth, lifecycle email, transactional sender, or billing recipe. Register the router in `app/main.py` and call `/api/ai/chat` from a signed-in browser with its CSRF token.

When the host also installs customer-auth, set `app.state.recipe_ai_browser_owner` to an async callable that accepts `Request` and returns the current session's owner ID. The callable must validate the current session, expiry/revocation, and CSRF on every request. It must reject an invalid customer session instead of falling back to a different identity. Return the unchanged owner ID, not the app account UUID, email, or client-supplied owner. The recipe handles any Authorization header before it calls the adapter: it accepts only the phone app's credential and rejects all others. It also rejects an empty or non-string owner.

For the customer-auth recipe's browser contract, put this shared wiring in the app before serving requests:

```python
from app.auth import customer
from app.auth.middleware import require_configured, session_claims
from app.db.engine import AsyncSessionLocal

async def current_ai_browser_owner(request):
    if customer.has_session(request):
        async with AsyncSessionLocal() as db:
            claims = await customer.validate_session(request, db)
        return claims["sub"]
    require_configured()
    return session_claims(request, check_csrf=True)["sub"]

app.state.recipe_ai_browser_owner = current_ai_browser_owner
```

The adapter uses the same customer validation as the host API, including Origin and CSRF checks. Keep the default Google branch when both session types are supported. Do not override `browser_user`. It passes only the phone app's `mbl1.` credential to the host's `validate_token`, and refuses every other Authorization header, so agent keys never reach the AI routes. Without the adapter, the recipe continues to use native Google validation. Removing customer-auth also requires removing this shared adapter.

In `.recipes/installed.json`, use `"ai-backend"` as the record key and `"version": "0.6.0-prototype"`. Set `choices` to `{"provider": "fake", "browser_owner": "native-google"}` for an independent install, or `"host-adapter"` for the optional composition. Record all three owned paths above and mark `app/main.py` as `"kind": "shared"`, with `"integration": "AI router and optional browser owner adapter"`. Mark `.env.example` and `render.yaml` as shared with `"integration": "AI_API_KEY"`. Mark `config/app.toml` and `config/render.toml` as shared with `"integration": "[ai] table"`. On an Expo host, mark `app/auth/mobile.py` as shared with `"integration": "NATIVE_APP_OPERATIONS: recipe_ai chat"`. Use actual catalog/app commits and installed SHA-256 hashes in the [catalog record format](../../README.md#record-and-update-a-recipe).

## Configuration

Put `AI_API_KEY` in the server environment or local `.env`. The `[ai]` table holds the provider, model, enable flag, retention approval, and limits.

| Variable | Prototype default or requirement |
| --- | --- |
| `provider` | `fake`; alternatives `openrouter`, `lithosai` |
| `live_enabled` | `false`; required as `true` for a live adapter |
| `retention_policy_approved` | `false`; set `true` only after the app owner approves the provider retention policy |
| `model` | Empty; an explicit provider model ID is required for live use |
| `AI_API_KEY` | Empty; server-only key for the selected provider |
| `max_output_tokens` | `512`, allowed range 1–4096 |
| `max_output_chars` | `8000`, allowed range 1–8000 |
| `timeout_seconds` | `45`, allowed range 1–120 |
| `requests_per_window` | `10` per user |
| `output_tokens_per_window` | `5120` per user, reserved before generation |
| `window_seconds` | `3600`, allowed range 60–86400 |
| `max_users` | `1000` counter entries, allowed range 1–10000 |
| `max_concurrent` | `8` requests across the process, allowed range 1–32 |
| `app_budget_usd` | `0`; positive app-wide reservation budget per window required for live use |
| `user_budget_usd` | `0`; positive amount required for live use |
| `request_reservation_usd` | `0`; positive amount no larger than either dollar budget required for live use |

OpenRouter is the approved first live provider. The default remains `fake`; no live model or dollar budget has been selected. Live configuration requires both app and per-user budgets and `retention_policy_approved = true`. The policy setting records operator approval; it does not establish or alter the provider's retention behavior. Invalid live configuration returns `503 ai_not_configured` without exposing validation details. Provider URLs are fixed in server code; callers cannot supply a URL, key, model, system prompt or tools.

Each accepted attempt reserves the full configured output-token allowance and dollar reservation. Failed, cancelled and retried attempts consume those reservations. Per-user counters retain only the authenticated subject, start time, amounts and active flag. The app-wide dollar counter combines reservations across users and starts a new window after `window_seconds`. A user may have one active request. Expired inactive counters are pruned when another request arrives; active counters are never evicted. Restarting the process resets all counters. Run this prototype with one worker and one replica. It does not provide a distributed or durable quota.

The dollar reservation estimates the cost of accepting another request. It does not cap the provider invoice. An operator would need to choose a conservative reservation covering the selected model's largest allowed input, output, hidden reasoning and provider charges. No tokenizer, price lookup or billing reconciliation is implemented. Keep live use disabled until the model, actual spending enforcement, content policy and provider retention terms are approved. The app retains no history; that does not establish a provider's retention policy.

## API contract

`POST /api/ai/chat` accepts `application/json` and the existing browser cookie plus `X-CSRF-Token`. On an Expo host it also accepts the phone app's `Authorization: Bearer mbl1.…` credential, which needs no CSRF token. The host checks that credential, its expiry, and the email allowlist on every request:

```json
{"messages":[{"role":"user","content":"Hello"}]}
```

Pydantic accepts only alternating `user` and `assistant` text messages, starting and ending with `user`. There are at most 24 messages, 8000 characters per message and 16000 characters total. The raw body is limited to 98304 bytes, including chunked requests. Configure the host proxy's body-read timeout as well. Validation errors return a fixed detail without echoing input. The server also bounds provider wire data to 262144 bytes and each SSE line to 65536 bytes.

The response is newline-delimited JSON with `Cache-Control: no-store` and proxy buffering disabled:

```json
{"type":"delta","text":"Hello"}
{"type":"done"}
```

An in-stream failure ends with `{"type":"error","code":"generation_failed"}` or another fixed code, without a `done` event. HTTP failures before the stream use 401/403 for auth, 413/415/422 for input, 429 for admission limits and 503 for configuration. The `Retry-After: 60` header on 429 is a minimum wait suggestion, not a promise that the full window has expired. Clients must require `done`, cancel the request to stop, and retry only by an explicit user action. Retrying starts a new generation and consumes another allowance.

The provider interface yields text. OpenRouter and LithosAI use a common Chat Completions subset; reasoning fields and usage metadata are not forwarded. Tool output is rejected. The server closes the upstream stream on cancellation, timeout or output limits and releases the active slot. Closing a connection does not prove that provider computation or billing stopped.

## Update from 0.5.0-prototype

Remove the sample draft UI before or in the same release that removes `POST /api/ai/item-draft`. Remove `app.routes.recipe_ai:item_draft` from `NATIVE_APP_OPERATIONS`. Keep the chat handler. Check other clients for calls to the draft endpoint before deployment.

If the app still uses Item drafts, keep its earlier recipe revision until it owns a replacement endpoint and tests. The update changes the AI router and leaves existing Items code and data in place.

## Verify

After copying into a generated app with development dependencies installed in `.venv`, run from its root:

```sh
.venv/bin/python -m pytest -q --confcutdir=tests/recipe_ai tests/recipe_ai
.venv/bin/ruff check app/services/recipe_ai.py app/routes/recipe_ai.py tests/recipe_ai
```

Several recipe tests read the `[ai]` table in `config/app.toml`. Keep the fake provider defaults there when you run them. A live provider with no key fails settings validation in those tests.

The recipe suite uses signed synthetic cookies, the fake provider, and HTTPX mock transports. It checks authentication, CSRF, request and output limits, usage quotas, policy gates, stream completion, and timeout and cancellation cleanup. The injected customer adapter tests check session and bearer rejection before reserving usage.

On Expo hosts, the phone tests use the host's own code exchange. They check that the install lists the chat handler, that native credentials work without a browser cookie, and that two people keep separate quotas. They also check that agent keys, revoked credentials, removed emails, and unlisted routes are refused. A backend-only app skips the phone tests.

Run the host authentication checks as well.

```sh
.venv/bin/python -m pytest -q tests/integration/test_google_auth.py tests/integration/test_agent_keys.py
.venv/bin/python -m pytest -q
.venv/bin/ruff check .
```

The last two commands run the full host suite and lint.

[Provider compatibility evidence](COMPATIBILITY.md) records the official docs inspected and unverified live behavior.

## Roll back

Remove the router registration first and restart FastAPI to stop new calls. On an Expo host, also remove `app.routes.recipe_ai:chat` from `NATIVE_APP_OPERATIONS`. Stop active requests before reverting the owned files and environment names. Compare installed hashes with local edits before removal. Remove this recipe's install record. There are no migrations or stored messages to delete. A provider may still finish or bill work already accepted before the connection closed.

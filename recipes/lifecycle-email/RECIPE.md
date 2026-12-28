# Lifecycle email

Recipe ID `lifecycle-email`, version `0.5.1`.

Version 0.5.1 tells you to commit `pnpm-lock.yaml` after `pnpm install`. The app's Docker build and CI install with a frozen lockfile. The recipe code does not change.

This recipe sends a consent-gated onboarding sequence, for example a welcome email and one follow-up. The state is durable in the app database. An in-process runner sends due mail, and each mail has a one-click unsubscribe link. Verification codes and account notices stay in the [transactional email recipe](../transactional-email/RECIPE.md).

This version comes from the Agentic Recipes Sandbox. That code passed a live Resend test on Render: opt-in gate, welcome email, one follow-up across a service restart, and unsubscribe before the follow-up. This version sends only to addresses that the host lists in `allowed_recipients`. Public sending is not available. See "Open gaps".

## Compatibility

Use an Expo Universal Bootstrap app with Python 3.12 or newer, SQLAlchemy 2.0 async, Alembic, and Pydantic 2. The install fixture uses the [public Bootstrap pin](../../tests/recipe_install/bootstrap.toml). The recipe imports `app.db.models.Base` and `app.db.engine.get_db`. The tests need pytest, pytest-asyncio, HTTPX, and aiosqlite.

The recipe imports no other recipe. It needs no customer sign-in recipe, no StoreKit migration, and no provider. The host supplies these inputs:

| Input | Host value |
| --- | --- |
| Signups | `record_signup` in the signup transaction, or a `signup_feed` function |
| Settings | A `LifecycleSettings` object, loaded from the app config file |
| Mail sender | An object with `send(message, *, delivery_id)`, for example an adapter to the transactional email recipe |
| Recipient policy | `allowed_recipients`, a set of addresses |
| Unsubscribe key | `derive_key(<existing host secret>)` |
| Account check | A FastAPI dependency that returns the signed-in account ID |
| Opt-in page | The included Expo web page where the signed-in person opts in |

The recipe includes the browser preferences page. For local tests, supply a fake mailer that sends nothing. The recipe sends no mail before the person opts in.

## Files

Copy these files from `overlay/` to the same paths in the app. Compare each destination first. The 0.3.0 versions of `lifecycle_email.py` and `lifecycle_sequence.py` were memory fixtures with no stored state. Replace them.

| Destination | Purpose |
| --- | --- |
| `app/services/lifecycle_email.py` | Settings, signup event, mail port, and the pure send policy |
| `app/services/lifecycle_sequence.py` | Durable signups, enrollment, consent, claim, delivery, and reads |
| `app/services/lifecycle_runner.py` | In-process runner with a tick time limit and a batch limit |
| `app/services/lifecycle_unsubscribe.py` | HMAC unsubscribe tokens |
| `app/db/lifecycle_models.py` | Seven tables, all named `recipe_lifecycle_*` |
| `app/db/migrations/versions/recipe_lifecycle_email.py` | Migration `recipe_lifecycle_email_v1` |
| `app/models/lifecycle.py` | Request and response models |
| `app/routes/lifecycle.py` | `create_lifecycle_router` |
| `client/src/app/(app)/email-preferences.tsx` | Signed-in Expo route. |
| `client/src/recipes/lifecycle-email/` | Browser preferences screen and entry link. |
| `client/e2e/lifecycle-email.e2e.ts` | Browser consent and accessibility checks. |
| `tests/unit/lifecycle_support.py` | Test helpers with their own SQLite tables |
| `tests/unit/test_lifecycle_email.py` | Policy, settings, signup event, and token cases |
| `tests/unit/test_lifecycle_sequence.py` | Sequence, retry, claim, and cancellation cases |
| `tests/unit/test_lifecycle_runner.py` | Runner start, wake, time limit, and batch cases |
| `tests/unit/test_lifecycle_routes.py` | Route cases with a fake account dependency |

`checks/postgres_check.py` is a catalog check. Do not copy it to the app.

## Shared edits

Make these edits in host files. Record each one as `"kind": "shared"` in `.recipes/installed.json`.

1. In `recipe_lifecycle_email.py`, set `down_revision` to the inspected host head. Find it with `.venv/bin/alembic -c app/db/migrations/alembic.ini heads`. The overlay starts at `"002"`. Expo Universal apps have a later head. If the command shows more than one head, another recipe already added a branch. Run `.venv/bin/alembic -c app/db/migrations/alembic.ini merge -m "merge recipe heads" heads` to create a merge revision. If your app predates the migration template and has no `script.py.mako`, write the revision in `app/db/migrations/versions/`. Use a `down_revision` tuple of all heads and empty `upgrade()` and `downgrade()` functions. Change only the `down_revision` of the recipe's first revision that no database has applied. Keep the recipe's later revisions chained as shipped. Never edit a revision that a database has already applied. A reviewer approves a merge revision before it reaches a shared database.
2. In `app/db/migrations/env.py`, import `lifecycle_models` with the other model modules, so that autogenerate sees the tables.
3. Add a `[lifecycle]` table to `config/app.toml` and `config/render.toml`. See "Configure".
4. Write the signup source. See "Signups".
5. At startup, set `app.state.lifecycle_runtime`. Start a `LifecycleRunner` only when `runtime.sending` is true. Stop it at shutdown. See "Start the runtime".
6. Include `create_lifecycle_router(...)` before the SPA fallback route.
7. Call `runtime.wake()` after a new signup commits, so that the runner starts a tick at once. This call only wakes the runner. The signup row is the trigger.
8. Import `EmailPreferencesLink` from `@/recipes/lifecycle-email/preferences` in `client/src/app/(app)/home.tsx`. Render `<EmailPreferencesLink />` in the signed-in screen. On web it opens `/email-preferences`. The link is hidden on phones. Use a web browser to manage consent.

## Configure

Keep the provider key in the environment. Keep all other values in the checked-in config files. This recipe adds no environment variable. A mail sender through the transactional email recipe uses `RESEND_API_KEY`.

Put this example in `config/app.toml` for local runs and tests. On Render the app reads only `config/render.toml`. Put the hosted campaign there, or `enabled = false` until a real mail sender is installed. A `[lifecycle]` table that is only in `config/app.toml` has no effect on Render.

```toml
[lifecycle]
enabled = true
campaign_id = "onboarding_v1"
consent_window_seconds = 604800
footer_text = "You get this email because you chose onboarding emails."

[[lifecycle.steps]]
key = "welcome"
delay_seconds = 0
subject = "Welcome"
text = """Hello,

Thanks for signing up."""

[[lifecycle.steps]]
key = "followup"
delay_seconds = 86400
subject = "Next steps"
text = """Hello,

Here is what to try next."""
```

`LifecycleSettings` refuses unknown keys, so a typo fails at startup. It also checks these rules:

- Step keys are unique.
- `tick_timeout_seconds` is less than `lease_seconds`.
- `campaign_id` is not in `retired_campaigns`.
- An enabled campaign has at least one step.

The sender address belongs to the mail sender's own config, for example `[email] from_address`. It does not belong in `[lifecycle]`. Because `[lifecycle]` refuses unknown keys, keep host delivery policy in a separate host table with its own settings class, for example `[lifecycle_delivery]`. That policy includes the delivery choice, `allowed_recipients`, and the mailer's `sender_scope`.

With Bootstrap's `FileConfigSettings`, inherit from both classes. Add the class to `app/config.py`. That file already imports `ClassVar` and `FileConfigSettings`, so add only the `LifecycleSettings` import:

```python
from app.services.lifecycle_email import LifecycleSettings


class LifecycleConfig(FileConfigSettings, LifecycleSettings):
    config_section: ClassVar[str] = "lifecycle"


lifecycle_settings = LifecycleConfig()
```

In an app without `FileConfigSettings`, call `LifecycleSettings.model_validate(table)` with the parsed TOML table.

## Signups

A committed, verified signup row starts each enrollment. A crash after signup loses nothing. `VerifiedSignup` holds these fields:

| Field | Value |
| --- | --- |
| `event_id` | Stable ID of the signup, 1 to 36 characters. The same signup always has the same ID. |
| `account_id` | App account ID, 1 to 36 characters. A Bootstrap Google ID is `google:<sub>`. Google subjects are about 21 digits, but OpenID Connect permits 255 characters. Skip or map a longer ID. |
| `recipient_ref` | Random lowercase UUID that the host keeps for this address. Unsubscribe links carry it. |
| `recipient_email` | The verified address |
| `verified_at` | Unix seconds |

Use one of two sources:

- **Record in the signup transaction.** Call `await record_signup(db, signup, now=...)` before the host commits the signup. Use this source when the host owns its signup code.
- **Feed.** Pass `signup_feed` to the runtime. The runner calls `feed(db, since, limit)` on each tick. The feed returns signups at or after `since` whose `event_id` is in neither `recipe_lifecycle_signups` nor `recipe_lifecycle_signup_rejections`, oldest first, at most `limit`. Apply `limit` after that filter. Use this source to read another recipe's tables without an edit to that recipe's files.

A repeated signup with the same values does nothing. A signup that disagrees with a recorded one raises `SignupConflictError`. Examples: a changed address for the same `event_id`, or a second event for the same account. The feed path logs such a signup and adds its `event_id` to `recipe_lifecycle_signup_rejections`. Operators can inspect the rejected events there. A feed that returns recorded or rejected events again can fill each batch and stop newer signups, so filter them out as the example below does.

Feed for the customer sign-in recipe, in a host file such as `app/services/lifecycle_host.py`:

```python
from sqlalchemy import select

from app.db.customer_models import CustomerRegistration
from app.db.lifecycle_models import LifecycleSignup, LifecycleSignupRejection
from app.services.lifecycle_email import VerifiedSignup


async def customer_signups(db, since: int, limit: int) -> list[VerifiedSignup]:
    event_id = CustomerRegistration.event_id
    rows = await db.scalars(
        select(CustomerRegistration)
        .where(
            CustomerRegistration.verified_at >= since,
            CustomerRegistration.recipient_email != "",
            ~select(LifecycleSignup.event_id).where(LifecycleSignup.event_id == event_id).exists(),
            ~select(LifecycleSignupRejection.event_id)
            .where(LifecycleSignupRejection.event_id == event_id)
            .exists(),
        )
        .order_by(CustomerRegistration.verified_at)
        .limit(limit)
    )
    return [
        VerifiedSignup(
            event_id=row.event_id,
            account_id=row.account_id,
            recipient_ref=row.recipient_ref,
            recipient_email=row.recipient_email,
            verified_at=row.verified_at,
        )
        for row in rows
    ]
```

Customer sign-in creates a registration only for a new identity. A returning sign-in or a linked method creates no signup and no enrollment. One exception is the first linked address of a phone-only account. See the next paragraphs.

Customer sign-in 0.10.0-pilot and later can create an account with only a phone number. Its registration has an empty `recipient_email`, and `VerifiedSignup` refuses an empty address. The `recipient_email != ""` filter skips these accounts until they have an address.

With customer sign-in 0.11.0-pilot and later, the account's first link of an email code, Google, or Apple writes the verified address into the registration. The same link sets `verified_at` to the link time, and `event_id` and `recipient_ref` stay the same. The feed above then returns the registration, with no change to the feed. The link time becomes the signup time. The runner reads the registration on its next tick, or when the customer opts in. The enrollment waits for consent. The consent window counts from the enrollment's `signed_up_at`, which is the link time. The sequence starts at the opt-in. A later link does not change the address. With customer sign-in 0.10.0-pilot, a later linked email does not enroll the account. Customer sign-in migration `recipe_customer_v4` fills the registrations of those accounts at deploy. It skips an account that waits for deletion. If the customer restores that account, the restore fills its registration. From 0.11.0-pilot, customer sign-in writes no address that this recipe refuses into a registration: not at a sign-up, a link, a restore, or in the migration. So the feed does not return a registration with an address that 0.11.0-pilot wrote and that it cannot build. A registration that got an address before 0.11.0-pilot is not checked again. If such an address is refused, the feed can fail while that registration is in the enroll window. See the customer sign-in section "Update from 0.10.x".

A Bootstrap Google app without customer sign-in has no signup table, and `UserProfile` has no email column. The verified address exists only in the Google callback. Record the signup there, in `callback` in `app/routes/auth.py`, after the allowlist check:

- Use `google:<sub>` as both `event_id` and `account_id`.
- Make a new random `recipient_ref` only when the account has no recorded signup. A repeat sign-in writes nothing.
- On `SignupConflictError`, for example two first sign-ins at the same time, roll back the lifecycle write and continue the sign-in.
- After the commit, call `runtime.wake()`.

## Start the runtime

Mail sender adapter for the transactional email recipe:

```python
from app.services.lifecycle_email import LifecycleDeliveryError, LifecycleMessage
from app.services.transactional_email import EmailDeliveryError, EmailMessage, EmailSender


class TransactionalMailer:
    def __init__(self, sender: EmailSender, *, from_address: str, sender_scope: str) -> None:
        if not sender_scope.strip():
            raise ValueError("Set the mail provider and its idempotency scope")
        self._sender = sender
        self.identity = f"{sender_scope}\n{from_address}"

    async def send(self, message: LifecycleMessage, *, delivery_id: str) -> str:
        email = EmailMessage(message.recipient, message.subject, message.text, message.headers)
        try:
            return await self._sender.send(email, delivery_id=delivery_id)
        except EmailDeliveryError as error:
            raise LifecycleDeliveryError(str(error)) from None
```

The sender must send `delivery_id` as the provider's idempotency key. `ResendSender` does this. A `ValueError` from the sender, for example a bad header, marks the send `failed` with no retry.

The mailer must have an `identity` string. Include the From address and a non-secret `sender_scope` that identifies the provider and the account or project that owns its idempotency keys. Store that identifier in app policy. Change it when the provider or account changes, even when the From address stays the same. Keep API keys out of this value. Pass the same From address to `ResendSender.from_env` and `TransactionalMailer`.

Startup, in the host lifespan:

```python
runtime = LifecycleRuntime(
    settings=lifecycle_settings,
    origin=public_origin,  # https://..., no trailing slash
    unsubscribe_key=derive_key(host_secret),  # an existing secret of 32 bytes or more
    allowed_recipients=frozenset({tester_address}),
    sender=TransactionalMailer(
        ResendSender.from_env(client, from_address=email_from),
        from_address=email_from,
        sender_scope=email_idempotency_scope,
    )
    if lifecycle_settings.enabled
    else None,
    signup_feed=customer_signups,
)
app.state.lifecycle_runtime = runtime
runner = LifecycleRunner(runtime, AsyncSessionLocal) if runtime.sending else None
if runner:
    runner.start()  # schedules a task; startup and /health do not wait
...
if runner:
    await runner.stop()
```

Set `app.state.lifecycle_runtime` also when sending is off. Unsubscribe links in sent mail must keep working.

Use an existing host secret for `derive_key`, for example the customer sign-in pepper or `SESSION_SECRET`. The derived key signs nothing but unsubscribe tokens. A change of that secret makes old unsubscribe links fail. A person can still withdraw on the opt-in page after sign-in.

In a Bootstrap app, `public_origin` is `app.auth.middleware.base_url()`, and the host secret is `auth_settings.session_secret`. In a new app, `base_url()` returns `None` and `SESSION_SECRET` is empty until sign-in is configured. `derive_key` raises `ValueError` for a secret shorter than 32 bytes, so the example above stops startup. In that case, build no runtime. The lifecycle routes then return 503 `lifecycle_disabled`. No mail was sent, so no unsubscribe link exists yet.

The runtime refuses a sender with an empty `allowed_recipients` and raises `ValueError` at startup. A new app has no allowed recipients. While the list is empty, pass `sender=None`; sending stays off. The `origin` must be a scheme and a host, with an optional port. The scheme must be `https`. For development, `http` is permitted only with the host `localhost` or `127.0.0.1`. The runtime refuses an `origin` with a user name, a password, a path, a query, or a fragment. Example: it refuses `http://localhost.evil.example` and `http://127.0.0.1@evil.example`.

## Routes

```python
from app.routes.lifecycle import create_lifecycle_router


async def lifecycle_account(request: Request, db: AsyncSession = Depends(get_db)) -> str:
    return (await customer.validate_session(request, db))["account_id"]


app.include_router(create_lifecycle_router(account_id=lifecycle_account, operator=require_operator))
```

| Route | Access | Effect |
| --- | --- | --- |
| `GET /api/lifecycle/me` | Account | The account's consent, enrollment, and sends. Masked address. |
| `POST /api/lifecycle/consent` | Account, CSRF | `{"granted": true}` opts in. `{"granted": false}` withdraws. |
| `GET /api/lifecycle/unsubscribe?t=` | Public | Says whether a token is valid. Changes nothing. |
| `POST /api/lifecycle/unsubscribe?t=` | Public | RFC 8058 one-click unsubscribe |
| `GET /lifecycle/unsubscribe?t=` | Public | Page with an Unsubscribe button. Changes nothing. |
| `POST /lifecycle/unsubscribe` | Public | Form post from that page |
| `GET /api/lifecycle/summary` | Operator | Counts and recent sends, masked. Only with `operator`. |

This example uses the customer sign-in recipe. A Bootstrap app without it has `validate_token` in `app.auth.middleware`, which checks the session and the CSRF token. `validate_token` also accepts agent keys.

Only the person can give or withdraw lifecycle consent, after sign-in in the browser. The `account_id` dependency must accept only browser sessions. On a plain Bootstrap app, accept `auth_method == "session"`. If you install customer sign-in, use its browser session dependency. Refuse agent keys and native mobile credentials. Keep the lifecycle routes out of `NATIVE_APP_OPERATIONS`. The unsubscribe link in each mail stays public and needs no sign-in.

Bootstrap has no operator role. Without one, do not pass `operator`; the summary route is then not mounted.

The `account_id` dependency is a security boundary. It must check the session. On POST, it must also check the CSRF token. The routes never take an account ID from the request. The unsubscribe token is the only proof for the public routes, and it can only stop mail. Mail scanners open links, so no GET changes state.

Keep the FastAPI unsubscribe page enabled with Expo Universal. For a custom host that serves its own page, set `unsubscribe_page=False` when it serves `/lifecycle/unsubscribe` itself. That page must call `GET` to check the token and `POST /api/lifecycle/unsubscribe` after a click. It must remove the token from the address bar.

`operation_id="lifecycle_summary"` is the public name for the CLI and MCP server. Add a CLI command in the host if agents need the summary.

Opt-in answers: 200 with the new status, 404 `verified_signup_required`, 409 `opt_in_closed`, or 503 `lifecycle_disabled` when sending is off. A withdrawal works while sending is off.

## Consent

- Signup does not grant consent. The person signs in on the web, opens Email preferences, selects the checkbox, and saves. The screen reads `GET /api/lifecycle/me`. It uses the host session adapter to send `POST /api/lifecycle/consent` with the `X-CSRF-Token` header.
- An opt-in counts only while the enrollment waits for consent and the consent window is open. A refused opt-in writes no consent record and lifts no suppression.
- A sequence runs at most once per signup and campaign. A later opt-in does not restart a cancelled or finished sequence.
- A withdrawal or an unsubscribe closes the current campaign for that signup, also before the runner enrolls it. A later opt-in for that campaign gets 409 `opt_in_closed`. A signup older than `enroll_window_seconds` gets no enrollment.
- The status, opt-in, and withdrawal requests read the feed first when the runner has not copied the signup yet. They also do this while sending is off. They use the runtime clock, not the system clock.
- Each opt-in and withdrawal adds a row to `recipe_lifecycle_consents`, with `consent_policy_version` on each opt-in. The rows are never changed.
- A new opt-in lifts an `unsubscribe` suppression. It never lifts `hard_bounce`, `complaint`, or `manual`.
- Unsubscribe and withdrawal cancel the unsent mail of that recipient and topic.

## Delivery rules

Right before each provider call, one transaction locks the send, the enrollment, and the consent row. In that transaction, `decide_send` checks the current facts in this order:

1. The recipient is in `allowed_recipients`. Otherwise the send is `blocked`, whatever the other state.
2. The enrollment is active in the current campaign.
3. Consent is granted.
4. The address has no suppression for the topic.
5. The step is still in the config.

A send that fails a check from 2 to 5 becomes `cancelled`, with no provider call.

If all checks pass, the same transaction sets `dispatched_at` and commits. From that commit, the recipe treats the mail as in flight. If a withdrawal commits before the dispatch commit, the runner cancels the send and makes no provider call. If a withdrawal commits after the dispatch commit, it cannot stop that provider call. The send then records the real outcome. A withdrawal never waits for a provider call, because the dispatch transaction makes no network call. The provider call has a 30-second limit.

Each send has the idempotency key `lifecycle:<campaign_id>:<enrollment_id>:<step_key>`. The provider accepts a retry with the same key only when the request is the same.

- At the first dispatch, the send stores `payload_sha256`. This is the SHA-256 of the key, the sender `identity`, the recipient, the subject, the text, and the headers. Before a retry, the runner builds the request again and compares the hash. A different hash marks the send `unknown` with `last_error` `payload_changed`, and the runner makes no provider call. Causes: a changed `origin`, unsubscribe key, From address, `footer_text`, or step text. Reason: the first request may have been delivered, and the provider refuses a reused key that comes with a different request. Check such sends in the provider dashboard.
- A runner claims a send with a conditional `UPDATE`. The claim sets a lease (`lease_seconds`) and a claim token. Only the holder of the token can record the outcome.
- A crash leaves the lease. After the lease ends, another runner retries with the same key. Resend returns the first message and sends no copy.
- A failed call retries after `retry_seconds`, doubled on each attempt, up to 6 hours. After `max_attempts`, the send is `failed`.
- Resend keeps a key for 24 hours (see [idempotency keys](https://resend.com/docs/dashboard/emails/idempotency-keys)). A send first dispatched 23 hours ago or more becomes `unknown` and is never tried again. Reason: after the window, a retry can send a duplicate, so the recipe accepts one missed mail instead. A claim that ended before dispatch made no provider call, so this rule does not apply to it.
- A cancellation after a dispatch records `unknown`, not `cancelled`, because the earlier call may have reached the provider. A cancellation of a send that was claimed but not dispatched records `cancelled`.

Send statuses: `pending`, `sent`, `cancelled`, `blocked`, `failed`, `unknown`. Enrollment states: `awaiting_consent`, `active`, `complete`, `cancelled`, `expired`.

## Runner

The runner runs in the web process. It needs no cron job and no extra service.

- `start()` only schedules a task. Startup and the health check do not wait for the database or the provider.
- Each tick stops after `tick_timeout_seconds`, which is less than the lease. A cut-off send keeps its lease and is retried with the same key.
- Each tick copies at most `batch_size` signups and delivers at most `batch_size` sends.
- Each sweep uses its own transaction. Every writer locks rows in one order: sends, enrollment, audience, suppression.
- Two app instances can run at the same time, for example during a deploy. The claim keeps each send with one runner. Each tick also closes active enrollments with no pending send, because two runners that finish the last two sends together can each miss that step.

## Change the mail text

The idempotency key holds the campaign ID. To change the text of a step, set a new `campaign_id` and add the old one to `retired_campaigns`. The runner claims only the current campaign's sends. It cancels open enrollments and unsent mail of retired campaigns. An instance that still runs the old config never cancels mail of the new campaign. Signups in the enroll window get an enrollment in the new campaign and must opt in again.

A change to `origin`, the unsubscribe key, the From address, or `footer_text` does not change the key. A send that was dispatched before the change and is still pending becomes `unknown` (see "Delivery rules"). To limit such sends, deploy these changes when no send is in retry.

## Unsubscribe and suppression

The token is `v1.<recipient_ref>.<topic>.<mac>`. The MAC is HMAC-SHA256 with the derived key. The token never holds the address.

Each mail has the headers `List-Unsubscribe: <https://.../api/lifecycle/unsubscribe?t=...>` and `List-Unsubscribe-Post: List-Unsubscribe=One-Click`, and a link to the unsubscribe page in the text.

A suppression stores an unsalted SHA-256 of the lowercase address. This hash is a pseudonym, not a secret. A keyed hash would hide the address better, but a key change would drop every suppression. This recipe chooses the unsalted hash.

Unsubscribes and suppressions stay after a test reset. A tester who unsubscribed gets no lifecycle mail until a new opt-in on a new signup.

## Install record

In `.recipes/installed.json`, use the key `"lifecycle-email"` and `"version": "0.5.1"`. Record each owned file above with its installed SHA-256. Record these choices:

| Choice | Values |
| --- | --- |
| `delivery` | `fake`: no provider, with a host-written mailer that sends nothing. `resend`: mail through Resend to `allowed_recipients` only. |
| `signup_source` | `record` or `feed` |
| `unsubscribe_page` | `server` (recipe page) or `host` (frontend page) |

Record the shared edits from "Shared edits" with the app commit before the change.

## Verify

Run these commands from the app root to check the Expo client.

```sh
pnpm install --no-frozen-lockfile
pnpm --filter client typecheck
pnpm --filter client test --runInBand
pnpm --filter client export:web
```

If `pnpm install` changes `pnpm-lock.yaml`, commit it with the recipe. The app's Docker build and CI run `pnpm install --frozen-lockfile`, and they stop when `pnpm-lock.yaml` does not match the `package.json` files.

To run the browser checks on the exported app, install Playwright Chromium if needed. The tests use stub responses at 1440 px and 390 px. They make no provider calls.

```sh
pnpm --filter client exec playwright install chromium
pnpm --filter client test:a11y lifecycle-email.e2e.ts
```


From the app root:

```sh
.venv/bin/python -m pytest --confcutdir=tests/unit -q tests/unit/test_lifecycle_email.py tests/unit/test_lifecycle_sequence.py tests/unit/test_lifecycle_runner.py tests/unit/test_lifecycle_routes.py
.venv/bin/python -m pytest -q
.venv/bin/ruff check .
```

The last two Python commands run the host suite and lint. In a browser, sign in with a verified test account. Open Email preferences. Select the checkbox and save, then stop the emails. Refresh the page to check that the new consent state persists. With sending off, the page can show status and stop email.

The tests create only the recipe tables in their own SQLite database. They use a recording sender and a fake account dependency. They make no provider call. They cover these cases:

- Signups: the signup row as trigger, repeated and conflicting signups, the feed, and a full batch of rejected feed events before a valid signup.
- Consent: no mail before consent, the consent window, one sequence per signup, suppression rules, and a withdrawal before enrollment.
- Delivery: one-click headers, the same key after a crash, exclusive claims, two runners, retry and failure, the 23-hour window, campaign changes, and a retry after a change of origin, From address, or footer.
- Cancellation: a withdrawal that commits right before dispatch, a withdrawal after dispatch, and a send held during a withdrawal or an unsubscribe.
- Runtime: origin and sender identity checks.
- Runner: startup and health that do not wait for the database, and the tick time limit and batch limit.
- Routes: account access, the opt-in answers, the runtime clock, a withdrawal before the first tick, GET without changes, one-click POST, the page form, and the operator gate.

SQLite runs one writer at a time, so these tests do not prove the claim under concurrency. Run the Postgres check from the catalog root with the app's Python and a cached `postgres:16-alpine` image:

```sh
/path/to/app/.venv/bin/python recipes/lifecycle-email/checks/postgres_check.py /path/to/app
```

The check starts its own container on a dynamic loopback port and runs `alembic upgrade head`. Then it runs these races:

- 8 requests record the same signup, and 8 requests opt in one account.
- 4 runners deliver mail for 24 signups.
- Unsubscribes run during follow-up deliveries.

It checks that each key went to the provider once, that no send stays pending, and that every enrollment ends. Then it downgrades to the migration's `down_revision` and checks that no `recipe_lifecycle_*` table is left. It pulls no image, makes no provider call, and removes the container. The container name is `lifecycle-check-<hex>`, and a caller cannot change it.

## Upgrade from 0.3.0

Version 0.3.0 kept all state in memory. It has no data to move. If a test app already applied a draft of the durable migration, stop its runner before upgrading. Compare its schema and use a forward migration to add the missing dispatch columns and signup rejection table. Set pending rows with `attempts > 0` to `unknown` and clear their claim tokens. Keep their idempotency keys for reconciliation. Leave never-attempted and terminal rows in their current state. Start the updated runner after the migration succeeds. Remove the 0.3.0 composition (`MemoryOnboardingSequence`, `SyntheticSignupVerifier`, and `FakeLifecycleSender`) and install this version.

## Open gaps

- **Public sending.** This version sends only to `allowed_recipients`. Public sending needs a consent record for each address, a send rate limit, and a bounce and complaint feed. Decide these rules before a public launch.
- **Bounce and complaint feed.** No code writes `hard_bounce` or `complaint` suppressions. A Resend webhook route needs a new signing secret, `RESEND_WEBHOOK_SECRET`.
- **Mail format.** Plain text only. No HTML template, no localization, and no preview.
- **Account removal.** The recipe has no "delete account" operation. Decide which lifecycle rows to keep: consent evidence and suppressions prevent a resend.
- **Consent at signup.** This version records the opt-in on a page after signup. A consent box on the signup form needs a change to the signup flow.

## Roll back

1. Stop the runner and remove the router.
2. Export `recipe_lifecycle_consents` and `recipe_lifecycle_suppressions` if they must be kept. They are consent evidence and stop a resend after a reinstall.
3. Run `.venv/bin/alembic -c app/db/migrations/alembic.ini downgrade <down_revision>`. This drops the seven lifecycle tables.
4. Revert the owned files and the shared edits after you check for later local changes.

Disabling the app cannot recall mail that the provider accepted.

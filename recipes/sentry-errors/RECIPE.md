# Sentry error reporting

Recipe ID `sentry-errors`, version `0.1.1`.

Version 0.1.1 adds the Python dependency with `uv add` and commits `uv.lock`. Bootstrap apps use uv with a committed `uv.lock`. Their Docker build runs `uv sync --locked`, so the 0.1.0 step (`pip install`, no `uv.lock` update) failed the deploy. The recipe code does not change. An app on 0.1.0 runs `uv lock`, then commits `uv.lock`.

Send an email to the app owner when the FastAPI API has an unhandled error. The API sends one event for each failure to the app's own Sentry project. Each event has the request ID, so the owner can find the matching log line. Reporting stays off until `SENTRY_DSN` is set. Only the API process uses Sentry. The web app, the Expo app, the CLI, and the MCP server do not get a DSN.

## Compatibility and ownership

The recipe needs an app from the current Bootstrap template, made by `create-app` with Google sign-in. The app must have these four parts:

- The TOML settings loader: `FileConfigSettings` in `app/config.py`.
- The shared request context: `app.telemetry.get_request_context()`. It returns a snapshot with `request_id`, `user_id` (the per-app user hash), and `caller_kind` (`web`, `cli`, `mcp`, `mobile`, or `unknown`), or `None` outside a request. The user hash is empty when the app has no `TELEMETRY_ID_SECRET`. Without it, events have no user. On Render, the Bootstrap Blueprint generates this secret.
- `app.telemetry.current_actor_email()`. It returns the signed-in person's email for the current request, or `None`. The recipe reads it only when `send_user_email` is `true`.
- `ResponseAbortedError` in `app/request_logging.py`. The middleware raises it when a response fails after the original error.

The install fixture uses the [public Bootstrap pin](../../tests/recipe_install/bootstrap.toml). The template includes the TOML settings loader, the shared request context, `ResponseAbortedError`, and `current_actor_email()`.

The recipe owns these files:

| Destination | Purpose |
| --- | --- |
| `app/error_reporting.py` | Settings, SDK start-up, the lifespan wrapper, request capture, and the task callback. |
| `app/error_reporting_redaction.py` | Removes request data and access secrets from each event. |
| `app/error_reporting_check.py` | Sends one labelled test event from the app's shell. |
| `tests/unit/error_reporting_support.py` | Test helpers. They send nothing over the network. |
| `tests/unit/test_error_reporting.py` | Start-up, settings, release, and check command tests. |
| `tests/unit/test_error_reporting_redaction.py` | Redaction tests. |
| `tests/unit/test_error_reporting_capture.py` | Capture, context tag, and outage tests. |

It adds one dependency, `sentry-sdk==3.1.0`, and no database tables, routes, CLI commands, or MCP tools.

## Set up Sentry

Do these steps in the Sentry web app. Prices were checked on 2026-12-19. Check them again on the [Sentry pricing page](https://sentry.io/pricing/) before you choose a plan.

1. Create a Sentry organization, or use your existing one. **Choose the data storage region (US or EU) when you create the organization. You cannot change it later.**
2. Use the free Developer plan: one user, 5,000 errors a month, 30-day history, and unlimited projects. The Team plan is $26 a month billed yearly, or $29 a month billed monthly.
3. Create one project for each app, with the FastAPI platform. Do not share a project between apps. Each app's events then stay in that app's project.
4. Copy the project's DSN from **Project Settings > Client Keys (DSN)**. Put it only in the app host's secret settings. Do not put it in Git, chat, a client bundle, or the app's local `.env`.
5. Create two issue alert rules for the project. Each rule sends an email to you:
   - Condition **"A new issue is created"**.
   - Condition **"A resolved issue regresses"**.
6. Under **Settings > Security & Privacy**, turn on the setting that prevents storing IP addresses.
7. Under **Settings > Spike Protection**, turn on Spike Protection for the project if your plan offers it.

**The error quota is shared.** All projects in one organization use the same monthly quota. An error loop in one app can use the whole quota. Sentry then accepts no more events for any app until the month resets, so no alert emails arrive. Spike Protection, when available, limits this.

**Before you add a second member** on a paid plan, turn off **Open Membership** and give each app's project its own team. Otherwise any member can read every app's events.

**Update the app's privacy notice.** Events can hold app data and AI prompts from exception messages. List Sentry as a service that processes this data. If you turn on `send_user_email`, events also hold user emails.

## Install

1. Check that the app has the Bootstrap request context. Run this from the app root:

   ```sh
   .venv/bin/python -c "from app.telemetry import current_actor_email, get_request_context; from app.request_logging import ResponseAbortedError"
   ```

   If the command fails, stop. Do not copy files. Update the app to a Bootstrap release that has all three names first. Without `app.telemetry`, the app does not start. Without `ResponseAbortedError`, the app does not start when `SENTRY_DSN` is set. Without `current_actor_email`, no error event is sent when `send_user_email` is `true`.
2. Create a branch in the app. Record the catalog commit and the app commit before you copy files.
3. Copy `overlay/` into the app. Compare each destination that already exists and resolve any overlap first.
4. Add the dependency with uv. Run these commands from the app root:

   ```sh
   uv add sentry-sdk==3.1.0
   uv sync --locked --extra dev
   ```

   `uv add` writes the pin to `pyproject.toml` and updates `uv.lock`. `uv sync` installs the app again with its dev tools. Do not use `pip install`: it does not update `uv.lock`. Commit `pyproject.toml` and `uv.lock` together. The app's Dockerfile and CI run `uv sync --locked`, and they stop when the two files do not match.

   The exact pin keeps production on the version these tests passed. Treat a version change as a recipe update and run the tests again.

5. Make the shared edit in `app/request_logging.py`. Import the capture function:

   ```python
   from app.error_reporting import report_request_error
   ```

   Call it as the first line of the `except Exception as exc:` branch in `RequestLoggingMiddleware.__call__`, before any other line in that branch:

   ```python
           except Exception as exc:
               report_request_error(exc, scope)
               error_type = type(exc).__name__
   ```

   Do not change the 500 response body or the two `ResponseAbortedError` raises. The `X-Request-ID` response header links the log line and the Sentry event.

6. Make the shared edit in `app/main.py`. Import the wrapper and wrap the existing lifespan:

   ```python
   from app.error_reporting import with_error_reporting

   app = FastAPI(
       ...,
       lifespan=with_error_reporting(lifespan),
   )
   ```

   The SDK starts when the app starts, not when `app.main` is imported. Tests that import the app send nothing.

7. Add the `[sentry]` table to `config/app.toml`:

   ```toml
   [sentry]
   # Shown on each error event. render.toml sets the deployed value.
   environment = "development"
   ```

   Add it to `config/render.toml` with the deployed name:

   ```toml
   [sentry]
   environment = "production"
   ```

8. Add the DSN name to `.env.example` with an empty value:

   ```text
   # Error reporting: the DSN of this app's own Sentry project. Leave it empty
   # here, so local runs and tests send nothing. Set it in the host settings.
   SENTRY_DSN=
   ```

9. Declare the DSN in `render.yaml` under the web service's `envVars`, with no value:

   ```yaml
         # Error reporting. Empty or missing means off.
         - key: SENTRY_DSN
           sync: false
   ```

   Render sets `RENDER_GIT_COMMIT` on each deploy. Do not declare it.

10. Update the host guard tests, if the app has them. A new Bootstrap app has neither list, so skip this step for it:
   - If `tests/unit/test_render_blueprint.py` has `ALLOWED_ENV_KEYS`, add `"SENTRY_DSN"` to it.
   - If `tests/unit/test_config_files.py` has `ALL_SETTINGS`, import `SentrySettings` from `app.error_reporting` and add it to the list.

11. Run the checks in [Verify](#verify). Review the diff and record the install (see [Install record](#install-record)).

The SDK ships a `SETUP_CHECKLIST.md` that tells coding agents to turn on tracing and logs. Do not follow it. Do not add `traces_sample_rate`, `send_default_pii`, `LoggingIntegration`, `AsyncioIntegration`, or other integrations. The recipe sets an SDK option that stops this prompt.

## Configuration

| Setting | Where | Value |
| --- | --- | --- |
| `SENTRY_DSN` | Host secret settings | The DSN of this app's own project. Empty or missing means off. |
| `RENDER_GIT_COMMIT` | Set by Render | Sent as the release. When it is not set, the SDK uses `SENTRY_RELEASE` or the local Git commit, if either is present. |
| `environment` | `[sentry]` in `config/*.toml` | For example `development`, `sandbox`, or `production`. When it is empty, the SDK uses `SENTRY_ENVIRONMENT` if it is set, or else `production`. |
| `send_user_email` | `[sentry]` in `config/*.toml` | `false` (default) or `true`. See [Send the user's email](#send-the-users-email). An environment variable cannot set it. |

A malformed DSN, such as one with an invalid port, logs one warning with the error type only and leaves reporting off. The app starts as usual. A failure inside error reporting never changes a response or replaces the original error. The middleware still sends its JSON 500 and writes its log line.

### Send the user's email

By default, Sentry gets only the per-app user hash. To see who hit an error, set `send_user_email = true` in the `[sentry]` table of the deployed config file (`config/render.toml` on Render). Each request event then has the signed-in person's email in the Sentry user field. The email comes from Bootstrap's `app.telemetry.current_actor_email()`. It is set for the browser session, the phone app, and database agent keys. A request with no signed-in person, a refused request, and a break-glass agent key from `AGENT_CREDENTIALS` send no email.

Email addresses in the exception message are still removed, including the signed-in person's own address. Only the user field holds the email.

Turn it on only when the people who use the app agree to it. The Recipes Sandbox turns it on, so its testers' emails show in Sentry. If you turn it on in another app, also list user emails in that app's privacy notice.

## What is reported

The recipe reports each failure once:

| Failure | Events |
| --- | --- |
| A route raises an error before the response starts | 1 |
| A streamed response or a `BackgroundTasks` function fails after the response starts | 1 |
| App startup fails in the lifespan | 1, then the error stops the app |
| A detached `asyncio` task fails, with the callback attached | 1, without request tags |
| A route raises `HTTPException`, including a deliberate 503 | 0 |
| The client disconnects | 0 |
| A route in a mounted Starlette or FastAPI sub-app raises an error | 1 |
| An error at import time, before the lifespan starts | 0 |
| A WebSocket route raises an error | 0 |

ERROR log lines do not make events. A 5xx response that a route returns without an exception does not make an event.

The recipe's capture call in the request middleware makes every request event. The recipe drops the events that the SDK's own ASGI wrapper makes, because those events do not have the request's values removed or its tags. So an error outside the request middleware, such as an error in a WebSocket route, makes no event. Bootstrap has no WebSocket routes. If you add one, add a capture for it and a test that counts its events.

Each request event has three tags from the shared request context: `request_id`, `caller_kind`, and `user_hash` for a signed-in caller. The Sentry user ID is the same hash. The Sentry user field never holds an IP address or the raw Google subject. It holds an email address only when `send_user_email` is `true`.

## What is sent and what is removed

The event holds the exception type, the exception message, the stack frames with their source lines, the route template, the tags, the environment, and the release. A failure before routing has no route template, so its event has no route name.

The recipe turns off all automatic collection: request bodies, headers, cookies, query strings, frame variables, breadcrumbs, sessions, and tracing. It also turns off Spotlight, so a `SENTRY_SPOTLIGHT` setting adds no second destination. A final filter removes any request data, breadcrumbs, frame variables, trace IDs and baggage from the caller's headers, a raw URL used as the route name, and user fields other than the hash and the opt-in email.

The exception message is sent so you can debug. The recipe replaces these access secrets in it:

- Agent keys (`agk.<id>.<secret>`) and mobile session tokens (`mbl1.<secret>`).
- `Bearer` tokens, `Cookie:` and `Set-Cookie:` header text, and `session=` values, also when the value is in quotes.
- Credentials in URLs, such as a database URL or a Sentry DSN. The recipe removes everything between `://` and the last `@` of the URL. A URL with an `@` in its path also loses its host.
- Password values: `password=` and `pwd=` in connection strings, with or without spaces around `=`, compound names such as `db_password=`, `password: ...` in config text, and `"password": "..."` in JSON text. A quoted value is removed up to its first unescaped closing quote, or to the end of the line if the quote is not closed. A value never continues onto the next line. In plain text such as `password: too short`, the word after the colon is also removed, because the filter removes too much rather than too little.
- The raw Google subject (`google:<subject>`). App user IDs use this form, so a database error about a user loses it too.
- The current request's credentials, wherever they appear: each cookie value, the `Authorization`, `X-CSRF-Token`, and actor headers, and the decoded session contents.
- Email addresses, on browser, phone app, CLI, and MCP requests: `name@domain` with a dot in the domain or an IP address in brackets. The `@` can also be `%40`, `&#64;`, `&#x40;`, or the fullwidth `＠`. A quoted name such as `"a b"@example.com` and a domain with no dot such as `user@localhost` are not removed. An email address is not an access secret, but the recipe removes it so that no user's email reaches Sentry. A database error about a user loses the address too. Find the user from the `user_hash` tag or the matching log line.
- The values of the app's secret settings: environment variables and `.env` entries whose names end in `_SECRET`, `_KEY`, `_TOKEN`, `_PEPPER`, `_PASSWORD`, `_DSN`, `_URL`, `_CREDENTIALS`, or `_CODE` (this includes `DATABASE_URL`). Values shorter than 8 characters are not replaced. Public URL settings, such as `RENDER_EXTERNAL_URL`, are also replaced. This costs some debug detail and leaks nothing.

Other text in the message reaches Sentry as it is. This can include app data or an AI prompt. A database error can include the other values of its query. A token with no known prefix or label, which is not one of the values above, cannot be found and is sent as it is.

## Report background task failures

Bootstrap starts no background tasks. If you add a detached task that no code awaits, attach the callback:

```python
import asyncio

from app.error_reporting import report_task_failure

task = asyncio.create_task(send_digest())
task.add_done_callback(report_task_failure)
```

Use it only for detached tasks. On a task that a caller awaits, the callback runs before the caller can handle the error, so it reports a handled error. A task that catches its own errors reports nothing. With reporting on, the callback also writes one ERROR log line with the error type. With reporting off, it does nothing, and asyncio logs the failure as usual.

## Verify

From the app root, with the development dependencies installed:

```sh
.venv/bin/python -m pytest -q --confcutdir=tests/unit tests/unit/test_error_reporting.py tests/unit/test_error_reporting_redaction.py tests/unit/test_error_reporting_capture.py
.venv/bin/python -m pytest -q
.venv/bin/ruff check app/error_reporting.py app/error_reporting_redaction.py app/error_reporting_check.py tests/unit/error_reporting_support.py tests/unit/test_error_reporting.py tests/unit/test_error_reporting_redaction.py tests/unit/test_error_reporting_capture.py
```

The recipe tests use an in-memory transport and send nothing off the machine. They clear `SENTRY_DSN` and run outside the app root, so the local `.env` does not apply. One test points the DSN at a local listener on `127.0.0.1` that accepts no connection. It checks that an unreachable Sentry adds no latency and that shutdown waits no more than the timeout.

After deploy, run the check command in the deployed app's shell (on Render, the service's **Shell** tab):

```sh
python -m app.error_reporting_check
```

It queues one event tagged `check: sentry-errors` and prints the event ID. The SDK sends the event from a background thread, so the command cannot confirm that Sentry received it. Find the event in the app's Sentry project by its ID. Without a DSN, or if the SDK drops the event, it prints the reason and exits with code 1. The first check event makes a new issue, so the new-issue rule should also email you. Do not add a route that raises an error on purpose. Anyone could call it and use up the quota.

## Install record

In `.recipes/installed.json`, use `"sentry-errors"` as the key and `"version": "0.1.1"`. Set `choices` to `{"environment": "<the [sentry] environment value on the host>"}`. Record the seven owned files with `"kind": "owned"`. Record these shared files with `"kind": "shared"` and an `"integration"` field:

| File | Integration |
| --- | --- |
| `app/request_logging.py` | Error capture call in the request middleware |
| `app/main.py` | Lifespan wrapper for error reporting |
| `pyproject.toml`, `uv.lock` | `sentry-sdk` dependency |
| `config/app.toml`, `config/render.toml` | `[sentry]` table |
| `.env.example`, `render.yaml` | `SENTRY_DSN` name |
| `tests/unit/test_render_blueprint.py`, `tests/unit/test_config_files.py` | Guard test entries |

Use the actual catalog and app commits and the installed SHA-256 hashes, in the [catalog record format](../../README.md#record-and-update-a-recipe). Do not put the DSN in the record.

## Roll back

1. Remove `SENTRY_DSN` from the host settings and restart the app. Reporting stops at once.
2. Revert the shared edits, then remove the owned files. Remove the dependency with `uv remove sentry-sdk` and commit `pyproject.toml` and `uv.lock` together. Compare installed hashes with local edits first.
3. Remove the recipe's install record.
4. Events already in Sentry stay for the plan's retention period (30 days on the free plan). Delete the Sentry project to delete them sooner.

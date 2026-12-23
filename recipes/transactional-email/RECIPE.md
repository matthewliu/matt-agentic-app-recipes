# Transactional email

Version `0.2.0`. Send a plain-text email from a backend event through Resend. Start with the example account notice. Use the test sender to inspect the message without delivering email.

A message can carry extra headers, for example `List-Unsubscribe` for the [lifecycle email recipe](../lifecycle-email/RECIPE.md). The sender address is app configuration. Only the API key comes from the environment.

## Prerequisites

The app needs a Python 3.12 or newer backend and HTTPX 0.27 or newer. Bootstrap already includes HTTPX, pytest, and pytest-asyncio. The app can use this recipe with its existing sign-in provider.

## Install

1. Create a branch in the app. Record the catalog and app commits before copying files.
2. Copy these recipe files from `overlay/` to the same paths in the app.

   | Destination | Purpose |
   | --- | --- |
   | `app/services/transactional_email.py` | Send a notice through Resend or capture it with the test sender. |
   | `tests/unit/test_transactional_email.py` | Verify message creation, the HTTP request, and failure handling without live delivery. |

3. Review the host code that handles the app event. Add the send call there. Use a recipient address the app has on record and give the email a delivery ID. Each distinct email needs a distinct ID. A new Bootstrap app has no account event. If the app has no event yet, do not add a call site. Add it when the event exists.
4. If the app has an `.env.example`, list `RESEND_API_KEY` there with an empty value. Declare the key in `render.yaml`. Add the sender address to `config/app.toml` and to `config/render.toml`. See "Configure Resend".
5. Run the recipe tests and affected app tests. Review the diff and record the installed recipe using the [catalog format](../../README.md#record-and-update-a-recipe).

If a destination already exists, compare it with the recipe and resolve any overlap before copying. A repeat install at the same catalog commit with matching files requires no changes. For an upgrade, compare both recipe versions and review shared app edits separately.

## Configure Resend

[Verify a sender domain](https://resend.com/docs/dashboard/domains/introduction) and [create a sending API key](https://resend.com/docs/dashboard/api-keys/introduction).

| Setting | Where | Value |
| --- | --- | --- |
| `RESEND_API_KEY` | Backend environment (secret) | A Resend API key with permission to send email. |
| `from_address` | `[email]` in `config/app.toml` and `config/render.toml` | An address on a verified domain, such as `Product <notices@example.com>`. |

Set the API key in the host's secret settings. On Render, declare it in `render.yaml` under the web service's `envVars`, then set the value in the dashboard:

```yaml
      - key: RESEND_API_KEY
        sync: false
```

For local development, put the key in the app's gitignored `.env` and include `--env-file .env` when starting Uvicorn. Keep the app's other launch options, including `--no-access-log`. `ResendSender.from_env` reads the key from the process environment. A CLI command or a script that does not load `.env` does not see the key.

Keep the sender address in the checked-in config files, so a reviewer approves each change. Add this class to `app/config.py`. That file already imports `ClassVar` and `FileConfigSettings`:

```python
class EmailSettings(FileConfigSettings):
    config_section: ClassVar[str] = "email"

    from_address: str = ""


email_settings = EmailSettings()
```

Add the `[email]` table to `config/app.toml` for local runs and tests:

```toml
[email]
from_address = "Product <notices@example.com>"
```

Add it to `config/render.toml` too. On Render the app reads only `config/render.toml`. If `[email]` is only in `config/app.toml`, `from_address` is empty on Render and every send raises `EmailConfigurationError`. Local tests do not detect this.

```toml
[email]
# An address on a verified Resend domain.
from_address = "Product <notices@example.com>"
```

Pass the value to the sender: `ResendSender.from_env(client, from_address=email_settings.from_address)`. Use `RecordingSender` for local checks that do not send email.

## Send an account notice

Call the sender after the app commits the event that requires the notice. For repeated sends, reuse a dedicated HTTPX client for the life of the backend process. This example opens a client for one event.

```python
import httpx

from app.config import email_settings
from app.services.transactional_email import ResendSender, send_account_notice


async def notify_account_update(recipient: str, event_id: str) -> str:
    async with httpx.AsyncClient() as client:
        sender = ResendSender.from_env(client, from_address=email_settings.from_address)
        return await send_account_notice(
            sender,
            delivery_id=f"account-notice/{event_id}",
            recipient=recipient,
            notice_text="Your account settings changed.",
        )
```

Use a stable internal event ID without personal data. Reuse the delivery ID and the original email fields when retrying the same event. Resend [keeps its idempotency key for 24 hours](https://resend.com/docs/dashboard/emails/idempotency-keys). After that window, a retry can send a duplicate.

A returned ID means Resend accepted the request. Check delivery status in Resend when you need confirmation. If configuration is missing, the sender raises `EmailConfigurationError`. An invalid delivery ID raises `ValueError` before the request. If the request fails or the response is invalid, it raises `EmailDeliveryError`. Keep the send call in backend code and handle the error there. Log the error type and the app event ID when needed.

## Extra headers

Set `EmailMessage.headers` to a tuple of `(name, value)` pairs. The sender sends them to Resend in the `headers` field. A message with no headers sends no `headers` field.

The sender refuses these headers with `ValueError`, before the request:

- A name with a character other than a letter, a digit, or a dash, or a name longer than 64 characters.
- The same name twice, in any letter case.
- A value with a line break, a control character, or a non-ASCII character, or a value longer than 2000 characters.
- An empty value, or a value of only spaces.
- A name that the message fields already set or that could add a recipient or change routing: `To`, `Cc`, `Bcc`, `From`, `Sender`, `Reply-To`, `Subject`, `Content-Type`, `Content-Transfer-Encoding`, `MIME-Version`, `Return-Path`, `Resent-To`, `Resent-Cc`, `Resent-Bcc`, `Resent-From`, and `Resent-Sender`.

These checks stop header injection when a header value comes from app data. `RecordingSender` runs the same checks.

## Verify

From the app root, with the development dependencies installed in `.venv`, run:

```bash
.venv/bin/python -m pytest -q tests/unit/test_transactional_email.py
.venv/bin/python -m pytest -q
.venv/bin/ruff check .
```

The second and third commands run the host suite and lint.

The tests use `RecordingSender` and HTTPX's mock transport. They require no Resend account or key. They cover the request shape, retries with one delivery ID, redacted errors, no redirects, extra headers, and refused headers.

## Upgrade from 0.1.0

1. `ResendSender.from_env` now requires `from_address`. It no longer reads `TRANSACTIONAL_EMAIL_FROM`. Move the value to the app config file and pass it in.
2. Remove `TRANSACTIONAL_EMAIL_FROM` from the host environment and `.env.example` after the new code is live.
3. `EmailMessage` has a new optional `headers` field. Existing calls need no change.

## Roll back

Disable the code that sends the notice. Revert the recipe changes after checking for edits made after install. Remove its settings if no other code uses them. Resend can still deliver a message it accepted before the rollback.

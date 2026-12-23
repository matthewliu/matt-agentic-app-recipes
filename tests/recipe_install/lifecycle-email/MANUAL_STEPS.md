# lifecycle-email: manual install steps

The fixture installs into an Expo Universal app from the [public Bootstrap pin](../bootstrap.toml). Copy the recipe's `overlay/` first. Apply the shared edits in `host.patch`. Set the first recipe migration to the app's single Alembic head before running migrations. The runner does this step.

| File | Edit |
| --- | --- |
| `app/config.py` | Define settings for `[lifecycle]` and the host's `[lifecycle_delivery]`. The delivery table sets `mode` and `allowed_recipients`. |
| `app/services/lifecycle_host.py` | Build the runtime, record a verified Google signup once per account, and return the account from the browser session. Provide a fake sender for local tests. |
| `app/main.py` | Build the runtime at startup and manage the runner in the app lifespan. Include the lifecycle router without the operator summary. |
| `app/routes/auth.py` | Record the verified signup in the Google callback. |
| `app/db/migrations/env.py` | Import `lifecycle_models` so Alembic sees the tables. |
| `config/app.toml` | Set the two email steps and set the local delivery mode to `fake` with an empty recipient list. |
| `config/render.toml` | Set the hosted policy with delivery off. |
| `tests/integration/test_lifecycle_host.py` | Test the signup and browser account adapter, and confirm the fake sender stays off with an empty recipient list. |
| `client/src/app/(app)/home.tsx` | Render `<EmailPreferencesLink />` below the heading. |

The recipe guide shows how to compose with customer sign-in and transactional email. This fixture uses the Google adapter in `host.patch` instead. It sends no provider email. When you use a real sender, set a verified origin and a recipient allowlist first.

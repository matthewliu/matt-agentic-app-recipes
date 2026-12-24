# stripe-checkout: manual install steps

The fixture installs into an Expo Universal app from the [public Bootstrap pin](../bootstrap.toml). Copy the recipe's `overlay/` first. Apply the shared edits in `host.patch`. Set the first recipe migration to the app's single Alembic head before running migrations. The runner does this step.

| File | Edit |
| --- | --- |
| `app/main.py` | Initialize the adapter from `[checkout].mode` in the app lifespan. Include the router under `/api`. |
| `app/db/migrations/env.py` | Import `checkout_models` so Alembic sees the tables. |
| `config/app.toml` | Add `[checkout]` with blank `mode` and price IDs. |
| `config/render.toml` | Add the same settings for the hosted app. |
| `.env.example` | Add empty entries for the Stripe secret key and webhook secret. |
| `client/src/app/(app)/home.tsx` | Render `<BillingLink />` below the heading. |

Install step 4 is not in `host.patch`. The fixture runs the guide's `uv add stripe==17.1.0` (`[[dependencies]]` in `install.toml`), which edits `pyproject.toml` and `uv.lock`. The runner then installs with `uv sync --locked --extra dev`. Each app writes its own `uv.lock` at create time, so a patch to it would not apply.

The fixture uses a blank mode and injects adapters in tests. To use `stripe_sandbox`, the sample startup code needs the keys in the process environment and an HTTPS origin. For a local run with secrets in `.env`, follow the recipe's Uvicorn instructions. For Render, add both secret declarations to the Blueprint as the recipe guide shows. The fixture does not deploy a service.

# Stripe sandbox Checkout

Recipe ID `stripe-checkout`, version `0.5.1-sandbox`.

Version 0.5.1-sandbox adds the Stripe SDK with `uv add` and commits `uv.lock`. Bootstrap apps use uv with a committed `uv.lock`. Their Docker build runs `uv sync --locked`, so the 0.5.0-sandbox step (`pip install`, no `uv.lock` update) failed the deploy. It also tells you to commit `pnpm-lock.yaml` after `pnpm install`. The recipe code does not change. An app on 0.5.0-sandbox runs `uv lock`, then commits `uv.lock`.

Add hosted Stripe **test-mode** Checkout for one-time purchases and subscriptions. The server selects the price, fixes the return URLs, and binds each payment source to an authenticated owner and billing account. Signed events grant access; refunds revoke only their source. Normal cancellation retains access through the paid period. The synthetic adapter remains available for offline tests.

The web screens run on Expo Universal. The install checks use synthetic signed events and an isolated Stripe transport. Use a Stripe sandbox to verify real Checkout and webhook delivery for your app.

## Compatibility and owned files

Install into an Expo Universal app with Google browser authentication and a database. The install fixture uses the [public Bootstrap pin](../../tests/recipe_install/bootstrap.toml). Customer auth and mobile purchases are optional. The backend needs Python 3.12 or newer, FastAPI, async SQLAlchemy, Alembic, and HTTPX.

Record the app and catalog commits before copying `overlay/` into an app branch. Inspect overlaps first. The recipe owns:

| Path | Purpose |
| --- | --- |
| `app/db/checkout_models.py` | Orders, account bindings, event receipts, and source grants. |
| `app/db/migrations/versions/recipe_checkout.py` | Original checkout/event schema. |
| `app/db/migrations/versions/recipe_checkout_grants.py` | Account bindings and source grants. |
| `app/db/migrations/versions/recipe_checkout_sandbox.py` | Durable provider reservations and return URLs. |
| `app/services/checkout.py` | Order reservation, event transactions, reconciliation, and access lookup. |
| `app/services/stripe_sandbox.py` | Hosted test-mode session creation, bounded HTTP transport, and event normalization. |
| `app/services/stripe_test_verifier.py` | Offline official SDK signature verification. |
| `app/routes/checkout.py` | Browser checkout/access and signed webhook routes. |
| `tests/integration/test_checkout_recipe.py` | Synthetic payment, refund, identity, and event tests. |
| `tests/integration/test_stripe_sandbox_recipe.py` | Hosted Checkout through the app with mock HTTP transport. |
| `client/src/app/(app)/billing/` | Expo routes for offers, success, and cancellation. |
| `client/src/recipes/stripe-checkout/` | Web billing screens and the optional phone entry. |
| `client/e2e/stripe-checkout.e2e.ts` | Browser checkout, return, and accessibility checks. |
| `tests/integration/test_checkout_sqlite_migration.py` | Recipe migrations on the host's SQLite test database. |

The catalog-only `checks/postgres_check.py` verifies migrations and concurrency in a disposable database. The installed app has no catalog runtime dependency. Record recipe version, selected mode (the `[checkout].mode` value in `config/app.toml`; a first install uses `""` or `mock`), catalog/app commits, and owned/shared hashes in `.recipes/installed.json` using the [catalog format](../../README.md#record-and-update-a-recipe). Hash the final shared edits too. Reinstalling matching files needs no change; inspect local edits or missing files before updating. Start with this record shape and include every owned and shared file:

```json
{
  "stripe-checkout": {
    "version": "0.5.1-sandbox",
    "catalog_commit": "<full catalog Git commit>",
    "app_base_commit": "<full app Git commit before integration>",
    "choices": {"mode": "stripe_sandbox", "api_version": "2024-06-20", "phone_checkout": false},
    "files": {
      "app/services/stripe_sandbox.py": {"sha256": "<installed SHA-256>", "kind": "owned"},
      "app/main.py": {
        "sha256": "<installed SHA-256>",
        "kind": "shared",
        "integration": "Checkout router and lifespan adapter"
      }
    }
  }
}
```

## Install into a standalone app

Use a Google Bootstrap app with `app.config.FileConfigSettings` and `config/app.toml`. Put recipe policy under `[checkout]`. Migrate an older app before installing this version.

1. Copy the owned files. In `app/main.py`, import `checkout` from `app.routes` and include `checkout.router` with `prefix="/api"` before any SPA fallback. Preserve the host's authentication, CSRF, scopes, and ownership checks.
2. Import `checkout_models` in Alembic's `env.py`. Its `Base` is the host's existing `Base`; retain other model imports and metadata. Inspect the single migration head with `.venv/bin/alembic -c app/db/migrations/alembic.ini heads` and set the original migration's `down_revision`, initially `002`, to it. The two later recipe migrations form one chain. Stop on duplicate revision IDs. If the command shows more than one head, another recipe already added a branch. Run `.venv/bin/alembic -c app/db/migrations/alembic.ini merge -m "merge recipe heads" heads` to create a merge revision. If your app predates the migration template and has no `script.py.mako`, write the revision in `app/db/migrations/versions/`. Use a `down_revision` tuple of all heads and empty `upgrade()` and `downgrade()` functions. Change only the `down_revision` of the recipe's first revision that no database has applied. Keep the recipe's later revisions chained as shipped. Never edit a revision that a database has already applied. A reviewer approves a merge revision before it reaches a shared database.
3. Run the host's migration command. A fresh installation applies all three migrations. The grant migration refuses nonempty orders from the earlier summary-only prototype: those records need verified source reconciliation. The sandbox migration accepts existing source-grant installations and preserves their paid bindings. Adding customer auth does **not** require discarding paid orders or rerunning the prototype reconciliation.
4. Add the Stripe SDK with uv. Run these commands from the app root:

   ```sh
   uv add stripe==17.1.0
   uv sync --locked --extra dev
   ```

   `uv add` writes the pin to `pyproject.toml` and updates `uv.lock`. `uv sync` installs the app again with its dev tools. Do not use `pip install`: it does not update `uv.lock`. Commit `pyproject.toml` and `uv.lock` together. The app's Dockerfile and CI run `uv sync --locked`, and they stop when the two files do not match. The signature verifier uses `stripe.Webhook.construct_event` locally; API requests use the host's HTTPX dependency. The standalone verification used `httpx==0.29.0`. No global Stripe client or global API key is configured.
5. Add `STRIPE_SECRET_KEY` and `STRIPE_WEBHOOK_SECRET` to `.env.example` with empty values. Declare both in `render.yaml` under the web service's `envVars` with `sync: false`, and set the values in the Render dashboard only for `stripe_sandbox`. Put policy in the `[checkout]` table of `config/app.toml` and `config/render.toml`. Initialize the selected adapter during the existing app lifespan. Missing sandbox settings or invalid keys/URLs must fail startup. An unset mode disables billing routes; an unknown mode must not enable them.

```toml
[checkout]
# Empty disables billing routes. "mock", "stripe_test", or "stripe_sandbox".
mode = ""
once_price_id = ""
monthly_price_id = ""
```

On Render the app reads only `config/render.toml`. A value that is only in `config/app.toml` is empty there. An empty `mode` is the safe default. Use `mock` for local runs.

```yaml
      - key: STRIPE_SECRET_KEY
        sync: false
      - key: STRIPE_WEBHOOK_SECRET
        sync: false
```

| Setting | Where | Meaning |
| --- | --- | --- |
| `mode` | `[checkout]` in TOML | `mock`, `stripe_test` (offline official verifier), or `stripe_sandbox` (hosted Checkout). |
| `STRIPE_SECRET_KEY` | Server environment (secret) | Sandbox `sk_test_…` secret key. Live and publishable key prefixes are rejected before requests. |
| `STRIPE_WEBHOOK_SECRET` | Server environment (secret) | Dedicated sandbox endpoint `whsec_…` signing secret. |
| `once_price_id` | `[checkout]` in TOML | Existing test Price for one-time mode. |
| `monthly_price_id` | `[checkout]` in TOML | Existing test recurring Price. |
| `[auth].app_base_url` | `[auth]` in TOML | Exact HTTPS app origin, without a path, port, or trailing slash. |

`stripe_sandbox` requires an HTTPS origin. The local `config/app.toml` sets `app_base_url = "http://localhost:8000"`, so local sandbox startup fails unless you use an HTTPS tunnel origin.

Keep these settings on the API server. `DATABASE_URL` also stays backend-only. Prices have no mode prefix that proves they are test data; the adapter retrieves each configured Price and requires `livemode: false`, active status, matching amount/currency, and the correct one-time/recurring type before creation.

Add this initialization inside the host lifespan, before serving requests:

```python
import os
import secrets

from app.auth.middleware import base_url
from app.routes.checkout import checkout_settings
from app.services.checkout import CatalogItem, MockCheckout
from app.services.stripe_sandbox import StripeSandboxCheckout
from app.services.stripe_test_verifier import StripeTestVerifier

mode = checkout_settings.mode
if mode == "stripe_sandbox":
    origin = base_url()
    if origin is None:
        raise ValueError("Configure the app origin before starting Checkout")
    app.state.checkout_provider = StripeSandboxCheckout(
        catalog={
            "pilot_once": CatalogItem(
                checkout_settings.once_price_id, "payment", 101, "usd", "pilot_premium"
            ),
            "pilot_monthly": CatalogItem(
                checkout_settings.monthly_price_id, "subscription", 202, "usd", "pilot_premium"
            ),
        },
        secret_key=os.environ["STRIPE_SECRET_KEY"],
        webhook_secret=os.environ["STRIPE_WEBHOOK_SECRET"],
        app_origin=origin,
        success_url=origin + "/billing/success",
        cancel_url=origin + "/billing/cancel",
    )
elif mode in {"mock", "stripe_test"}:
    signing_material = secrets.token_hex(32).encode("ascii")
    app.state.checkout_mock = MockCheckout(
        catalog={
            "pilot_once": CatalogItem("price_mock_once", "payment", 101, "usd", "pilot_premium"),
            "pilot_monthly": CatalogItem(
                "price_mock_monthly", "subscription", 202, "usd", "pilot_premium"
            ),
        },
        signing_secret=signing_material,
        sdk_verifier=StripeTestVerifier(signing_material) if mode == "stripe_test" else None,
    )
elif mode:
    raise ValueError("Unknown checkout mode")
```

This example reads the two secrets from `os.environ`. The host settings load `.env` into the settings classes, not into `os.environ`. With the keys only in `.env`, `stripe_sandbox` startup fails with `KeyError`. Start Uvicorn with `--env-file .env` so the keys reach the process environment. On Render, the dashboard values are in the process environment.

The example amounts are illustrative integer minor units. Configure matching approved test Prices or change the server catalog amounts to match them. The adapter allows cards only, quantity one, and uses `customer_creation=always` for one-time Checkout. Subscription Checkout creates its customer through Stripe's subscription flow. Repeated purchases may create separate customers; this release does not consolidate them.

## Add the billing screens

1. Import `BillingLink` from `@/recipes/stripe-checkout/billing` in `client/src/app/(app)/home.tsx`. Render `<BillingLink />` in the signed-in screen. Set `[checkout].mode` to `"mock"` for a local test. No payment is taken in this mode.
2. Open `/billing` after browser sign-in. It shows the one-time and monthly test offers. The browser uses the app's session and CSRF token. A retry of the same offer on the same page uses the same request key.
3. Set the Stripe success URL to `/billing/success` and the cancel URL to `/billing/cancel` on the app's HTTPS origin. The examples above set both. Both pages read verified access from `GET /api/billing/access`. Only a verified Stripe event can grant paid access.

The phone entry starts off. To offer browser checkout from the phone, set `phoneCheckoutEnabled` in `client/src/recipes/stripe-checkout/config.ts` and build the client with `EXPO_PUBLIC_API_URL` set to the app's HTTPS origin. Only enable it for approved offers. The link opens the app's billing page in the system browser. The person may need to sign in there again. The phone bearer and agent keys cannot use the billing API.

Check the store's payment and external-link rules for the type of purchase and the markets where the app ships before you enable the link. Digital goods may require the store's billing system. [Apple App Review Guidelines](https://developer.apple.com/app-store/review/guidelines/#payments) and [Google Play payments policy](https://support.google.com/googleplay/android-developer/answer/9858738).

The server sets the price, return URLs, and account metadata. The success URL needs no session ID or redirect parameter. The web client opens only an HTTPS URL on `checkout.stripe.com` from the server response.

Synthetic startup signing bytes are not provider credentials. They change across restarts and workers; a repeatable multi-worker mock fixture must inject the same synthetic bytes. Tests inject their adapters and never make network requests.

## API version and endpoint setup

The supported request and snapshot-event version is **`2024-06-20`**. Every API request sends this `Stripe-Version`; configure the sandbox webhook endpoint to emit the same version. Versioned Stripe documentation confirms the Checkout parameters and the pre-Basil Invoice fields used here, including `subscription`, `payment_intent`, and `lines.data[].price`. The actual account's endpoint version and delivered events have **not** been confirmed. Record them during provider activation; refuse activation if this exact snapshot version cannot be selected. This adapter does not claim current-version or thin-event compatibility. See the versioned [Checkout API](https://docs.stripe.com/api/checkout/sessions/create?api-version=2024-06-20) and [Invoice API](https://docs.stripe.com/api/invoices/object?api-version=2024-06-20).

Configure only these events at `/api/billing/webhook`: `checkout.session.completed`, `checkout.session.async_payment_succeeded`, `invoice.paid`, `customer.subscription.updated`, `customer.subscription.deleted`, `refund.created`, and `refund.updated`. Provision the endpoint and Prices separately. The adapter creates Checkout sessions; Stripe creates customers through Checkout.

The webhook accepts one `Stripe-Signature` header and at most 64 KiB. It verifies the exact body bytes before JSON parsing, with the official SDK and a five-minute timestamp window in both directions. Multiple `v1` signatures support rotation. Events must declare `livemode: false`, the pinned version, and no Connect account. The sandbox adapter rejects unsupported event types and object shapes, foreign application/on-behalf-of objects, and live objects. It normalizes expandable customer, subscription, and payment references into IDs before applying the grant reducer. Synthetic mode retains its earlier ignored-event behavior. See Stripe's [signature guidance](https://docs.stripe.com/webhooks/signature).

## Durable creation and recovery

`POST /api/billing/checkout` accepts only `item_key` and `request_key`. The server commits an order containing the owner, price, mode, amount, currency, feature, return URLs, and reservation time **before** provider I/O. Reusing the key with another item returns `409`. Matching retries use the same persisted order and provider idempotency key, including across process restarts or changes to the configured return URLs. A known session is returned without another create. A request from another owner has its own key namespace.

Provider calls have a ten-second total timeout per attempt and at most two attempts, separated by 100 ms. Transport failures, 409, 429, and selected 5xx responses can retry; terminal responses do not. Ambiguous failures retain the order with a null session ID. Retry that original request key; the browser must not rotate it after a timeout.

The automatic create window ends **23 hours after reservation**, with the deadline checked again immediately before each POST. Stripe may discard v1 idempotency keys after 24 hours; retrying after retention could create a second session. After this cutoff the service returns `409 checkout_reconciliation_required` and sends no create. It also refuses to reinterpret a mock order as a hosted order. See [Stripe's idempotency retention contract](https://docs.stripe.com/api/idempotent_requests).

Recover an uncertain order through an authorized server-side operator procedure:

1. Keep its original request key and order. Locate the existing sandbox session using its `client_reference_id`/`metadata.order_id` in provider records. Do not start another create merely because its response was lost.
2. Call `reconcile_checkout(db, app.state.checkout_provider, order_id, session_id)` from trusted app maintenance code. This function is not exposed as a browser route. It retrieves the known session and verifies its order/owner/account/price metadata, amount, currency, mode, line item, card method, and original return URLs before binding it.
3. Redeliver the supported signed events after binding. Reconciliation itself grants no access. A completed/expired session may have no redirect URL; that does not prevent binding it for webhook recovery.
4. If no existing session can be established, keep the order unresolved until the operator can prove its state. There is no automatic new-create fallback. Reconcile missing payments or refunds through authenticated provider records and signed event redelivery, not browser claims.

A webhook that arrives before the create response is saved returns `409` without a receipt and can retry after recovery. The event ledger uses a unique event ID. Receipt insertion, order locking, and grant changes share a transaction; any failure rolls all three back. Same-ID/same-content delivery returns `duplicate`; changed content returns `409`. Canonical JSON hashes tolerate whitespace changes. Postgres row locks serialize separate events for one order. Concurrent hosted starts use the same Stripe idempotency key. The app releases the database connection during Stripe calls and locks the order only when it saves the result.

## Account ownership and optional customer auth

The host authenticates the browser before checkout. Any Authorization header is refused, so CLI, MCP, native session tokens, and purchase credentials gain no billing authority. Browser writes retain host CSRF checks. Customer-auth sessions can use the host's optional `validate_token` integration. Billing routes stay out of OpenAPI.

`CheckoutOrder.account_id` retains the original host owner key. `CheckoutAccount` maps it to the stable personal billing account. Standalone installs use the owner ID as the opaque account ID. Clients cannot choose either binding. The service validates the account resolver even on a retry of an existing checkout.

When adding customer auth to a paid standalone installation, preserve its existing billing binding. An app integration can use this resolver with either adapter:

```python
from app.db.checkout_models import CheckoutAccount
from app.services.customer_identity import CUSTOMER_OWNER_PREFIX, account_for_owner


async def billing_account(db, authenticated_owner_id):
    binding = await db.get(CheckoutAccount, authenticated_owner_id)
    if binding:
        return binding.account_id
    if authenticated_owner_id.startswith(CUSTOMER_OWNER_PREFIX):
        return (await account_for_owner(db, authenticated_owner_id)).id
    # A host user keeps a billing account of their own, as in a standalone install.
    return authenticated_owner_id


# Pass account_resolver=billing_account when constructing the checkout adapter.
```

The service owns and commits this transaction. Existing paid bindings continue to serve access, while new customer owners receive customer-account UUIDs. From customer-auth `0.6.0-pilot`, a customer owner ID is `customer:<UUID>` and never equals a host owner ID such as `google:<sub>`. A host user and a customer who use the same Google account or email address are separate owners with separate billing accounts. Their grants do not mix. A resolver that instead returns a different ID for an existing binding gets `409 account_binding_conflict`; it cannot silently reassign grants. To change a binding, first prove the same owner controls both accounts, inventory the affected orders and grants, and prepare an app-specific transactional migration with collision checks, backup, and access verification. No automatic account remapping ships here. Keep Google subjects and app data ownership unchanged. Use the retained billing account ID when reading grants or composing access with mobile purchases; do not assume it equals the newly created customer-account UUID.

`grant_snapshots(db, account_id)` returns `provider`, `source_id`, `account_id`, `owner_id`, `feature_key`, `valid_until`, and `revoked_at`. Authenticate and resolve the billing account first. Both synthetic and sandbox Stripe grants retain provider name `stripe_test`. One-time sources are Checkout session IDs; recurring sources are paid invoice IDs. A null `valid_until` means durable one-time access. A non-null `revoked_at` removes only that source. `GET /api/billing/access` returns the browser's current feature set and retained billing account ID.

The optional mobile recipe uses provider `ios` and individual store transaction IDs. The host may union unrevoked, unexpired snapshots using the same billing-account mapping and feature key. Neither recipe imports the other, and neither payment provider can revoke the other's source. No app resource consumes grants automatically: add the feature check alongside the host's authentication, scopes, and ownership checks.

## Payment behavior

| Verified event | Result |
| --- | --- |
| Paid one-time completion or asynchronous success | Match stored session, binding metadata in sandbox mode, mode, amount, currency, customer, and payment ID. Create one durable source grant. |
| Unpaid completion or a browser return | Grant nothing. |
| Subscription completion | Bind customer/subscription; grant nothing until a paid invoice. |
| `invoice.paid` | Require the bound customer/subscription, paid status without an out-of-band payment, exact amount/currency, unique payment ID, and one non-prorated line for the configured price at quantity one. Grant through that line's period end. |
| Subscription update/deletion | Record state without extending or revoking already-paid grants. Cancellation retains the paid period. |
| Successful full refund | Match the source payment ID, amount, and currency; revoke only that source. Payment replay cannot clear revocation. Pending/failed refunds have no effect. |

Unbound invoices, subscription updates, and refunds return `409` without a receipt so they can retry after their payment/binding arrives. Source IDs and payment bindings are immutable. Late invoices cannot shorten the historical paid-through summary. Effective access comes from individual grants, so refunding a longer renewal can leave only a shorter paid period. Tests cover renewal, both invoice arrival orders, cancellation, duplicate delivery, source refunds, and rejected owner/account/price mismatches.

Partial refunds, disputes, prorations, taxes, discounts, trials, delinquency overrides, and customer consolidation are not supported. Strict price/amount/line checks reject incompatible billing shapes. Review the app's policy before expanding these cases. See [Checkout fulfillment](https://docs.stripe.com/checkout/fulfillment) and [subscription events](https://docs.stripe.com/billing/subscriptions/webhooks).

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
pnpm --filter client test:a11y stripe-checkout.e2e.ts
```


From the independently installed app root:

```sh
.venv/bin/python -m pytest -q tests/integration/test_checkout_recipe.py tests/integration/test_stripe_sandbox_recipe.py tests/integration/test_checkout_sqlite_migration.py
.venv/bin/python -m pytest -q tests/
.venv/bin/ruff check .
.venv/bin/ruff check app/db/checkout_models.py app/db/migrations/versions/recipe_checkout*.py app/services/checkout.py app/services/stripe_sandbox.py app/services/stripe_test_verifier.py app/routes/checkout.py tests/integration/test_checkout_recipe.py tests/integration/test_stripe_sandbox_recipe.py
```

The focused tests exercise the normal generated app routes with fake Google sign-in and an isolated Stripe HTTP transport. They cover one-time/recurring cards, fixed URLs, live-key rejection before transport, raw signatures, wrong versions, durable retries and cutoff, reconciliation, response/metadata mismatches, source refunds, ordering, cancellation, and paid standalone account protection. The host suite checks Google sign-in, profiles, agent keys, CLI/MCP, and browser CSRF behavior. If customer auth is installed, also run its linking/composition test; run Expo suites when installed.

For Postgres, use a cached `postgres:16-alpine` image. From this catalog, run with the installed app's interpreter and absolute app root:

```sh
/path/to/app/.venv/bin/python recipes/stripe-checkout/checks/postgres_check.py --app-root /path/to/app
```

The harness never pulls an image or uses an existing database. It creates a run-owned container on a dynamic loopback port, checks upgrade and metadata, forces duplicate/distinct invoice transactions and hosted creates to overlap, checks downgrade refusal with sandbox history, verifies disposable rollback, and removes the container. Test-only hosted creation uses mock HTTP transport. No native build is needed for this recipe. The check uses the installed files and downgrades to the host head that precedes the checkout migrations.

Before a hosted demonstration, separately record the approved test Prices, endpoint version, dedicated signing secret, HTTPS return pages, a completed card payment and subscription, and one rejected event/action. Actual provider outcomes remain pending until those checks run. Keep all keys and payment evidence out of source, browser/mobile settings, and logs.

## Rollback

Unset `mode` and restart to disable routes. Retain account bindings, grants, orders, and receipts while deliveries can retry. The sandbox migration refuses downgrade while sandbox orders exist. On a disposable fixture only, remove its synthetic sandbox history before rehearsing downgrade to the inspected prior revision. Then remove owned files and shared wiring. Remove the SDK with `uv remove stripe` and commit `pyproject.toml` and `uv.lock` together. If later migrations depend on these revisions, use a new removal migration. Do not downgrade paid installations to the summary-only prototype or discard billing history to bypass migration checks.

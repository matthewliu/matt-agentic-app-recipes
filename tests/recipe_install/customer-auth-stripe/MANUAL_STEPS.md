# Customer auth and Stripe Checkout

Install both overlays on the pinned Expo host. Apply the customer-auth overlay first. The runner changes each first migration's parent to the current head and keeps later migration parents as shipped.

Apply the combined `host.patch` once. Standalone patches expect the pristine host, so they conflict when both edit the same lines. This fixture reads both standalone patches by hash to detect changes that need a new review.

| File | Combined edits |
| --- | --- |
| `.env.example` | Add empty Stripe placeholders. |
| `app/auth/middleware.py` | Resolve customer browser sessions. Preserve the Google and native auth paths. |
| `app/auth/mobile.py` | Admit the phone credential on the account and deletion handlers. |
| `app/cli/main.py` | Mount the `customers` commands. |
| `app/db/migrations/env.py` | Import the customer and checkout models so Alembic can see both sets of tables. |
| `app/main.py` | Mount both routers before the web fallback. Configure Checkout with the guide's customer-aware resolver. Leave customer enrollment off outside injected tests. Register the customer phone hooks, the account API, and the deletion worker. |
| `app/routes/auth.py` | Expose the customer browser's session. At logout, revoke it or the restore offer. |
| `app/routes/cli_login.py` | Refuse customer sessions on CLI key routes. |
| `client/e2e/a11y.e2e.ts` | Look for the "App owner? Sign in" link on the web sign-in screen. |
| `client/package.json` | Add `expo-apple-authentication`. |
| `client/src/analytics/page-view.ts` and `client/src/analytics/page-view.web.ts` | Allow the `/account` page label. |
| `client/src/app/(app)/home.tsx` | Keep the Account and Billing links. |
| `client/src/app/login.tsx` | Add the customer form to the sign-in screen. On the web, replace the owner's Google button with the "App owner? Sign in" link under the form. The link shares the page's redirect lock with the customer form. Pass `next` only when the query contains a valid path. |
| `config/app.toml` and `config/render.toml` | Keep both settings tables. Customer enrollment and real provider calls stay off. |
| `tests/integration/test_composed_checkout.py` | Check that both Checkout adapters use the combined account resolver. |

The existing customer test checks that a paid customer keeps access after linking and a host user with the same Google account gets a separate unpaid billing account. The fixture also runs the full app tests, Expo tests, web export, and the combined Alembic chain on disposable Postgres. The standalone workflow jobs still run their own Postgres harnesses. Neither job sends an email or starts a live Checkout session.

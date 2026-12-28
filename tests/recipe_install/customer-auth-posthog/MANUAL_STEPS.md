# Customer auth and PostHog install fixture

Install customer-auth first. Install PostHog second. Use one migration chain.

| Host file | Edit |
| --- | --- |
| `app/auth/middleware.py` | Publish customer identity only after the browser session and CSRF checks pass. |
| `app/auth/mobile.py` | Admit native credentials on the PostHog config and consent handlers, and on the account and deletion handlers. |
| `app/cli/main.py` | Mount the `customers` commands. |
| `app/db/migrations/env.py` | Register both recipe models on the host model registry. |
| `app/main.py` | Register customer sign-in, the account API, the deletion worker, and PostHog in the same app. |
| `app/routes/auth.py` | Accept `auth_method` `customer` in the session route. Route logout through `customer_auth.logout` for a customer session or a restore offer. |
| `app/routes/cli_login.py` | Add `customer` to the `app.auth` import. Call `customer.reject_session(claims)` first in `list_keys` and `revoke_key`. |
| `client/app.json` | Register the Expo localization plugin and turn off the iOS notification-open hook. |
| `client/e2e/a11y.e2e.ts` | Look for the "App owner? Sign in" link on the web sign-in screen. |
| `client/package.json` | Record the pinned PostHog SDKs, `expo-apple-authentication`, and the Expo dependency versions for this host. |
| `client/src/analytics/page-view.ts` | Add `"/account"` to `PageLabel`. |
| `client/src/analytics/page-view.web.ts` | Preserve the Account label and use the PostHog tracker. |
| `client/src/app/(app)/home.tsx` | Add an "Account" link before the sign-out button. |
| `client/src/app/_layout.tsx` | Mount the native analytics boundary inside the session provider. |
| `client/src/app/index.tsx` | Mark the public web replay area. |
| `client/src/app/login.tsx` | Import `CustomerAuth` and take `refresh` from `useSession()`. Render the form unless the status is `loading` or `not_configured`. On the web, the form then replaces the owner's Google button, and an "App owner? Sign in" link goes under the form. `start()` takes the page's redirect lock from `redirect-lock.ts`, and the link and the owner button are disabled while the lock is held. Pass `customerNext` only when the query contains a valid path. |
| `client/src/session/provider.web.tsx` | Clear the web analytics identity at sign-out. |
| `client/tests/analytics.test.web.ts` | Stub the PostHog path in the Umami tests. |
| `config/app.toml` | Select PostHog with a blank token and native replay disabled. |
| `config/render.toml` | Add the same `[customer_auth]` table. |
| `tests/integration/test_composed_customer_posthog.py` | Exercise the combined account and replay policies. |
| `tests/unit/test_analytics_config.py` | Select Umami in its tests. |

Use synthetic email codes for sign-in. Check the same analytics ID on web and phone. Verify that account consent belongs to the signed-in customer. This fixture sends no events to PostHog.

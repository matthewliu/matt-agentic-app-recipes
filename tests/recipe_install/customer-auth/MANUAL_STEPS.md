# customer-auth: manual install steps

The fixture copies the customer-auth overlay to a new Expo Universal app from the public Bootstrap pin. Then it applies `host.patch`.

The runner changes the first recipe migration's parent from `002` to the inspected host head.

| File | Edit | Guide source |
| --- | --- | --- |
| `app/auth/middleware.py` | Add `customer` to the `app.auth` import. Validate a customer session when the request has no `Authorization` header, before `require_configured()`. The `mobile` bearer branch stays. | Shared backend step 2. |
| `app/auth/mobile.py` | Add the three `app.routes.customer_account` handlers to `NATIVE_APP_OPERATIONS`. | Shared backend step 9. |
| `app/cli/main.py` | Import the `customers` commands and mount them. | Shared backend step 10. |
| `app/db/migrations/env.py` | Use `customer_models.Base.metadata` as the target metadata. | Shared backend step 5. |
| `app/main.py` | Import `customer_auth`, include its router after `auth.router`, and set `app.state.customer_runtime = None` before `async with delivery(app):`. The import line is split into a list, because the added name makes it longer than the line limit. Import `customer_mobile` from `app.auth` and call `customer_mobile.register(app)` after the runtime line. Import `customer_account`, include its router with the prefix `/api`, and add `customer_deletion.worker(app)` to the lifespan's `async with`. | Shared backend steps 1, 6, 8, 9, and 10. Gap: the guide does not say where the line limit splits the import. |
| `app/routes/auth.py` | Accept `auth_method` `customer` in the session route. Route logout through `customer_auth.logout` for a customer session or a restore offer. | Shared backend steps 3 and 4. |
| `app/routes/cli_login.py` | Add `customer` to the `app.auth` import. Call `customer.reject_session(claims)` first in `list_keys` and `revoke_key`. | Shared backend step 7. |
| `config/app.toml` | Add `[customer_auth]` with blank `mode` and `origin`, and the default `methods`. | Runtime configuration. |
| `config/render.toml` | Add the same `[customer_auth]` table. | Runtime configuration. |
| `client/e2e/a11y.e2e.ts` | Look for the "App owner? Sign in" link on the web sign-in screen, in place of the owner's Google button. | Frontend integration. |
| `client/package.json` | Add `expo-apple-authentication`. | Frontend integration. |
| `client/src/app/login.tsx` | Import `CustomerAuth` and take `refresh` from `useSession()`. Render the form unless the status is `loading` or `not_configured`. On the web, the form then replaces the owner's Google button, and an "App owner? Sign in" link goes under the form. `start()` takes the page's redirect lock from `redirect-lock.ts`, and the link and the owner button are disabled while the lock is held. Pass `customerNext` only when the query contains a valid path. | Frontend integration. |
| `client/src/app/(app)/home.tsx` | Add an "Account" link before the sign-out button, on every platform. | Frontend integration. |
| `client/src/analytics/page-view.ts` | Add `"/account"` to `PageLabel`. | Frontend integration. |
| `client/src/analytics/page-view.web.ts` | Add `"/account"` to `PageLabel`. | Frontend integration. |

Other gaps:

- A customer-only deployment shows "not set up" when any host Google setting is missing, and the login screen then hides the customer form. The guide states this; the fixture does not change the host gate.
- The Apple sign-in capability in `client/app.json` is not in the patch, because the default methods do not include Apple.
- The guide's secret lines for `.env.example` and `render.yaml` are not in the patch. CI does not deploy, and the tests set the pepper themselves.

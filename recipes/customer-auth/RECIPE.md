# Customer auth

Recipe ID `customer-auth`, version `0.8.0-pilot`.

Version 0.8.0-pilot adds phone sign-in, Apple sign-in, an account screen, and account deletion. Each sign-in method is now a module that you turn on in config. The default is email and Google, so an upgraded app offers the same methods as before. [Update from 0.7.x](#update-from-07x) has the steps.

Add customer accounts to a Google-mode Bootstrap app. Customers sign in with an email code, Google, Apple, or a text code to a phone number that they linked first. The overlay includes a sign-in and linking form for the website of the Expo Universal client. Customers can also start sign-in from the phone app. Verified methods resolve to an app-owned account UUID. The account's owner ID is `customer:<UUID>`, so it never equals a host owner ID such as `google:<sub>`. A matching contact email never joins accounts.

Install this recipe independently. It requires no Stripe, mobile purchases, transactional email, or lifecycle email recipe. Use the recording sender and mock Google transport for local verification. For an HTTPS app, inject a code sender and configure Google External. Account merging, unlinking, support-assisted recovery, and sign-up with only a phone number are outside this recipe.

## Compatibility and owned files

Use an app with the Expo Universal client in `client/`. The install fixture uses the [public Bootstrap pin](../../tests/recipe_install/bootstrap.toml). Its tests need `/api/me` and migration `004`. For an older web app from catalog commit `1862609`, keep the frontend and apply the backend upgrade below to get the CLI key fix. Use Python 3.12 or newer, FastAPI, async SQLAlchemy, Alembic, Authlib, HTTPX2, and the host's Google helpers and fake-Google fixtures. The form uses the client's React Native, React Native Web, NativeWind, and Jest setup.

Record the catalog and app commits before edits. Record the app's Alembic head before the copy, as step 5 of the shared backend integration shows. Review overlapping paths, then copy `overlay/` into the app branch. This recipe owns:

- `app/db/customer_models.py`
- `app/db/migrations/versions/recipe_customer_auth.py`
- `app/db/migrations/versions/recipe_customer_proofs.py`
- `app/db/migrations/versions/recipe_customer_methods.py`
- `app/services/customer_identity.py`
- `app/services/customer_deletion.py`
- `app/customer_methods/` (one module for each sign-in method, and the steps that they share)
- `app/auth/customer.py`
- `app/auth/customer_mobile.py` (copy it only for phone sign-in, step 8)
- `app/routes/customer_auth.py`
- `app/routes/customer_account.py`
- `app/cli/commands/customers.py`
- `tests/customer_fakes.py`
- `tests/integration/test_customer_auth_methods.py`
- `tests/integration/test_customer_auth_recipe.py`
- `tests/integration/test_customer_auth_phone.py` (copy it only for phone sign-in, step 8)
- `client/src/recipes/customer-auth/api.ts`
- `client/src/recipes/customer-auth/CustomerAuth.web.tsx`
- `client/src/recipes/customer-auth/CustomerAuth.tsx`
- `client/src/recipes/customer-auth/config.ts`
- `client/src/recipes/customer-auth/AccountSettings.web.tsx`
- `client/src/recipes/customer-auth/AccountSettings.tsx`
- `client/src/recipes/customer-auth/AppleMark.tsx`
- `client/src/recipes/customer-auth/native-apple.ts`
- `client/src/app/(app)/account.tsx`
- `client/src/app/delete-account.tsx`
- `client/tests/customer-auth-methods.test.web.tsx`
- `client/tests/customer-auth-methods.test.native.tsx`
- `client/tests/customer-auth.test.web.tsx`
- `client/tests/customer-auth.test.native.tsx`
- `client/tests/customer-auth-account.test.web.tsx` (copy it only with the recipe's `account.tsx`)

`checks/postgres_check.py` is a catalog check, not app runtime code. Record the version, source commits, settings choices, and SHA-256 of each copied file in `.recipes/installed.json`, using the [catalog format](../../README.md#record-and-update-a-recipe). The app owns its copied source. A repeat install must compare hashes and preserve local changes. Review each overlap before upgrading.

For example, an install record identifies `customer-auth` at `0.8.0-pilot`, the full catalog commit, the app commit before integration, and each owned path with its installed SHA-256 in `sha256`. To also record the catalog source hash, name the field `source_sha256`. Compute hashes from the actual files; do not copy another fixture's hashes. Keep shared edits in a separate reviewed list: middleware, auth routes, CLI key routes, `app/cli/main.py`, `NATIVE_APP_OPERATIONS` in `app/auth/mobile.py`, main router/startup, `pyproject.toml` and `uv.lock`, Alembic imports, `config/app.toml`, `config/render.toml`, `.env.example`, `render.yaml`, and the client files (`client/package.json`, `client/app.json` with Apple, `client/src/app/login.tsx`, `client/src/app/(app)/home.tsx`, `client/src/analytics/page-view.ts`, and `client/src/analytics/page-view.web.ts`).

If the app already has a screen at `client/src/app/(app)/account.tsx`, do not copy the recipe's file over it, and do not copy `client/tests/customer-auth-account.test.web.tsx`. Render `AccountSettings` from `@/recipes/customer-auth/AccountSettings` on that screen instead.

## Shared backend integration

First add the phone number library. The app imports it also while SMS is off:

```sh
uv add phonenumberslite==9.0.46
```

Commit `uv.lock` with `pyproject.toml`. The Apple module uses `pyjwt` and `cryptography`, which Bootstrap already installs.

Keep the host's existing auth and ownership code. Apply these changes after reviewing its current conventions:

1. In `app/main.py`, import `customer_auth` from `app.routes`. Include `customer_auth.router` before the SPA fallback.
2. In `app/auth/middleware.py`, import `customer` from `app.auth`. At the start of `validate_token`, after its docstring and before `require_configured()`, add:

   ```python
   if request.headers.get("authorization") is None and customer.has_session(request):
       return await customer.validate_session(request, db)
   ```

   The reference signature already has `db: AsyncSession = Depends(get_db)`. Preserve every Authorization-header branch, including the native app's `mobile` bearer branch, and the legacy session branch. An Authorization header prevents customer-cookie fallback. Do not add this branch to agent-key helpers, CLI approval pages, mobile issuance, or scope checks.
3. In `app/routes/auth.py`, import `customer` from `app.auth`, `customer_auth` from `app.routes`, `get_db` from `app.db.engine`, and `AsyncSession` from `sqlalchemy.ext.asyncio`. In `current_session`, change the condition that adds browser email and CSRF fields to `if claims["auth_method"] in {"session", "customer"}:`. Email may be absent for a customer session. The stable `user_id` is the customer account's owner ID, `customer:<UUID>`.
4. Add `db: AsyncSession = Depends(get_db)` to the host `logout` signature. Before its existing configuration check, add:

   ```python
   if customer.has_logout(request):
       return await customer_auth.logout(request, db)
   ```

   `has_logout` is true for a customer session and for a restore offer. After a sign-in to an account that waits for deletion, the browser holds only the offer. The host's own logout clears the cookie, but it does not end the offer in the database.

   Keep the legacy logout implementation. Customer logout revokes the database session even after customer enrollment is disabled.
5. Import `customer_models` from `app.db` in Alembic's `env.py`. Use `customer_models.Base.metadata` as `target_metadata`. This is the host's same `Base`; retain other installed model imports. Remove an unused old `Base` import. Inspect the host head before you copy `overlay/`, because the copied migrations add a second head. Run:

   ```sh
   .venv/bin/alembic -c app/db/migrations/alembic.ini heads
   ```

   Record the result. On a new install, set only `recipe_customer_auth.py`'s `down_revision` to that recorded head. The shipped file names `002`. Do not assume a number. Bootstrap adds migrations over time. `recipe_customer_proofs.py` and `recipe_customer_methods.py` follow it in order. Stop on a revision collision. After the copy and that change, run the command again. It must show one head, `recipe_customer_v3`.

   If the command shows more than one head before the copy, another recipe already added a branch. Run `.venv/bin/alembic -c app/db/migrations/alembic.ini merge -m "merge recipe heads" heads` to create a merge revision. If your app predates the migration template and has no `script.py.mako`, write the revision in `app/db/migrations/versions/`. Use a `down_revision` tuple of all heads and empty `upgrade()` and `downgrade()` functions. Change only the `down_revision` of the recipe's first revision that no database has applied. Keep the recipe's later revisions chained as shipped. Never edit a revision that a database has already applied. A reviewer approves a merge revision before it reaches a shared database. The merge revision is then the recorded head: set `recipe_customer_auth.py`'s `down_revision` to it.
6. Configure `app.state.customer_runtime` during startup, before serving requests. Missing runtime, an unknown or mismatched mode, invalid runtime settings, or an invalid host `SESSION_SECRET` returns `503 customer_auth_disabled`. A new app has no code sender, and `from_config` needs one. Until you add a sender, set the runtime to `None` in the `lifespan` function of `app/main.py`, before `yield`, and keep `mode = ""`:

   ```python
   # customer-auth: no code sender yet, so customer routes return 503 customer_auth_disabled.
   app.state.customer_runtime = None
   ```
7. In `app/routes/cli_login.py`, import `customer` from `app.auth`. Add this line as the first statement of `list_keys` (`GET /auth/cli/keys`) and of `revoke_key` (`DELETE /auth/cli/keys/{key_id}`):

   ```python
   customer.reject_session(claims)
   ```

   These routes use `validate_token`, so step 2 lets a customer session reach them. A customer owner ID never equals the host owner ID, but this check does not depend on that rule. It keeps every customer session off the operator's CLI key routes. With it, a customer session gets `403 customer_session_not_allowed`. Agent keys and the host Google session keep their access. Add the same line to any other host route that only the Google session or an agent key may use.
8. In `app/main.py`, import `customer_mobile` from `app.auth`. In the `lifespan` function, after the line that sets `app.state.customer_runtime` and before `yield`, add:

   ```python
   # customer-auth: let signed-in customers confirm phone app sign-in.
   customer_mobile.register(app)
   ```

   This step needs a Bootstrap app with phone customer sign-in. The app must have all of these:

   - Migration `004_mobile_subject_kind.py`.
   - The `mobile_customer_session` rules in `app/auth/mobile.py`.
   - A login screen that opens a server path in `next` with a full page load. In Bootstrap, `client/src/app/login.tsx` calls `openServerPage` from `client/src/session/server-page.ts` when `isServerPath(next)` is true, and `client/tests/login-server-next.test.web.tsx` tests it. `/auth/mobile/authorize` is a backend route, so Expo Router's `<Redirect>` cannot open it. If the app replaced its login screen, keep this branch and its test.

   On an older app, skip this step and do not copy `app/auth/customer_mobile.py`, `tests/integration/test_customer_auth_phone.py`, or `tests/integration/test_customer_auth_methods.py`. The two test files import `customer_mobile`. The phone app then keeps Google sign-in only, and the native Apple button does not work, so leave `apple_bundle_id` blank. See "Phone app" below. Account deletion works without the file. If the file is in the app, deletion always removes the customer's phone rows, also when `register` did not run.

   Register the functions even while `mode` is empty. With `mode` empty, they end each customer phone session. Without them, Bootstrap keeps each session and answers `503`. Because the session function is registered, the phone sign-in page sends a signed-out person to the website's login screen, not straight to Google. That screen shows the host Google button above the customer form.

9. Add the account API and the deletion worker. In `app/main.py`, import `customer_account` from `app.routes` and `customer_deletion` from `app.services`. Include the router after the `me` router, and put the worker in the lifespan's `async with`:

   ```python
   app.include_router(customer_account.router, prefix="/api")

   async with customer_deletion.worker(app), delivery(app):
       yield
   ```

   Set `app.state.customer_runtime` and call `customer_mobile.register(app)` before this line. The worker deletes due accounts at startup and each hour. It does nothing while the runtime is `None`. A web service that sleeps deletes the accounts when it wakes.

   In `app/auth/mobile.py`, add the account handlers to `NATIVE_APP_OPERATIONS`, so the phone app can show the account and delete it:

   ```python
   "app.routes.customer_account:get_account",
   "app.routes.customer_account:start_deletion",
   "app.routes.customer_account:confirm_deletion",
   ```

   Do not add the `/api/customer-accounts/` handlers. They are for the operator's agent key.
10. In `app/cli/main.py`, import `customers as customers_cmd` from `app.cli.commands`, then add `app.add_typer(customers_cmd.app, name="customers")` after the `me` commands. This adds the [legal hold](#legal-hold) commands.

### Update from 0.7.x

Migration `recipe_customer_v3` adds columns and one table. It changes no existing account, method, session, or profile. A `0.7` process can keep running while it applies. But it does not know the deletion state, so a `0.7` process that runs beside `0.8` can sign a person in to an account that waits for deletion. The [cutover](#cutover-from-07x) prevents this.

1. Work on a branch of the app. No step before the cutover changes the live app or its database.
2. Run `uv add phonenumberslite==9.0.46`. Add `"expo-apple-authentication": "~58.0.3"` to `client/package.json`, then run `pnpm install`. Commit both lockfiles.
3. Copy `overlay/` over the installed files after you compare their hashes. Keep your installed `recipe_customer_auth.py` and `recipe_customer_proofs.py`, because a database already applied them. If another recipe extended the chain after `recipe_customer_v2`, set the `down_revision` of `recipe_customer_methods.py` to the inspected head.
4. Apply shared backend steps 9 and 10. In the host `logout`, change `customer.has_session(request)` to `customer.has_logout(request)`, as step 4 shows. In [Frontend integration](#frontend-integration), show the Account link on every platform.
5. If host code imports `GoogleExternal`, import it from `app.customer_methods.google`. The email and Google request models and handlers moved to `app/customer_methods/`. Other names stay in `app.services.customer_identity`.
6. Decide what [account deletion](#account-deletion) must do with your app's own tables. Do this before you deploy, because the account screen shows Delete account at once.
7. Teach your email sender the new `:delete` code, as the [email adapter](#optional-transactional-email-adapter) shows.
8. Run [Verify](#verify) on the branch. Continue only when every command passes.
9. Do the [cutover](#cutover-from-07x).

#### Cutover from 0.7.x

Do these steps in order, in a maintenance window. A customer cannot use the app during it.

1. Make a database backup.
2. Stop every `0.7` process, and wait for each one to exit.
3. Apply the migration with the app's migrate command. Then run `alembic -c app/db/migrations/alembic.ini current`. It must print `recipe_customer_v3 (head)`, or the app's own later head. If it does not, do not start `0.8`. Start `0.7` again, because it works with either schema.
4. Start `0.8`.
5. Check the live app: sign in with an existing account, and open the Account screen.
6. Update the install record to `0.8.0-pilot`.

On Render, a normal deploy keeps the old process in service until the new one is healthy. So use maintenance mode for step 2. The `0.7` process still runs then, but no public request reaches it. Maintenance mode needs a paid web service. It does not block Render's private network.

A Bootstrap app runs the migration as the service's pre-deploy command, `<app>-migrate`. Render runs it before it starts the new process, and stops the deploy if it fails. Check in **Settings** that the service has this command. If it does not, a deploy starts `0.8` on the old schema. Set the command there first. If you cannot, run `<app>-migrate` and the `current` check of step 3 yourself, after step 3 below and before the deploy. Run them from an environment that has the `0.8` files and the production database settings, and do not deploy until the check passes.

1. In the web service's **Settings**, set **Auto-Deploy** to off. Do this before you merge the branch, or the merge deploys at once.
2. Make a database backup, and merge the branch.
3. Stop every other service that calls the app on the private network. In **Settings**, turn on [maintenance mode](https://render.com/docs/maintenance-mode).
4. Select **Manual Deploy**, then deploy the merge commit. The pre-deploy command applies the migration before a `0.8` process starts. If it fails, the [deploy](https://render.com/docs/deploys) stops and `0.7` stays in place: turn off maintenance mode and correct the problem.
5. Wait until the deploy is live. Render then stops the `0.7` process: it sends the stop signal after 60 seconds and allows 30 more seconds by default. Wait for both. Add the difference if you set a longer shutdown delay.
6. In the service's **Shell**, run the `current` command from step 3 above and check the revision.
7. Turn off maintenance mode, start the private callers again, and check the live app.
8. Turn auto-deploy on again if you use it, and update the install record.

To go back to `0.7`, use [Return to 0.7.x](#return-to-07x). Do not only roll back the deploy.

Browser and phone sessions stay valid. A session from before the update does not record its sign-in method, so it must sign in again before it adds a phone or Apple, or deletes the account.

### Update from 0.6.0-pilot

1. Check that the host has Bootstrap's phone customer sign-in and migration `004`. The new profile tests also need `GET /api/me` and `PATCH /api/me`. If the host has migrations after `003`, reconcile the migration chain without editing an applied revision.
2. Copy `app/auth/customer.py`, `app/auth/customer_mobile.py`, `app/routes/customer_auth.py`, and both customer-auth integration test files from the overlay.
3. Copy `client/src/recipes/customer-auth/api.ts`, `CustomerAuth.tsx`, and `CustomerAuth.web.tsx`. Copy `client/tests/customer-auth.test.web.tsx` and `client/tests/customer-auth.test.native.tsx`. On the recipe's Account screen, change the Home link label to “Back to Home.”
4. Register the phone hooks in step 8. Pass the checked `next` path to `CustomerAuth` as shown in [Frontend integration](#frontend-integration).
5. Verify the phone sign-in flow. Update the install record to `0.7.0-pilot` and record the current hashes for the changed files. This recipe update adds no migration. Hosts that keep the earlier sign-in contract can keep recipe `0.6.0-pilot`.

### Earlier updates

For an existing `0.2.0-pilot` installation, retain its applied `recipe_customer_v1` migration and parent. Add `recipe_customer_v2` after it, or adapt the new migration's parent to the inspected current head if another recipe has since extended the chain. Never rewrite an applied migration. The new revision adds three nullable intent fields and one registration-receipt table. Existing pending link intents lack owner proof and must restart. It keeps existing host owner IDs and data.

For an existing `0.5.2-pilot` installation, upgrade to `0.6.0-pilot` as follows. Use the `0.6.0-pilot` files at catalog commit `a1dc7e6` for steps 1 through 3. An older installation also follows its own steps below. Complete each applicable step before restarting the app.

1. Copy the new `app/auth/customer.py`, `app/services/customer_identity.py`, `app/routes/customer_auth.py`, `tests/integration/test_customer_auth_recipe.py`. For the Expo client, also copy `client/src/recipes/customer-auth/api.ts`, `client/src/recipes/customer-auth/CustomerAuth.web.tsx`, `client/src/recipes/customer-auth/CustomerAuth.tsx`, `client/tests/customer-auth.test.web.tsx`, and `client/src/app/(app)/account.tsx`. If the app has its own `account.tsx`, do not change it. If the app keeps an earlier web frontend, copy no `client/` file. Remove the sentence "Your items stay with this account." from `frontend/src/recipes/customer-auth/CustomerAuth.tsx` instead.
2. In `.recipes/installed.json`, set the version to `0.6.0-pilot` and `catalog_commit` to the full catalog commit. Record the new SHA-256 of each file that step 1 changed.
3. This update needs no migration or shared edit. If host code calls `account_for_owner`, read [Ownership and optional composition](#ownership-and-optional-composition). It now raises `LookupError` when a host owner has no customer account. If host code uses the Stripe resolver from the stripe-checkout guide, copy its new version.
4. To add phone sign-in, first make sure the host meets the prerequisites in [Update from 0.6.0-pilot](#update-from-060-pilot). Then use the current overlay for that update.

In `0.5.2-pilot` and earlier, a Google-first customer account used the host owner ID `google:<sub>`. So it shared all owner-keyed data with that host user, often the operator. In `0.6.0-pilot`, every new account gets `customer:<UUID>`. An old account with a `google:` owner ID is refused with `401 customer_account_upgrade_required`. This applies to a session it already has, a new sign-in, a link or reauthentication that targets it, and `account_for_owner`. The refused request writes no session, identity, or cookie. A link or reauthentication that started before the upgrade gets `401 verification_failed` instead, until its intent expires after ten minutes.

The pilot has no real customer data, so the catalog has no data migration. Delete the old accounts instead. These steps are for a pilot database with no paid customer data:

1. Make a database backup.
2. Stop every app process that runs `0.5.2-pilot` or earlier. An old process can create another `google:` account.
3. In one transaction, for each `recipe_customer_accounts` row whose `owner_id` does not start with `customer:`, delete its rows in `recipe_customer_sessions`, `recipe_customer_intents`, `recipe_customer_registrations`, and `recipe_customer_identities`. Then delete the account row. These four tables hold every foreign key to the account.

The `user_profiles` row and other app data under `google:<sub>` stay with the host user. Keep the stripe-checkout rows: `recipe_checkout_accounts` maps the host owner ID to the old account ID, and the Stripe resolver reads that binding first. So the host user keeps any paid access. Change a billing binding only through the reviewed migration that the stripe-checkout guide describes. The lifecycle email tables `recipe_lifecycle_signups`, `recipe_lifecycle_enrollments`, `recipe_lifecycle_consents`, and `recipe_lifecycle_audience` also store the old account ID, with no foreign key. Those rows do not move to a new account, so the person's consent does not carry over. Review them before you delete the account. The person can then sign in again and gets a new `customer:` account with no data.

For an existing `0.5.1-pilot` installation, copy the new `app/services/customer_identity.py` and `tests/integration/test_customer_auth_recipe.py`. Then follow the `0.6.0-pilot` steps above, including step 4. The `0.5.1-pilot` change itself has no migration and no shared edit.

For an existing `0.4.0-pilot` or `0.5.0-pilot` installation, copy the new `app/auth/customer.py`, `app/services/customer_identity.py`, and `tests/integration/test_customer_auth_recipe.py`, then apply step 7. Then follow the `0.6.0-pilot` steps above, including step 4. The two versions have the same backend files. These steps also apply to the earlier web installation from catalog commit `1862609`. The change from these versions itself has no migration. In `.recipes/installed.json`, set `catalog_commit` to the full catalog commit you copied from. Record the new SHA-256 of the three copied files. Add `app/routes/cli_login.py` as a shared file with its installed SHA-256 and `"integration": "Shared backend integration step 7"`. If you keep the earlier web frontend, record catalog commit `1862609` as its `frontend_catalog_commit`. An installation older than `0.4.0-pilot` can lack names that the new `customer.py` imports, such as `customer_settings`. Upgrade its backend to this version first, then apply step 7.

After step 7, the owner's browser loses CLI key access when it holds a customer session: linking an email, signing in with an email code, or signing in with the customer Google button replaces the host Google session. To manage keys, sign in again at `/auth/login`, or use an agent key.

Linking or reauthenticating from the host Google session opens a separate customer session. `GET /api/me` then returns the customer profile. New app data uses the customer owner ID. To return to the host profile and its data, sign in again at `/auth/login`.

## Runtime configuration

Use a Google Bootstrap app with `app.config.FileConfigSettings` and `config/app.toml`. Put recipe policy under `[customer_auth]`. Migrate an older app before installing this version.

Keep `DATABASE_URL`, provider credentials, the session secret, and `CUSTOMER_AUTH_PEPPER` in the server environment. Use `[customer_auth]` for mode, origin, and tester settings.

Add this table to `config/app.toml` (local runs and tests) and to `config/render.toml` (Render). On Render the app reads only `config/render.toml`, so a value that is only in `config/app.toml` is empty there:

```toml
[customer_auth]
# Blank disables customer sign-in. synthetic, sandbox, or public.
mode = ""
origin = ""
# email, google, apple, sms. Keep client/src/recipes/customer-auth/config.ts the same.
methods = ["email", "google"]
```

Set the same methods, in the order you want to show them, in `client/src/recipes/customer-auth/config.ts`. A host test fails when the two files differ. A route of a method that is off returns `404 method_disabled`.

Add `allowed_email` and `allowed_google_subject` to the table only for sandbox mode. List `CUSTOMER_AUTH_PEPPER=` with an empty value in `.env.example`, and put the real value in the gitignored `.env` for local runs. Declare it in `render.yaml` under the web service's `envVars`, then set the value in the Render dashboard:

```yaml
      - key: CUSTOMER_AUTH_PEPPER
        sync: false
```

| Setting | Value |
| --- | --- |
| `mode` | Blank disables access. `synthetic` requires recording email and mock Google. `sandbox` restricts the approved tester. `public` enables public enrollment. |
| `methods` | The enabled sign-in methods. Default `["email", "google"]`. |
| `deletion_grace_days` | Days between a deletion request and permanent deletion. Default 30. 0 deletes at once. Set the same number in `config.ts`. |
| `origin` | Exact HTTPS origin, without path or trailing slash. Loopback HTTP is allowed only for synthetic transports. |
| `CUSTOMER_AUTH_PEPPER` | At least 32 secret bytes when UTF-8 encoded; shared by all workers. Rotation invalidates outstanding email proofs. It also makes stored Apple tokens unreadable: see [Apple](#apple). |
| `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET` | This app's Google OAuth client. |
| `allowed_email` | In sandbox mode, one normalized approved inbox. No aliases or alternate addresses are admitted. |
| `allowed_google_subject` | In sandbox mode, the exact approved Google `sub`, prebound to that inbox. |
| `allowed_apple_subject`, `allowed_phone_number` | In sandbox mode, the one approved Apple `sub` and the one approved number in E.164 form. |

[Methods](#methods) lists the settings of each method.

The existing host `SESSION_SECRET`, secure cookie settings, and exact-origin CSRF contract still apply. In local development, the Expo web dev server (Metro) serves the website on `http://localhost:8081` and forwards `/auth/` and `/api/` to FastAPI. It keeps the browser's `Origin` header, so set `origin = "http://localhost:8081"` for a local synthetic run. A proxy that changes `Origin` makes every customer write fail with `403`.

The client's login screen shows "Sign-in is not set up for this app yet" when `GET /auth/session` returns 503, and it then hides the customer form. That route returns 503 when any host Google setting is missing or invalid: `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`, `SESSION_SECRET`, a non-empty `[auth].auth_allowed_emails`, or a base URL (`[auth].app_base_url` or the host URL). The host function `missing_settings()` in `app/auth/middleware.py` lists them. A customer-only deployment must still set these values, or change the host's not-configured gate. Otherwise the login form never shows. The sandbox host must also keep legacy Google auth restricted to the approved tester; customer routes do not change the old allowlist. Use a dedicated sandbox database. Do not reuse public sessions or identity state when activating sandbox mode.

For a local fixture, inject `CustomerRuntime(origin=..., pepper=..., sender=RecordingEmailSender(), google=GoogleExternal(..., httpx2.MockTransport(...)))` and set `mode = "synthetic"` in `[customer_auth]`. The tests demonstrate this setup. Recorded codes stay in test memory. The database stores an HMAC of each code and intent, not the code itself. There is no code-reading HTTP endpoint.

For an HTTPS app, construct the runtime during startup:

```python
from app.services.customer_identity import CustomerRuntime

app.state.customer_runtime = CustomerRuntime.from_config(
    sender=code_sender,
    on_registered=None,  # Optional host callback; see below.
    success_path="/home",  # Fixed local path after a Google or Apple sign-in.
    on_delete=(),  # Your app's cleanup; see Account deletion.
)
```

On an Expo host, `/` is the public landing screen and `/home` is the signed-in screen. `from_config` defaults `success_path` to `/`, so pass `/home` explicitly.

`from_config` accepts only explicit `sandbox` or `public` mode. It validates configuration before provider requests. Google uses the fixed discovery URL, Authlib verification, a ten-second HTTP timeout, no environment proxy, and no transport redirects. The route bounds each sender call to ten seconds. The host owns sender client startup and shutdown. Record provider acceptance separately from delivery; a timeout can be ambiguous. A sender error consumes the intent and keeps the generic email-start response.

Register `<origin>/auth/customer/google/callback` exactly in the Google OAuth client. Use an External app with the approved tester during sandbox verification. The default authorization request uses state, nonce, PKCE S256, and `openid email`. Normal Google ID tokens need not contain `auth_time`. The recipe does not use `iat` or `auth_time` as proof for a link. For one link, it uses the time of the customer's Google sign-in to this app: a customer with Google and no email-code sign-in can start to add an email while that sign-in is under five minutes old. From the start, the customer has five minutes to enter the code. See [Sign-in and linking API](#sign-in-and-linking-api). Authlib still validates signature, issuer, audience, nonce, expiry, and state; the recipe also requires a stable subject, exact audience, and verified contact email. See Google's [OpenID Connect guide](https://developers.google.com/identity/openid-connect/openid-connect).

## Methods

### Email code

No settings. It needs the host's code sender. Every account needs an email address from email, Google, or Apple, so keep at least one of these on.

### Google

Uses the app's Google OAuth client, as [Runtime configuration](#runtime-configuration) describes.

### Phone (text code)

A customer signs up with another method, links a number on the website's Account screen, and can then sign in with a text code. A text code never creates an account. [Twilio Verify](https://www.twilio.com/docs/verify) makes, sends, and checks each code. The app never sees or stores one.

1. In the Twilio Console, create a Verify Service with the SMS channel. Turn on Fraud Guard for it. In the current console, it is on the Service's Fraud & Geo Permissions tab, under Channel protection level. See [SMS Fraud Guard](https://www.twilio.com/docs/verify/preventing-toll-fraud/sms-fraud-guard).
2. Open Verify, Settings, Geo permissions. Allow only the countries in `sms_countries`. The app checks the country too. Twilio's list is a second limit if a key leaks. See [Geo permissions](https://www.twilio.com/docs/verify/preventing-toll-fraud/verify-geo-permissions).
3. Create an API key. Put its SID and secret in the server environment, not in TOML.
4. Set the values:

```toml
methods = ["email", "google", "sms"]
sms_verify_service_sid = "VA…"
sms_countries = ["US", "CA"]
# Texts sent in one UTC day.
sms_daily_per_number = 5
sms_daily_per_ip = 20
sms_daily_global = 200
```

A text that links a number and a text that signs in count apart for each number and IP address. The app-wide cap counts both.

List `TWILIO_API_KEY_SID=` and `TWILIO_API_KEY_SECRET=` in `.env.example`, and declare both in `render.yaml` with `sync: false`.

`sms_daily_global` is your largest possible number of texts in a day. When a cap refuses a sign-in text, the request uses no part of the other caps. A link that sends no text still counts for its own number and IP address, so the reply is the same whether or not a text went out. The ten-minute limits of [Sign-in and linking API](#sign-in-and-linking-api) apply too. The app accepts mobile numbers only: it refuses toll-free, premium-rate, and landline numbers, and numbers of countries that are not in the list. `+1` covers more than twenty countries, so the check uses the region, not the prefix.

A sign-in does not show whether a number is linked. The reply is the same, the app sends the text after the reply, and every failed code check takes three seconds, also when Twilio is slow. A correct code that Twilio confirms later than that also fails, and the customer starts again. A provider failure is also hidden there, and the log has `SMS provider failed to send`.

A link start hides the same things from a signed-in customer. It gives the normal `202` and sends no text when the app-wide cap is full, when the provider fails, or when the number belongs to an account past its grace period. If customers report that no text arrives, check the log and the day's count against `sms_daily_global`. The app checks the account again just before it calls Twilio, so a grace period that ends in between costs no text.

One limit remains near the app-wide cap. The replies are the same, but a customer can notice that no text arrives on their own phone. A person who knows that one text is left can start a sign-in for another number and then link their own phone. If their text does not arrive, the other number probably used the last one, so it is linked. Other customers' texts make this hard to use.

Phone companies give old numbers to new people. So a text code signs in, but it does not confirm the owner while the account has another method. That sign-in cannot add a method or delete the account, and the account screen and the phone app show masked addresses. It can restore an account that waits for deletion, as any other sign-in can. So a person who gets the number during the grace period can stop the deletion.

### Apple

Apple sign-in needs a paid Apple Developer account.

1. In the Apple developer portal, turn on Sign in with Apple for the app's App ID.
2. For the website and Android, create a Services ID. Add the app's domain and the return URL `<origin>/auth/customer/apple/callback`.
3. Create a Sign in with Apple key and download the `.p8` file. Put its text in the server environment as `APPLE_PRIVATE_KEY`. Line breaks can be real or written as `\n`.
4. Register your sender's domain or address for the private email relay. Without it, mail to a customer who hides their email does not arrive.
5. Set the values. Leave `apple_services_id` or `apple_bundle_id` blank to turn that flow off. In `config.ts`, set `APPLE_ON_WEB` and `APPLE_ON_IOS` to match, so that each button shows only where it works. A host test compares them:

```toml
methods = ["email", "google", "apple"]
apple_team_id = "…"
apple_key_id = "…"
apple_services_id = "com.example.app.web"
apple_bundle_id = "com.example.app"
```

6. Replace the body of `AppleMark.tsx` with the logo file from [Apple Design Resources](https://developer.apple.com/design/resources/). Until then, the website's button shows the logo on Apple devices only. Check the button against Apple's [button rules](https://developer.apple.com/design/human-interface-guidelines/sign-in-with-apple).
7. For the native button on iOS, add `"usesAppleSignIn": true` under `expo.ios` in `client/app.json` and `"expo-apple-authentication"` to `expo.plugins`, then make a new native build. The host's `useSession()` must have `signInWithGrant`, which Bootstrap has since commit `d12d6d5`. On an older host, the native button does not show, and iOS customers use Apple on the website through the phone sign-in page.

A first Apple sign-in needs a verified email address. Apple can leave it empty for a Work & School account, so such an account cannot sign up. An Apple account never joins another account because the email matches. The app stores Apple's refresh token for one purpose: Apple requires that the app revokes it when the account is deleted. AES-256-GCM encrypts it with a key derived from `CUSTOMER_AUTH_PEPPER`. If you rotate the pepper, the app cannot read the older tokens. Permanent deletion of those accounts then fails and logs `customer_deletion_failed` until the customer signs in with Apple again, or until you revoke the tokens with the old pepper. If you turn Apple off, keep its settings until no row is left in `recipe_customer_apple_tokens`.

## Sandbox sign-in admission

The host can set `app.state.customer_email_admission` to a synchronous or asynchronous callable:

```python
async def customer_email_admission(request) -> bool:
    return await sandbox_gate.admits(request)


app.state.customer_email_admission = customer_email_admission
```

The host supplies `sandbox_gate`. It must check server-controlled admission for the approved tester, such as a host-issued sandbox session. A submitted recipient address alone is not admission proof. Do not put admission credentials in the frontend.

In sandbox mode, the recipe calls the guard for every sign-in start: Google, email, Apple, and text code. The iOS Apple button has no browser session, so a guard that needs one refuses it. It checks admission before creating an intent, updating rate counters, or sending a code. In public and synthetic modes, it calls the guard for email and Google linking. Only the boolean `True` admits a request. Exceptions, timeouts, and false results deny it. Sandbox mode denies these requests when the guard is absent. Public and synthetic deployments without a guard retain public enrollment. Email denial keeps the generic `202` response; Google denial returns `401`.

Recipient checks apply in addition to admission. Every email send checks the exact approved inbox in sandbox mode. Google proof checks both the approved subject and verified email before identity or session creation. An unapproved target address cannot receive a sign-in code or trigger an owner challenge.

## Optional transactional email adapter

Any host sender that implements `async send_code(*, recipient, code, intent_id)` can be injected. Customer auth imports no email recipe. If the host separately installs `transactional-email`, wrap its existing `EmailSender` in host-owned startup code:

```python
from app.services.transactional_email import EmailMessage


class CustomerCodeSender:
    def __init__(self, sender):
        self.sender = sender

    async def send_code(self, *, recipient, code, intent_id):
        if intent_id.endswith(":delete"):
            subject = "Confirm account deletion"
            text = "Use this code to delete your account. If you did not ask for it, ignore this email."
        elif intent_id.endswith(":owner"):
            subject = "Confirm your current account"
            text = "Confirm adding a sign-in method to your existing account."
        else:
            subject = "Your email sign-in code"
            text = "Verify this email sign-in method."
        await self.sender.send(
            EmailMessage(
                recipient=recipient,
                subject=subject,
                text=f"{text}\n\nCode: {code}\n\nExpires in ten minutes.",
            ),
            delivery_id=f"customer-code:{intent_id}",
        )
```

Create the wrapped sender through the transactional recipe's documented startup configuration. Its `RecordingSender` proves composition without sending email. `ResendSender` requires the approved verified sender and server-only credentials before activation. Do not send verification codes through lifecycle campaigns. No transactional-email source edit is required.

## Sign-in and linking API

Start with `GET /auth/customer/session`. It establishes the browser-flow binding and returns a CSRF token. Every write requires that session's `X-CSRF-Token` and the exact configured `Origin`. Cross-site requests and Authorization headers are refused.

| Request | Result |
| --- | --- |
| `POST /auth/customer/email/start` with `email`, `purpose: signin` | Generic `202` and opaque `intent_id`; only the sender receives a code. |
| `POST /auth/customer/email/verify` with `intent_id`, `code` | Correct, unexpired, browser-bound proof creates or signs in the email identity. Failure returns `401 verification_failed`. |
| `POST /auth/customer/google/start` with `purpose: signin` | Returns `authorization_url` and `intent_id`. Navigate after this same-origin POST. An optional `next` names a path on this app to open after sign-in. The server keeps it only for `signin`, only if it is ASCII text, and only if the host's `safe_next` check leaves it unchanged. It binds the path to this intent in the signed session cookie. A `next` longer than 512 characters gets `422`; the client's `safeNextPath` never sends one. |
| `GET /auth/customer/google/callback` | Validates Google proof, consumes the intent, and opens the session. Redirects to this intent's checked `next`, else to the runtime's fixed local `success_path`. Returns account JSON when the intent has no `next` and `success_path` is `None`. |
| Either start endpoint with `purpose: link` | Requires an existing account and an eligible owner contact. Creates a link intent and sends a separate owner code. Email linking also sends a new-method code. |
| `POST /auth/customer/email/start` with `purpose: link`, from a customer with Google and no email-code sign-in | Sends no owner code. After a Google sign-in to this app in the last five minutes, returns `202` with `owner_verified: true`: skip `link/verify` and send the new-method code. Without that sign-in, returns `403 google_proof_required` if the account also has Apple, else `403 owner_proof_required`. After either code, run a Google `reauth`. With `google_proof_required`, `owner_proof` in `GET /api/customer/account` can be true, because a fresh Apple sign-in is enough for the other steps. |
| `POST /auth/customer/link/verify` with `intent_id`, owner `code` | Confirms the current account for this link intent only. Returns `204`. It does not link a method or rotate the session. |
| The email verification or Google callback for that link intent | Requires the owner challenge verified within five minutes and independent proof of the new method. It preserves the account and its owner ID. |
| Either start endpoint with `purpose: reauth` | Proves a method already attached to the account and rotates the session. It does not replace the per-link owner challenge. |
| `POST /auth/customer/sms/start` with `phone`, `purpose` | Generic `202` and `intent_id`. A `link` can return `403 owner_proof_required`, `409 phone_already_linked`, or `429 try_later` for the customer's own limits. A `reauth` can return `429 try_later` or `503 sms_unavailable`. A bad number is `422 invalid_phone_number` or `422 country_not_supported` for every purpose. |
| `POST /auth/customer/sms/verify` with `intent_id`, `code` | Signs in, or links the number. A number of another account is `409 phone_in_use`, only after the correct code. |
| `POST /auth/customer/apple/start`, `POST` and `GET /auth/customer/apple/callback` | As the Google routes. Apple posts its result from its own site, without the session cookie. The `POST` redirects to the `GET`, which checks the browser. |
| `POST /auth/customer/apple/native/start`, `/finish`, `/restore` | The iOS button. `finish` takes the identity token, the authorization code, and a PKCE challenge, and returns a one-time code for `POST /auth/mobile/token`. |
| `POST /auth/customer/deletion` with `confirm: true` | Starts [account deletion](#account-deletion). Needs a fresh sign-in, or returns `403 owner_proof_required`. |
| `POST /auth/customer/restore` | Restores an account that waits for deletion, after a sign-in in this browser. |
| `POST /api/customer/deletion/start`, `/confirm` | Deletion in the phone app, with an email code or a new Apple result. Both return `404 method_disabled` when the method is off, also when it was on at the start. |
| `GET /api/customer/account` | The linked methods with masked labels, and whether the last sign-in is fresh enough. `proof_methods` lists the enabled methods that confirm the owner. It can be empty after you turn a method off. |
| `POST /auth/customer/logout` | Revokes the current session and clears the cookie. Shared host logout uses the same operation. |

Apple and phone linking do not use the owner code. They need a sign-in from the last five minutes with a linked method that confirms the owner: email, Google, or Apple. A text code counts only when the account has no other method. A `reauth` start gives such a sign-in. After the start of the link, the customer has five minutes to finish it. Deletion has the same rule.

The next paragraphs describe the owner code of email and Google linking. A customer who has Google and no email-code sign-in needs no owner code to add an email: a Google sign-in is the proof. It has two deadlines. The Google sign-in must be under five minutes old when the link starts. Then the customer has five minutes from the start to enter the code from the new address. So a link can finish almost ten minutes after the Google sign-in. This is new in 0.8. Such a customer cannot add a second Google account. A customer who has only Apple cannot add an email or Google, but can add a phone.

Owner challenges bind the existing account, its eligible contact, current browser, and exact link intent. The contact cannot come from the submitted target email. In public mode, step-up uses an already app-verified email-code identity. A Google profile email is contact-only and cannot authorize linking. A Google-only public account adds an email first, with a fresh Google sign-in as the proof. In sandbox mode, a Google-first account can use the approved inbox prebound to the exact operator subject. No alternate inbox is accepted.

The owner and new-method codes use separate HMAC domains. A code for one role, another intent, another browser, or another account cannot satisfy the other proof. Linking moves no data: the account keeps its owner ID, and host data stays under the host owner ID, even when the linked Google identity is a host user's. An identity already assigned to another account is a conflict, never a merge.

A host Google session can also start a link or reauthentication. It acts for the customer account that the same Google identity signs in to. If there is none, the first such request creates one with a `customer:` owner ID. It does so only when the request continues: a start that is refused before it creates its intent creates no account. If the code email or the Google start fails after that, the empty account stays. A retry uses the same account. That account never holds the host user's data. If two first requests arrive at the same time, both use the one account that binds the Google identity first.

Intents expire after ten minutes. An intent permits at most five verification attempts across its proof steps. Issuance uses atomic database counters: five per normalized address, twenty per client IP, and one hundred globally per ten-minute window. Email starts, Google starts, and owner challenges share the global and per-IP counters. The per-address counter applies when the call has an email address. An attempt that the global, per-IP, or per-address limit refuses does not count toward the global budget. So one IP can use at most twenty of the hundred. Five IPs together can still use the whole budget, and email starts share it with Google starts. The global counter is checked first, so a full budget adds no per-IP or per-address counter row. A refused attempt deletes a per-IP row that it created. So stored rows stay bounded by allowed attempts, whatever the number of client IPs. Rows are kept for one window after they expire, so a request that read its window just before a boundary still finds its rows, unless it stalls for more than a full window. On Postgres, cleanup skips expired rows that another request has locked, so it does not wait on a row lock. A later attempt deletes them. An owner challenge also consumes the owner contact's issuance budget. Rate keys use HMACs. Email issuance over budget sends nothing and retains its generic response. Google starts and owner-challenge exhaustion return `429 try_later`. The client IP is the host's `client_ip`: the address in the header that `CLIENT_IP_HEADER` names, or the socket peer when that header is missing or invalid. It groups IPv6 addresses by /64 and counts an IPv4-mapped address as its IPv4 address. Without that setting, all requests behind a proxy share the proxy's address. Name only a header that the trusted proxy sets, and test the policy at the deployed proxy before wider use.

Consumption, identity mapping, registration receipt, and session creation commit together. Sessions use token hashes, expire after eight hours, and rotate with fresh browser binding and CSRF on sign-in or linking. Code replay, session switching, or concurrent verification cannot open two sessions from one intent. Auth responses use no-store and no-referrer headers. Keep OAuth query strings, codes, cookies, and tokens out of proxy and application logs.

## Optional registration callback

Set `CustomerRuntime.on_registered` to an async host callback. The recipe invokes it only after the first successful verification of a newly created owner commits. The `VerifiedRegistration` event contains:

- `event_id`: stable UUID for this account's registration.
- `account_id`: app-owned account UUID.
- `owner_id`: the account's owner ID, `customer:<account_id>`.
- `verified_at`: Unix time in seconds.
- `recipient_ref`: internal opaque reference to the receipt's verified recipient.

The transaction stores these details in `recipe_customer_registrations`; the private row also stores `recipient_email`. Resolve the opaque reference server-side from `CustomerRegistration`. Never accept a browser-supplied recipient reference as authorization. Returning login, linking, reauthentication, and replay produce no new-registration callback.

A host Google user who first signs in through the customer flow gets a new customer account, so the callback runs for that person too. This includes the operator. If the host passes registrations to the lifecycle email recipe, the operator can get its welcome email the first time they use the customer flow. The lifecycle recipe sends it only after the operator opts in, and only to an address in its `allowed_recipients`. An account that a host Google session created for a link or reauthentication (see [Sign-in and linking API](#sign-in-and-linking-api)) produces no callback, and a later customer sign-in to it is a returning login.

The callback has a five-second budget. Its failure does not undo authentication, expose host exceptions, or invoke it again on login. This is an at-most-once in-process notification, not guaranteed external delivery: a process can stop after commit and before invocation. Hosts that need recovery can reconcile committed receipts and deduplicate by `event_id`. The callback imports no lifecycle code, grants no campaign consent, and sends no marketing messages. The host must obtain explicit consent before passing any event to a campaign.

## Account deletion

The customer deletes the account on the Account screen, on the website or in the phone app, after a fresh owner check and a confirmation. The public page `/delete-account` explains how. Give its address to Google Play.

1. At the confirmation, the account waits for deletion. Every browser and phone session ends. `account_for_owner` raises `AccountPendingDeletion`, a `LookupError`.
2. During the grace period, a sign-in offers a restore and opens nothing else. The offer lasts ten minutes. A restore ends the account's older sessions.
3. After the grace period, a sign-in is refused. The worker deletes the account: its methods, sessions, sign-in attempts, registration receipt, phone sessions, and host profile. It revokes Apple tokens last. One transaction covers all of it. If a step fails, nothing is deleted, the log has `customer_deletion_failed` with the account ID and the error type, and the worker tries again an hour later.

Alert on `customer_deletion_failed`. An account that fails each hour needs a person.

### Your app's data

Pass cleanup callbacks to the runtime. Each runs in the deletion's transaction, before the recipe deletes its own rows:

```python
async def delete_notes(db, account):
    await db.execute(delete(Note).where(Note.owner_id == account.owner_id))


CustomerRuntime.from_config(sender=code_sender, on_delete=(delete_notes,))
```

`account` has `account_id` and `owner_id`. Do not commit in a callback. It can run again after a failure, so make a call to another service safe to repeat.

A table with a foreign key to `user_profiles` stops the deletion until a callback deletes its rows. For records that you must keep, such as orders, pass `keep_profile=True`. The profile row then stays with blank values and the same owner ID. That ID is a random UUID, and no recipe row says whose it was. But a copy of the ID in another table, in analytics, or at a payment provider still connects to the kept row, so treat those copies as kept data. Delete the person's data in your other tables yourself, because this setting removes that safety stop.

With `keep_profile=True`, the recipe sets each profile column to its default. If your app adds a column to `user_profiles` with a Python `default`, use a constant or a callable that takes no argument. A default that reads SQLAlchemy's execution context is not supported: the recipe has no insert to give it, so permanent deletion of the account can fail each hour with `customer_deletion_failed`.

Recipes that hold customer data:

| Recipe | What to do in a callback |
| --- | --- |
| stripe-checkout | Cancel an active subscription first. Deletion does not stop billing. Orders and grants have a foreign key to the profile, so use `keep_profile=True` to keep them. Stripe has its own copy of the customer. |
| lifecycle-email | Delete the account's rows from its tables. `recipe_lifecycle_signups` holds the email address. They have no foreign key, so nothing stops the deletion if you forget. |
| posthog | Delete the consent row if you use `keep_profile=True`. Ask PostHog to delete the person's events. |
| mobile-purchases | Keep the purchase rows if you must. They use the owner ID. The customer cancels a store subscription in the App Store. |

### Privacy policy

The app's privacy policy must say:

- What you keep after deletion, such as orders, why, and for how long.
- The grace period, and that a sign-in during it can restore the account.
- When database backups expire. A deleted account stays in older backups until then.
- Which providers get data: Twilio gets the phone number. Apple, Google, and the mail provider get what their sign-in or delivery needs.

### Legal hold

A legal hold stops permanent deletion of one account until you remove it. It does not stop the customer's request, and it does not extend the restore period. The commands need an agent key, and `find` and `hold` need write scope:

```sh
<app> customers find person@example.com
<app> customers show <account id>
<app> customers hold <account id>
<app> customers hold <account id> --remove
```

They call `/api/customer-accounts/`. A customer session gets `403 agent_key_required`. They are not MCP tools. The replies hold no email address or phone number.

## Frontend integration

Add the native Apple library to `dependencies` in `client/package.json`, also while Apple is off, because the phone build imports it:

```json
"expo-apple-authentication": "~58.0.3"
```

Read the host's `DESIGN.md` and `client/src/design/tokens.ts`. The form uses the client's `Button` and `Text` components and its token classes, such as `bg-surface`, `text-danger`, and `border-signin-border`. It adds no token source, global CSS, route group, or provider.

The main files:

- `api.ts` holds the requests and the checks for the web form. The phone build uses its texts and checks. Each write first reads a CSRF token from `GET /auth/customer/session`, then sends it in `X-CSRF-Token` with the browser cookie. It never sends an `Authorization` header. It accepts a provider URL only on `https://accounts.google.com` or `https://appleid.apple.com`.
- `CustomerAuth.web.tsx` is the form on the website. Expo loads it for the web build only. It loads the host's `client/assets/google-g.png`, which the host login screen also uses.
- `config.ts` lists the methods to show, where the Apple button shows, and the grace period.
- `AccountSettings.web.tsx` and `AccountSettings.tsx` are the account screen's content: linked methods, a new method (website only), the owner check, and deletion.
- `CustomerAuth.tsx` is the iOS and Android build. On the sign-in screen it renders only the native Apple button, on iOS with Apple on. On the account screen it tells the person to open the website. For the other methods, the phone app signs a customer in through the website in the system browser, and linking stays on the website. The [phone app](#phone-app) section describes the flow.

Screens that render the form import `@/recipes/customer-auth/CustomerAuth` and do not check the platform.

The form checks the basic shape of an email address before it sends a request. It shows separate fixed text for a failed start, a failed code, too many attempts (429), and an unavailable service (503). It keeps its controls disabled while the browser leaves for Google. If the page comes back from the browser's back cache, or the page is still open ten seconds after the redirect starts, the form starts over, because the proof is spent. A back-cache restore during an email-code step keeps that step. After an email sign-in, a "Continue" button repeats the host session check without sending the code again, in case the first check failed.

On the login screen, render the form under the host's Google button, and refresh the session after success. In `client/src/app/login.tsx`:

```tsx
import { CustomerAuth } from "@/recipes/customer-auth/CustomerAuth";

const { status, signIn, refresh } = useSession();
const customerNext = params.next === next ? next : undefined;

{status !== "loading" && status !== "not_configured" ? (
  <CustomerAuth onAuthenticated={refresh} next={customerNext} />
) : null}
```

`next` is the login screen's checked path. It falls back to `/home`. Set `customerNext` only when the checked path equals the query value. Pass `customerNext` to the customer form. Otherwise the Google callback uses the runtime's `success_path`.

After an email sign-in, `refresh()` changes the session status to `signed_in`. The login screen opens `next` and uses a full page load for a backend route. After a Google sign-in, the server redirects to the checked return path when one was supplied. The form renders an `<h2>` under the screen's `<h1>`.

If the app uses [page-sign-in](../page-sign-in/RECIPE.md), add the form to `client/src/pages/sign-in/screen.tsx`, which renders the login route. Keep its signed-in redirect. Use the same `customerNext` check and the screen's existing `refresh`. Keep the host Google button outside the customer form. The form labels its own button “Customer sign-in with Google.” If the app shell replaces the Home header, place the Account link in a visible control in that shell or in the Home page body.

The form shows whenever host Google sign-in is configured. It does not know whether the customer runtime exists. While `app.state.customer_runtime` is `None` (step 6), every customer action shows "Sign-in is unavailable. Try again later." The account screen is in the same state. Copy the account screen and its test with the overlay. Add the login edit and the Home link when you configure the runtime and its code sender, or accept that state until then. Until the Home link exists, nothing links to the account screen. The install fixture adds both edits at once so that the client checks build the form.

The overlay adds the account screen `client/src/app/(app)/account.tsx`. The `(app)` layout already requires a signed-in session. The screen renders `AccountSettings`, which holds the form in link mode. It does not key the form by the account: a Google session that links an email becomes a customer session, and a remount would hide "Sign-in method added." A sign-out sends the person to the login screen, which unmounts the form. Unmount clears pending codes and aborts open requests. The backend binds each proof to the account and browser flow that started it, so a proof from another account fails.

`usePageView` accepts only the labels in the `PageLabel` type. Add `"/account"` to that type in both `client/src/analytics/page-view.ts` and `client/src/analytics/page-view.web.ts`, or the type check fails:

```ts
export type PageLabel = "/" | "/login" | "/home" | "/account";
```

To open the screen, add a link to the header of `client/src/app/(app)/home.tsx`. Put it in `headerEnd`, before the sign-out button. Show it on every platform, because Apple and Google require that people can find account deletion in the app:

```tsx
import { Link } from "expo-router";

<Link href="/account" className="flex min-h-11 flex-row items-center rounded-sm px-sm">
  <Text>Account</Text>
</Link>
```

The form also resets when its mode changes. Keep the host's sign-out and existing app content.

The form keeps codes, intents, and CSRF tokens in memory only. It writes nothing to browser storage. A link first asks for the account confirmation code, then the new email code or Google proof. A Google success returns through the backend to the checked `next` of a sign-in, or else to `success_path`. The host session check (`GET /auth/session`) then recognizes the customer cookie.

The host's Jest setup does not transform `@rn-primitives`. The web test mocks `@rn-primitives/slot`, which the shared `Button` imports. The web test renders with `react-dom` in jsdom, because the native test renderer cannot hold React Native Web DOM elements.

## Phone app

With shared backend step 8, a customer can sign in to the iOS and Android app. Customer linking stays on the website. The flow:

1. The app opens `/auth/mobile/authorize` in the system browser. With no signed-in person, that page sends the browser to the website's login screen with `next` set to the page.
2. The customer signs in with an email code or with Google in the form. After an email sign-in, the login screen opens `next` with a full page load (step 8). A Google sign-in returns to `next` through the callback.
3. The page asks `mobile_customer_session` for the browser's customer and shows the confirmation form with the customer's email. The customer confirms, and the app gets its credential.

Bootstrap's `app/auth/mobile.py` owns the credential, the confirmation form, and the code exchange. This recipe supplies only the two functions in `app/auth/customer_mobile.py`. Each phone session records `subject_kind`: `google` or `customer`. A customer phone session works on the app API routes in `NATIVE_APP_OPERATIONS`, as a Google phone session does. It also works on Bootstrap's own phone routes: `GET /auth/mobile/session` and `POST /auth/mobile/logout`. Every other route, the CLI key routes included, refuses it. Its claims say `auth_method: "customer"`, so operator-only checks refuse it too.

At code exchange, on each `NATIVE_APP_OPERATIONS` request, and on `GET /auth/mobile/session`, Bootstrap asks `mobile_customer_active`. Only `True` allows the request. `POST /auth/mobile/logout` does not ask, so the phone can sign out during a customer check outage.

| State | Answer | Result on the phone |
| --- | --- | --- |
| The account exists, and the mode admits its email | `True` | The request runs. |
| `[customer_auth].mode` is empty | `False` | `403 not_allowed`. Bootstrap revokes the session. Turning the mode on again does not bring it back. |
| Sandbox mode, and the approved email changed | `False` | `403 not_allowed`, and the session is revoked. |
| The account waits for deletion, there is no account for the actor, or the account has no email identity | `False` | `403 not_allowed`, and the session is revoked. |
| The runtime is missing or invalid, or the check fails | Raises | `503 customer_check_unavailable`. The session stays. |
| `customer_mobile.register(app)` did not run | No function | `503 customer_check_unavailable`. The session stays. |

A customer browser sign-out does not end the phone session. The phone app's Sign out signs the app out at once and tries to delete the saved credential from the device. It ends the server session only when the logout request succeeds; offline, the server session ends at its normal expiry. If both the delete and the logout request fail, a later launch can load the saved credential again. Removing an email from `[auth].auth_allowed_emails` does not affect a customer phone session.

Revoking a customer's browser sessions does not end their phone sessions. In `public` mode, the active check answers `True` while the account exists and has an email identity. The recipe has no switch that disables one customer without a deletion request. To end one customer's sessions, for example after a lost phone, do these steps in order. Replace `<account id>` with the account's ID in `recipe_customer_accounts`, and `<owner id>` with its `owner_id`.

First schedule a maintenance window. Stop every API worker and wait for it to exit before running the SQL. Keep the workers stopped through both steps. An approval or exchange already in progress can create a code or a session after the cleanup if a worker is still running.

1. Revoke the customer's browser sessions, and commit.

   ```sql
   UPDATE recipe_customer_sessions SET revoked = TRUE WHERE account_id = '<account id>';
   ```

2. In one transaction, delete the customer's unused phone codes and revoke their phone sessions:

   ```sql
   DELETE FROM mobile_auth_codes WHERE actor = '<owner id>' AND subject_kind = 'customer';
   UPDATE mobile_sessions SET revoked_at = CURRENT_TIMESTAMP
     WHERE actor = '<owner id>' AND subject_kind = 'customer' AND revoked_at IS NULL;
   ```

3. Restart the API workers after both database changes commit.

Each revoked session then ends on its next request. The customer can sign in again. The recipe cannot block that sign-in, because the account has no disabled state.

## Ownership and optional composition

`PersonalAccount.id` is an app-owned UUID. Every account's owner ID is `customer:<UUID>`, for email-first and Google-first accounts alike. Host users keep their `google:<sub>` owner ID. Profiles, agent actors, optional mobile purchase records, and owner-scoped app data use the owner ID, so customer data and host data never mix. This holds when a customer uses the same Google account or email address as a host user. Linking changes the method mapping only.

Customer browser claims use `auth_method: customer`, `sub` equal to the account's owner ID, and `account_id` equal to the app UUID. The host API continues its ownership checks. Existing bearer credentials do not gain customer access or new scopes. Customer sessions do not issue legacy agent keys or host-only mobile credentials. They cannot list or revoke CLI keys (step 7). Purchases still require their separate purchase credentials.

For optional Stripe composition, keep host and customer accounts apart. For a `customer:` owner ID, use `await account_for_owner(db, authenticated_owner_id)` in host code after authenticating the owner, and return the account's `id` from the billing account resolver. For a host owner ID such as `google:<sub>`, return the owner ID itself, as a standalone install does. Then a host user and a customer with the same Google account never share one billing account. The stripe-checkout guide shows this resolver. The caller owns the transaction.

For mobile-purchases with StoreKit, keep its own `purchase_account_resolver`. Do not replace it with `account_for_owner`. It already gives each owner ID its own purchase account, so a host user and a customer never share one. Its purchase account IDs are StoreKit UUIDs, not customer account IDs.

`account_for_owner` also accepts a host `google:<sub>` owner ID. It returns the customer account that the same Google identity signs in to, and raises `LookupError` if there is none. With `email=`, it creates that account in a savepoint. On SQLite, make a write in the transaction before this call if a later rollback must remove the account. Otherwise the savepoint commits on its own. An account from before `0.6.0-pilot` raises `AccountUpgradeRequired`, and an account that waits for deletion raises `AccountPendingDeletion`. Both are subclasses of `LookupError`. Refuse the request on every `LookupError`. Neither recipe imports the other at runtime. Preserve a pre-existing paid binding when adding customer auth; follow the Stripe guide's reconciliation rules. Synthetic examples may use `pilot_once`, `pilot_monthly`, and feature `pilot_premium`.

## Verify

Install only this overlay into a fresh Google-mode host and apply the shared edits above. Use the recording sender and fake Google fixtures. From the installed host root:

```sh
.venv/bin/python -m pytest -q tests/integration/test_customer_auth_recipe.py
.venv/bin/python -m pytest -q tests/integration/test_customer_auth_phone.py
.venv/bin/python -m pytest -q tests/integration/test_customer_auth_methods.py
.venv/bin/python -m pytest -q tests/
.venv/bin/ruff check app/auth/customer.py app/auth/customer_mobile.py app/customer_methods app/services/customer_identity.py app/services/customer_deletion.py app/routes/customer_auth.py app/routes/customer_account.py app/cli/commands/customers.py app/db/customer_models.py app/db/migrations/versions/recipe_customer*.py tests/customer_fakes.py tests/integration/test_customer_auth_recipe.py tests/integration/test_customer_auth_phone.py tests/integration/test_customer_auth_methods.py
.venv/bin/ruff check .
pnpm install --no-frozen-lockfile
pnpm --filter client typecheck
pnpm --filter client test --runInBand
pnpm --filter client export:web
```

If `pnpm install` changes `pnpm-lock.yaml`, commit it with the recipe. The app's Docker build and CI run `pnpm install --frozen-lockfile`, and they stop when `pnpm-lock.yaml` does not match the `package.json` files.

On an app that skipped step 8, leave out the `test_customer_auth_phone.py` and `test_customer_auth_methods.py` commands. Leave `app/auth/customer_mobile.py` and those two test files out of the first `ruff` command. `test_customer_auth_methods.py` checks, on an app that has step 8, that the recipe loads and deletes an account without the file.

The host suite covers Google sessions, native app sessions, agent keys, CLI login/pages, MCP, and owner-scoped profiles. The recipe tests cover normal Google without `auth_time`, public enrollment, separate owner/new-method proof, expiry, replay, browser/intent/account binding, collisions, sandbox admission before sends/counters, approved recipients, bad claims, sender errors, configuration, CSRF, logout, registration events, local callback routing, and the CLI key routes that refuse a customer session. They also check that a customer who uses the operator's Google account or email address reads and changes only their own profile with `/api/me`. An account with an old `google:` owner ID is refused on its session, a new email or Google sign-in, a link from the host session, and `account_for_owner`, and the refusal writes no row. Other tests cover reauthentication from a customer session and from the host session, a refused link start that creates no account, and registration only for a sign-in that creates the account. The optional Stripe case also checks that a host user and a customer with the same Google account get separate billing accounts. The Postgres check races two first requests from one host Google user. The optional Stripe case skips when Stripe is absent.

The phone tests sign a customer in with an email code and with Google, confirm phone sign-in, and call `/api/me` with the phone credential. They check that the phone sign-in page shows a customer exactly when `GET /auth/session` reports one: signed out, signed in, mode off, sandbox email no longer approved, and an account from before 0.6.0-pilot. For an `Authorization` header, a test calls `mobile_customer_session` directly and checks that it ignores the cookie. Through a phone request, they check each row of the table in "Phone app" except two. A test calls `mobile_customer_active` directly for an unknown actor. Bootstrap's own tests cover the last row. They also check that the CLI key routes refuse a customer phone session, that turning the mode off refuses the code exchange, and that the SQL in "Phone app" ends one customer's sessions and unused codes. They check that the active check refuses a `google:` actor and an account with no email identity. They check that the server keeps a Google return path only for a sign-in, only when it stays on this app and is ASCII text, and only for the sign-in that sent it. They also check that the return path works when `success_path` is unset.

The client tests cover the web form and the phone build. The web form test checks CSRF and the cookie on every request, no `Authorization` header, eight-digit codes only (including a pasted code with separators), the email shape check, one request for a double press, separate owner and new-method proofs, Google HTTPS URLs only, controls kept disabled while leaving for Google and enabled again after a back-cache restore or a stopped navigation, a kept email-code step after a back-cache restore, the fixed error texts, focus after Enter, "Start again", "Continue" after a sign-in, the reset on a mode change, and that unmount clears a pending code. It also checks that the account screen keeps "Sign-in method added." when the session email changes after a link, and that no browser storage is used. It checks that a Google sign-in sends `next`, and that an email sign-in and a link do not. The phone build test checks that the sign-in screen renders nothing with the default methods and that no request is made. The method tests cover the phone and Apple steps, the restore offer, the native Apple button, and deletion on each platform.

From the catalog root, using the installed fixture's Python and a cached `postgres:16-alpine` image:

```sh
/path/to/disposable-app/.venv/bin/python recipes/customer-auth/checks/postgres_check.py /path/to/disposable-app
uv run --no-project --with pytest pytest -q -p no:cacheprovider tests
uvx ruff check --no-cache recipes tests
```

The `-p no:cacheprovider` and `--no-cache` options keep cache folders out of the catalog checkout.

The method tests use Twilio and Apple test doubles in the process, and no test makes a network request. They cover phone linking, unlinked and refused numbers, the caps, owner proof, bad Apple tokens, replay, restore, permanent deletion, a failed cleanup step, and the legal hold.

The Postgres check creates its own container and dynamic loopback port. It applies the 0.7 schema, adds an account as version 0.7.1 writes it, upgrades, and checks that the account, profile, and session still work. It checks metadata, races phone links, restores, and three deletion workers, races email verification and rate counters, then downgrades to the host head before the install. It reads that head from the `down_revision` of the installed `recipe_customer_auth.py`. It removes the container and temporary files. It does not pull an image or connect to an existing database. Run it on an app that has only this recipe's migrations. In an app with other recipe migrations or a merge revision, the check fails at an Alembic step.

Use the login and account screens on the website at phone (390 px) and desktop (1440 px) widths, in both themes. Verify email sign-in, owner confirmation, linking, sign-in with the linked email, and sign-out with fake services. The recipe has no command that starts the server with the recording sender and fake Google. `from_config` refuses `synthetic` mode, so only the tests inject it. To do this browser check, write a local-only startup that injects the synthetic runtime after the host's startup, and do not commit it. Run the Expo web dev server with `API_PROXY_TARGET` set to that server, and set `[customer_auth].origin` to the dev server's address. The mock Google transport cannot complete a browser redirect to Google, so the recipe tests cover the Google return.

Real-provider verification remains a separate activation step. It requires the exact approved Google subject and inbox, host admission gate, External OAuth client and callback, verified transactional sender, HTTPS cookie configuration, and server-only credentials. This recipe's automated checks use synthetic data and make no real provider calls.

## Rollback

To turn off one method, remove it from `methods` and from `config.ts`. Its linked rows stay.

Before you turn a method off, look for accounts that would keep no method that confirms the owner. Such a customer cannot delete the account or add a method, and the Account screen tells them to contact support. A text code confirms the owner only when the phone is the account's one method, so a linked phone does not help these accounts. In the first list of this query, put only the issuers of the methods that stay on. This example turns Apple off:

```sql
SELECT a.id FROM recipe_customer_accounts a
WHERE NOT EXISTS (
  SELECT 1 FROM recipe_customer_identities i
  WHERE i.account_id = a.id
    AND i.issuer IN ('email-code', 'https://accounts.google.com')
)
AND EXISTS (
  SELECT 1 FROM recipe_customer_identities i
  WHERE i.account_id = a.id AND i.issuer <> 'phone'
);
```

The second condition leaves out accounts with only a phone, because a text code still works for them. When you turn text codes off, remove that condition.

The issuer of Apple is `https://appleid.apple.com`. A customer with only Google can add an email first. A customer with only Apple cannot, so keep Apple on until those accounts are gone, or handle each deletion request by hand.

Unset `mode` and restart to disable customer access. The deletion worker then stops too, so due deletions wait. Keep the runtime for logout while sessions drain, or revoke customer sessions before removal. Existing host auth remains available. Preserve identity and owner rows while reviewing recovery: reverting to Google-only auth cannot recover an email-first owner's data.

With `mode` unset, each customer phone session ends on its next request (`403 not_allowed`). A phone that sends no request keeps its row until the session expires. Google phone sessions are not affected.

### Return to 0.7.x

The downgrade from `recipe_customer_v3` has a guard. It stops while version 0.7 would mishandle an account. Keep `0.7` stopped until the downgrade passes. Run the commands from a shell that has the `0.8` files, because `0.7` does not have this migration.

First check that a return is possible. Do these checks while `0.8` runs. If one fails, stay on `0.8`.

1. Run `alembic -c app/db/migrations/alembic.ini current`. It must print `recipe_customer_v3 (head)`. If the app has later migrations, a downgrade also reverses them, so get a reviewed plan first.
2. Look for accounts with a pending deletion or a legal hold:

   ```sql
   SELECT id, status, delete_after, legal_hold FROM recipe_customer_accounts
   WHERE status <> 'active' OR legal_hold;
   ```

   The query must return no row.

   - Do not remove an active legal hold to pass this check. Version 0.7 cannot keep the hold, and without it the worker can delete a due account.
   - No operator tool finishes or restores a pending deletion. The customer restores the account with a sign-in, or the worker deletes it after the grace period. Wait for one of them.
3. Look for accounts that `0.7` cannot sign in, because they have no email-code or Google sign-in:

   ```sql
   SELECT a.id FROM recipe_customer_accounts a
   WHERE NOT EXISTS (
     SELECT 1 FROM recipe_customer_identities i
     WHERE i.account_id = a.id
       AND i.issuer IN ('email-code', 'https://accounts.google.com')
   );
   ```

   The query must return no row. An account in this list has only Apple, only a phone, or both. Its customer loses access on `0.7`, and the downgrade guard does not catch an account with only Apple after step 6. A customer with only Apple cannot add an email or Google.

Then do the return in a maintenance window:

4. Stop public requests and every private caller. Stop every `0.8` process, which also stops its deletion worker, and wait for each one to exit. Make a database backup.
5. Run the queries of steps 2 and 3 again, because customers could change their accounts until step 4. If one returns a row, start `0.8` again and stop here.
6. Revoke the Apple tokens at Apple, then delete the rows of `recipe_customer_apple_tokens`. The recipe has no command for this. Use a reviewed script that calls `unseal` and `AppleProvider.revoke` from `app/customer_methods/apple.py`, with the same `CUSTOMER_AUTH_PEPPER` and Apple settings. Then delete the `phone` rows of `recipe_customer_identities`. After step 5, each of these customers still has an email code or Google.
7. Run `alembic -c app/db/migrations/alembic.ini downgrade recipe_customer_v2`. If the guard stops it, do not start `0.7`. Find the rows that steps 2 and 6 name, then decide again.
8. Run `current` again. It must print `recipe_customer_v2`.
9. Start `0.7`, check the live app, then allow private callers and public requests. Set the install record back to the `0.7` version.

On Render, the **Shell** needs a running instance, so you cannot stop every `0.8` process. Replace it with one that has no customer sign-in and no deletion work:

1. Turn off auto-deploy, stop the private callers, and turn on maintenance mode.
2. Deploy the `0.8` code with `mode = ""` and `app.state.customer_runtime = None`, as in shared backend step 6. The worker does nothing without a runtime. Wait until this deploy is live and Render has stopped the earlier `0.8` process, as in the cutover.
3. Make a database backup, then run steps 5 to 8 in the Shell. If step 5 returns a row, deploy the earlier `0.8` commit and turn off maintenance mode.
4. [Roll back](https://render.com/docs/rollbacks) to the `0.7` deploy. Wait until it is live and Render has stopped the `0.8` process.
5. Turn off maintenance mode, and start the private callers again.

### Remove the recipe

To remove the recipe, do not downgrade Bootstrap's migration `004_mobile_subject_kind.py`. It belongs to the host, and the host's Google phone sign-in needs it. Remove only the recipe's parts:

1. Unset `mode` as above.
2. Remove `customer_mobile.register(app)` (step 8). Without it, Bootstrap refuses each remaining customer phone session with `503 customer_check_unavailable` and keeps it. The phone sign-in page goes back to Google sign-in.
3. Stop every API worker and wait for it to exit. Delete the remaining customer phone rows before restarting the API. Run these statements only on a database that has `004` applied, because `subject_kind` comes from `004`. An app that skipped step 8 has no customer phone rows; skip this step there.

   ```sql
   DELETE FROM mobile_sessions WHERE subject_kind = 'customer';
   DELETE FROM mobile_auth_codes WHERE subject_kind = 'customer';
   ```

   These statements leave every `google` row in place.

Bootstrap's own rollback of `004` is a separate host step. Its README describes it. It deletes every customer phone row, and it needs its own deploy window.

In an existing app, `004` can follow this recipe's migrations. Downgrading below the recipe then also reverses `004`. Use a removal migration to keep `004` in place. Get a reviewed migration plan if you also need to remove `004`.

On a disposable fixture, downgrade to the inspected prior revision while the migration files remain present. Then remove owned files and shared integrations. Downgrade removes recipe identity, proof, session, rate, and registration tables; it retains host profiles and app data. The downgrade from `recipe_customer_v3` stops while an account waits for deletion, has a legal hold, has a phone number, or has an Apple token, because version 0.7 does not know them. If later migrations depend on these revisions, add a removal migration instead of breaking migration history. Real mapping removal requires an approved account recovery plan.

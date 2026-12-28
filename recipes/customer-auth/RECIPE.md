# Customer auth

Recipe ID `customer-auth`, version `0.11.0-pilot`.

Version 0.11.0-pilot lets a phone-only account get lifecycle email after the customer adds an email address. The first link of an email code, Google, or Apple writes the verified address into the account's registration receipt. The link time becomes the signup time. The lifecycle-email feed then reads the receipt, and the account can opt in to lifecycle email. [Update from 0.10.x](#update-from-010x) has the steps.

Version 0.10.0-pilot added sign-up with only a phone number. With `sms_signup = true`, a correct text code to a number with no account creates an account. The number is then the account's only sign-in method. So the "Text code only" setup is now available. A separate daily cap limits sign-up texts. [Update from 0.9.x](#update-from-09x) has the steps.

Version 0.9.0-pilot uses one owner-proof rule. A customer adds a sign-in method or deletes the account after a recent sign-in in the same browser with any method that the account has. A text code counts too. The emailed owner code is gone. The window is 15 minutes by default. The setting `owner_proof_minutes` changes it. On the website, the owner's Google sign-in becomes a small link under the customer form. [Update from 0.8.x](#update-from-08x) has the steps.

Version 0.8.0-pilot added phone sign-in, Apple sign-in, an account screen, and account deletion. Each sign-in method is a module that you turn on in config. [Update from 0.7.x](#update-from-07x) has the steps.

Add customer accounts to a Google-mode Bootstrap app. Customers sign in with an email code, Google, Apple, or a text code. By default, a text code works only for a phone number that the customer linked first. With `sms_signup = true`, a text code to a new number also creates an account. The overlay includes a sign-in and linking form for the website of the Expo Universal client. Customers can also start sign-in from the phone app. Verified methods resolve to an app-owned account UUID. The account's owner ID is `customer:<UUID>`, so it never equals a host owner ID such as `google:<sub>`. A matching contact email never joins accounts.

Install this recipe independently. It requires no Stripe, mobile purchases, transactional email, or lifecycle email recipe. Use the recording sender and mock Google transport for local verification. For an HTTPS app, configure Google External, and inject a code sender if the setup has email sign-in. Account merging, unlinking, and support-assisted recovery are outside this recipe.

## Choose a sign-in setup

Before you install, ask the person which setup the app uses. Do not choose one for them. Show them these four setups:

| Setup | `methods` | Other settings | Accounts and services the person needs |
| --- | --- | --- | --- |
| Google + text code | `["google", "sms"]` | `sms_signup` is optional. | A Google OAuth client, and a Twilio Verify Service. |
| Email + text code | `["email", "sms"]` | `sms_signup` is optional. | A transactional email sender on HTTPS, and a Twilio Verify Service. |
| Text code only | `["sms"]` | Set `sms_signup = true`. The customer cannot add a second method, so a lost phone number loses the account. | A Twilio Verify Service. |
| Google only | `["google"]` | None. | A Google OAuth client. |

Tell the person these facts before they choose:

- "Text code only" needs `sms_signup = true`. Without it, no person can create an account, and the app refuses to start. In the two other text-code setups, `sms_signup = true` lets a person sign up with a phone number too. Use this for phone-first sign-up, for example in a phone app. See [Phone (text code)](#phone-text-code).
- With sign-up on, the app pays for a text to each new number that a person enters. A daily cap limits these texts. For a public launch, add a bot check, such as Cloudflare Turnstile, if the app's text spend matters. See [Sign-up with only a phone number](#sign-up-with-only-a-phone-number).
- An account from a text-code sign-up has no other method. If the customer loses the phone and the number, the customer loses the account. The recipe has no support-assisted recovery. In a setup with Google or email, ask the app to suggest that such customers add Google or an email on the Account screen. In "Text code only", the customer has no second method to add. So this risk stays for every account until the app turns on another method.
- The app can add Apple to any setup later. Apple needs an Apple Developer Program membership for an organization. See [Apple](#apple).
- Any method that the account has confirms the owner, a text code too. Phone companies give old numbers to new people. So with a text-code setup, a person who gets a customer's old number can sign in, then add a method or delete the account within the owner-proof window (15 minutes by default). For an account that has only that number, the new holder gets the whole account. A SIM swap has the same result. See [Phone (text code)](#phone-text-code).

Set the chosen `methods` in `[customer_auth]` and in `client/src/recipes/customer-auth/config.ts`, as [Runtime configuration](#runtime-configuration) shows. Set `sms_signup` in `[customer_auth]` and `SMS_SIGNUP` in `config.ts` to the same value. Then record the choice in the app's `AGENTS.md` and `README.md`. Add this section to each file. Replace the angle-bracket parts:

```md
## Customer sign-in

Customers sign in with <setup name>: `methods = <methods list>` and `sms_signup = <true or false>` in `[customer_auth]`.
The app owner chose this setup on <date>. Do not change it without the owner's approval.
To change it, change `methods` and `sms_signup` in `config/app.toml` and `config/render.toml`, and `METHODS` and `SMS_SIGNUP` in `client/src/recipes/customer-auth/config.ts`.
```

## Compatibility and owned files

Use an app with the Expo Universal client in `client/`. The install fixture uses the [public Bootstrap pin](../../tests/recipe_install/bootstrap.toml). Its tests need `/api/me` and migration `004`. For an older web app from catalog commit `1862609`, keep the frontend and apply the backend upgrade below to get the CLI key fix. Use Python 3.12 or newer, FastAPI, async SQLAlchemy, Alembic, Authlib, HTTPX2, and the host's Google helpers and fake-Google fixtures. The form uses the client's React Native, React Native Web, NativeWind, and Jest setup.

Record the catalog and app commits before edits. Record the app's Alembic head before the copy, as step 5 of the shared backend integration shows. Review overlapping paths, then copy `overlay/` into the app branch. This recipe owns:

- `app/db/customer_models.py`
- `app/db/migrations/versions/recipe_customer_auth.py`
- `app/db/migrations/versions/recipe_customer_proofs.py`
- `app/db/migrations/versions/recipe_customer_methods.py`
- `app/db/migrations/versions/recipe_customer_receipts.py`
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
- `client/src/recipes/customer-auth/redirect-lock.ts`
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
- `client/tests/customer-auth-login.test.web.tsx` (copy it only with the login edit in [Frontend integration](#frontend-integration), not with page-sign-in)
- `client/tests/customer-auth-login.test.native.tsx` (copy it only with the login edit in [Frontend integration](#frontend-integration), not with page-sign-in)

`checks/postgres_check.py` is a catalog check, not app runtime code. Record the version, source commits, settings choices, and SHA-256 of each copied file in `.recipes/installed.json`, using the [catalog format](../../README.md#record-and-update-a-recipe). The app owns its copied source. A repeat install must compare hashes and preserve local changes. Review each overlap before upgrading.

For example, an install record identifies `customer-auth` at `0.11.0-pilot`, the full catalog commit, the app commit before integration, and each owned path with its installed SHA-256 in `sha256`. To also record the catalog source hash, name the field `source_sha256`. Compute hashes from the actual files; do not copy another fixture's hashes. Keep shared edits in a separate reviewed list: middleware, auth routes, CLI key routes, `app/cli/main.py`, `NATIVE_APP_OPERATIONS` in `app/auth/mobile.py`, main router/startup, `pyproject.toml` and `uv.lock`, Alembic imports, `config/app.toml`, `config/render.toml`, `.env.example`, `render.yaml`, and the client files (`client/package.json`, `client/app.json` with Apple, `client/src/app/login.tsx`, `client/e2e/a11y.e2e.ts`, `client/src/app/(app)/home.tsx`, `client/src/analytics/page-view.ts`, and `client/src/analytics/page-view.web.ts`).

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

   Record the result. On a new install, set only `recipe_customer_auth.py`'s `down_revision` to that recorded head. The shipped file names `002`. Do not assume a number. Bootstrap adds migrations over time. `recipe_customer_proofs.py`, `recipe_customer_methods.py`, and `recipe_customer_receipts.py` follow it in order. Stop on a revision collision. After the copy and that change, run the command again. It must show one head, `recipe_customer_v4`.

   If the command shows more than one head before the copy, another recipe already added a branch. Run `.venv/bin/alembic -c app/db/migrations/alembic.ini merge -m "merge recipe heads" heads` to create a merge revision. If your app predates the migration template and has no `script.py.mako`, write the revision in `app/db/migrations/versions/`. Use a `down_revision` tuple of all heads and empty `upgrade()` and `downgrade()` functions. Change only the `down_revision` of the recipe's first revision that no database has applied. Keep the recipe's later revisions chained as shipped. Never edit a revision that a database has already applied. A reviewer approves a merge revision before it reaches a shared database. The merge revision is then the recorded head: set `recipe_customer_auth.py`'s `down_revision` to it.
6. Configure `app.state.customer_runtime` during startup, before serving requests. Missing runtime, an unknown or mismatched mode, invalid runtime settings, or an invalid host `SESSION_SECRET` returns `503 customer_auth_disabled`. `from_config` needs an email code sender only when `methods` contains `email`. A new app has no email code sender. If your setup contains `email`, set the runtime to `None` until you add a sender. Do this in the `lifespan` function of `app/main.py`, before `yield`, and keep `mode = ""`:

   ```python
   # customer-auth: no code sender yet, so customer routes return 503 customer_auth_disabled.
   app.state.customer_runtime = None
   ```

   A setup without `email` needs no sender. Call `from_config` without `sender`, as [Runtime configuration](#runtime-configuration) shows.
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

   Register the functions even while `mode` is empty. With `mode` empty, they end each customer phone session. Without them, Bootstrap keeps each session and answers `503`. Because the session function is registered, the phone sign-in page sends a signed-out person to the website's login screen, not straight to Google. On the website, that screen shows the customer form first and the link "App owner? Sign in" under it.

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

### Update from 0.10.x

This update adds one data migration, `recipe_customer_v4`, and no new setting. The migration changes no schema.

Changes:

- After a text-code sign-up, the account's registration receipt has an empty `recipient_email`. The first link of a method that gives a verified email address writes that address into the receipt. These methods are an email code, Google, and Apple. For Apple, the receipt gets the address that Apple gives, also a private relay address, as at an Apple sign-up.
- The same link sets the receipt's `verified_at` to the link time. `event_id` and `recipient_ref` do not change.
- The link writes the receipt in the same transaction as the new method, after it locks the account. If the link fails, the receipt stays empty.
- When the receipt has an address, a later link does not change it. A receipt from an email, Google, or Apple sign-up does not change.
- The link does not call the registration callback. A host that uses `on_registered` and no feed gets no event for the added address.
- The lifecycle-email feed of its section "Signups" needs no change. The link time becomes the signup time. The lifecycle-email runner reads the receipt on its next tick, or when the customer opts in. The enrollment then waits for the customer's consent. The consent window starts at the signup time, so it starts at the link. The sequence starts when the customer opts in.
- Under 0.10, a link of an email code, Google, or Apple left the receipt empty. Migration `recipe_customer_v4` fills those receipts at deploy. The [Receipts migration](#receipts-migration-recipe_customer_v4) explains what it fills and what it skips.
- A restore fills an empty receipt with the same rules as the migration, under the restore's account lock. So an account that waited for deletion while the migration ran gets its receipt when the customer restores it.
- A receipt gets only an address that the lifecycle-email recipe accepts: 3 to 320 characters, exactly one `@`, no space, and no character that does not print. Examples of a character that does not print are a zero-width space (U+200B) and a soft hyphen (U+00AD). The lifecycle-email recipe refuses an address that breaks these rules, so one receipt with it would stop the lifecycle-email feed. Sign-in does not change: it accepts the same addresses as 0.10. The rules apply to each receipt write:
  - A sign-up with a refused address stores an empty `recipient_email`. This includes a sign-up that finishes with an email code sent before the update.
  - A link with a refused address does not fill the receipt. A later link with a usable address fills it.
  - A restore and the migration skip a refused address and take the next usable one.
- A receipt that has an address from before 0.11 is not checked again.

Steps:

1. Work on a branch of the app.
2. Before you copy the overlay, run `alembic -c app/db/migrations/alembic.ini heads`. Record the head. If it shows more than one head, stop and merge the heads with a reviewed merge revision first. The steps below need one head.
3. Copy `overlay/` over the installed files after you compare their hashes. Keep your installed migration files, and add the new `recipe_customer_receipts.py`. Its `down_revision` is `recipe_customer_v3`. If the head from step 2 is a later revision, for example one from the lifecycle-email recipe, set this `down_revision` to that head. The 0.7 update uses the same rule.
4. Run `alembic -c app/db/migrations/alembic.ini heads` again. It must show exactly one head, `recipe_customer_v4`. If it shows two heads, correct the `down_revision` of step 3.
5. If the host copies receipts to its own store, make that store accept one change from an empty `recipient_email` to an address, with a new `verified_at`. The lifecycle-email recipe needs no change.
6. Run [Verify](#verify). Continue only when every command passes.
7. Deploy, and update the install record to `0.11.0-pilot`. The pre-deploy command applies `recipe_customer_v4`. You do not run SQL by hand.

#### Receipts migration (`recipe_customer_v4`)

The migration is a data change only. It imports no app code. It fills the empty receipt of each account that meets all these conditions:

- The account is active.
- The account has an email-code, Google, or Apple identity with an address.
- One of these addresses meets the rules of the lifecycle-email recipe: 3 to 320 characters, exactly one `@`, no space, and no character that does not print.

The recipe does not record when a method was linked. So the migration takes the first such address in issuer order: email code first, then Google, then Apple. This is the order that the recipe uses to pick an account's contact address. It sets `verified_at` to the migration time, and that time becomes the signup time. The lifecycle-email runner reads the receipt on its next tick, or when the customer opts in, because that time is in the enroll window. The consent window starts at that time too. `event_id` and `recipient_ref` do not change.

The migration skips these receipts:

- A receipt that has an address.
- The receipt of an account that waits for deletion. If the customer restores the account, the restore fills it.
- The receipt of an account whose addresses all break the lifecycle-email rules. That receipt stays empty, and the lifecycle-email recipe does not enroll the account.

On Postgres, the migration locks each account row (`FOR NO KEY UPDATE`), as the app does. It then checks the status and the receipt again. So a deletion request or a link that holds the account finishes first. A second run changes nothing. If a new link fills a receipt first, the migration skips that receipt.

The pre-deploy command runs the migration while the 0.10 release still serves requests. In that window, 0.10 can link an email to a phone-only account, or restore an account. Such an account keeps an empty receipt until a later link or restore under 0.11 fills it.

To go back to 0.10, roll back the application code only. Do not run an Alembic downgrade. In an app with a later migration, for example one from the lifecycle-email recipe, a downgrade to `recipe_customer_v3` also reverses that migration and can drop its tables. Keep `recipe_customer_receipts.py` in the 0.10 code, and keep the applied `recipe_customer_v4` revision. The 0.10 code works with filled receipts: it reads a receipt that a link or the migration filled as a normal receipt.

### Update from 0.9.x

This update has no migration. With the default `sms_signup = false`, sign-in works as in 0.9.

Changes:

- New settings `[customer_auth].sms_signup` (default `false`) and `sms_daily_signups` (default 50). See [Sign-up with only a phone number](#sign-up-with-only-a-phone-number).
- `methods = ["sms"]` without `sms_signup = true` is an invalid configuration. `CustomerRuntime.from_config` raises `ValueError`, so the app does not start. A 0.9 app could use this setup for returning customers only: their accounts came from a method that the app later turned off. Step 4 tells you what to do for such an app.
- `config.ts` has the new constant `SMS_SIGNUP`. The host test that compares `config.ts` with the TOML files checks it too.
- An account with a phone number and no email can sign in. The mode admits it by its number: every number in `public` mode, and `allowed_phone_number` in `sandbox` mode. In 0.9 such an account did not exist.
- `POST /api/customer/deletion/start` accepts `method: "sms"`. The phone app's account screen uses it for an account that has a phone number but no email code and no Apple on that device. It texts a code to the account's number. `/confirm` takes that code in `code`, as for an email code.
- `POST /api/customer/deletion/confirm` locks the account row before it uses up the deletion intent, as the deletion purge does. After the lock, it checks the intent again: an intent that expired during the wait gets `403 verification_failed`.
- Each deletion request uses up the account's open deletion intents. If a request uses up the intent before the confirm claims it to check the proof, the confirm gets `403 verification_failed`. A confirm can pass the proof check and then wait for the account lock. If a request uses up its unexpired intent during that wait, the confirm gets `409 deletion_already_requested`. This is also true when a restore follows the request.
- `POST /api/customer/deletion/confirm` with a missing or wrong intent returns `403 verification_failed` in every setup, for a code and for an Apple result. Only an intent of this deletion whose method is now off gets `404 method_disabled`. In 0.9 a missing intent got `404 method_disabled` when email or Apple was off.
- `POST /api/customer/deletion/start` with `method: "sms"` commits its rate counts first. Then it locks the account and adds the intent in a second transaction. So the start does not hold the shared app-wide cap while it waits for the account lock. If a deletion request committed after the route read the number, it returns `409 deletion_already_requested`. If the number is no longer linked, it returns `409 method_not_linked`. It sends no text in either case, and it keeps the counts.
- The sign-in start uses up the per-number and per-IP caps for every number, also when the sign-up cap or the app-wide cap refuses the text. The phone-app deletion start uses the same rule.
- When a daily text cap refuses a text, the app logs `customer_sms_cap_reached` once for each cap in each UTC day. See [Phone (text code)](#phone-text-code).
- The sandbox check at startup now follows `methods`: `allowed_email` for email or Google, `allowed_google_subject` for Google, and `allowed_phone_number` for a text code. A sandbox app with `sms` in `methods` and no valid `allowed_phone_number` does not start.
- The phone sign-in page shows "the phone number ending in" and the last two digits for an account that has no email.
- The registration event `VerifiedRegistration` has the new field `method`. After a text-code sign-up, the receipt's `recipient_email` is an empty string. See [Optional registration callback](#optional-registration-callback).

Steps:

1. Work on a branch of the app.
2. Copy `overlay/` over the installed files after you compare their hashes. Keep your installed migration files.
3. In `client/src/recipes/customer-auth/config.ts`, keep your `METHODS` and Apple values, and add `export const SMS_SIGNUP = false;`, or the value that you set in TOML.
4. If the app has `methods = ["sms"]`, the app does not start with the default `sms_signup = false`. Before you deploy, ask the person which change they want. One choice is to add a method that creates accounts, `email` or `google`, to `methods` and to `config.ts`. The other choice is to turn sign-up on in step 7. If the person wants neither, stay on 0.9.
5. If the app runs in `sandbox` mode with `sms` in `methods`, set `allowed_phone_number` to the approved number. It must be a mobile number in a country of `sms_countries`, in E.164 form. Without it, the app does not start.
6. If a registration callback or a feed sends email, make it skip a receipt with an empty `recipient_email`. Do this step before step 7. See [Optional registration callback](#optional-registration-callback). **Warning: a lifecycle-email feed from before customer-auth 0.10.0-pilot has no `recipient_email != ""` filter. After the first text-code sign-up, each lifecycle tick can raise an error while that receipt is in the feed. The runner logs `Lifecycle tick failed` and tries again on the next tick, so lifecycle email can stop. Add the filter of the lifecycle-email recipe, section "Signups", before you set `sms_signup = true`.**
7. To turn sign-up on, ask the person first. Tell them the facts in [Choose a sign-in setup](#choose-a-sign-in-setup). Then set `sms_signup = true` in `config/app.toml`, `config/render.toml`, and `SMS_SIGNUP` in `config.ts`, and record the setup in the app's `AGENTS.md` and `README.md`.
8. Run [Verify](#verify). Continue only when every command passes.
9. Deploy, and update the install record to `0.10.0-pilot`.

To go back to 0.9 from a setup with Google or email, first turn sign-up off and deploy. In "Text code only", you cannot turn sign-up off: with `methods = ["sms"]` and `sms_signup = false`, the app does not start. First add `email` or `google` to `methods` and to `config.ts`, then turn sign-up off and deploy. Or stay on 0.10. Then look for accounts with no email-code, Google, or Apple sign-in:

```sql
SELECT a.id FROM recipe_customer_accounts a
WHERE NOT EXISTS (
  SELECT 1 FROM recipe_customer_identities i
  WHERE i.account_id = a.id
    AND i.issuer IN ('email-code', 'https://accounts.google.com', 'https://appleid.apple.com')
);
```

Version 0.9 refuses each account in this list, so its customer loses access. Ask such a customer to add Google or an email first, or stay on 0.10.

### Update from 0.8.x

This update has no migration. The columns `step_up_hash` and `step_up_contact` of `recipe_customer_intents` stay in the schema, so that the update needs no schema change. Version 0.9 does not use them.

API changes:

- `POST /auth/customer/link/verify` is gone. A link no longer sends an owner code. The `:owner` intent suffix of the code sender is no longer used.
- Every link start (email, Google, Apple, and text code) and `POST /auth/customer/deletion` need owner proof. Owner proof is a sign-in in this browser within the owner-proof window, with any method that the account has and that is on. Without it, the request gets `403 owner_proof_required`. `403 google_proof_required` and the `owner_verified` field of the email start are gone.
- A link must finish within ten minutes of its start, or within the owner-proof window if that is shorter.
- A finished link does not renew owner proof. The new session keeps the sign-in time and the method of the session that started the link.
- A link of a kind that the account already has gets `409 method_already_linked`. For a phone number, the code stays `409 phone_already_linked`.
- The new setting `[customer_auth].owner_proof_minutes` sets the window. The default is 15, and the range is 1 to 60. Version 0.8 used five minutes.
- `GET /api/customer/account` has the new fields `owner_proof_expires_at` and `owner_proof_seconds_left`.
- A refused Google or Apple callback in a browser flow, with `success_path` set, now redirects with `303`: to `/login?error=signin_failed` for a sign-in, or to `/account?error=signin_failed` for a link or a reauthentication. The account path is the runtime's `account_path`. Version 0.8 returned `401` JSON, except for a cancelled Apple sign-in, which went to `/login?error=login_failed`. With `success_path` set to `None`, the callback still returns `401 verification_failed`. Only a link of a kind that the account already has returns `409 method_already_linked`.
- A host Google session cannot start a link of any kind. It must first do a customer `reauth`, which is the owner proof.
- `CustomerRuntime.from_config` needs a `sender` only when `methods` contains `email`.

Steps:

1. Work on a branch of the app.
2. Copy `overlay/` over the installed files after you compare their hashes. Keep your installed migration files. Copy the new `client/tests/customer-auth-login.test.web.tsx` and `client/tests/customer-auth-login.test.native.tsx` only with the recipe's login edit.
3. Apply the new login edit in [Frontend integration](#frontend-integration): on the website, the owner's Google button becomes the link "App owner? Sign in" under the customer form. The link and the customer buttons share the page's redirect lock from `redirect-lock.ts`. The phone app gives the lock back as soon as `signIn` returns. In `client/e2e/a11y.e2e.ts`, change the name of the login-screen button from "Sign in with Google" to "App owner? Sign in".
4. If your code sender has a branch for the `:owner` suffix, you can remove it.
5. If a client of the API reads `owner_verified` or calls `link/verify`, change it. A link start now returns the same reply as the other starts.
6. Record the [sign-in setup](#choose-a-sign-in-setup) in the app's `AGENTS.md` and `README.md`.
7. Run [Verify](#verify), including the new lint command. Continue only when every command passes.
8. Deploy, and update the install record to `0.9.0-pilot`.

Some links that started under 0.8 can still finish after the update. A link finishes only when all of these conditions are true:

- The link got its owner proof under 0.8. An Apple or text-code link got it at its start. An email link that a fresh Google sign-in proved also got it at its start. An email or Google link with an owner code got it when the customer entered that code.
- The link finishes in the browser that started it, and that browser still has a customer session of the account.
- The proof of the new method is valid, and the account has no method of that kind yet.
- The link finishes before its intent expires, ten minutes after its start. The link also finishes within the 0.9 owner-proof window (`owner_proof_minutes`, 15 minutes by default) after its owner proof.

Other links fail. For example, an email or Google link that has no confirmed owner code fails. An API request, such as the email verification or a Google callback with `success_path` set to `None`, gets `401 verification_failed` JSON. A Google callback in a browser flow redirects with `303` to `/account?error=signin_failed`. The account screen then shows "Sign-in did not finish. Try again." Tell customers to start such a link again. Every 0.8 link expires ten minutes after the update or earlier.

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
3. Apply the migration with the app's migrate command. Then run `alembic -c app/db/migrations/alembic.ini current`. It must print `recipe_customer_v4 (head)`, or the app's own later head. If it does not, do not start `0.8`. Start `0.7` again, because it works with either schema.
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

Browser and phone sessions stay valid. A session from before the update does not record its sign-in method, so it must sign in again before it adds a method or deletes the account.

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

Add the `allowed_` settings to the table only for sandbox mode. Sandbox mode needs the setting of each enabled method: `allowed_email` for email or Google, `allowed_google_subject` for Google, and `allowed_phone_number` for a text code. Without it, the app does not start. List `CUSTOMER_AUTH_PEPPER=` with an empty value in `.env.example`, and put the real value in the gitignored `.env` for local runs. Declare it in `render.yaml` under the web service's `envVars`, then set the value in the Render dashboard:

```yaml
      - key: CUSTOMER_AUTH_PEPPER
        sync: false
```

| Setting | Value |
| --- | --- |
| `mode` | Blank disables access. `synthetic` requires recording email and mock Google. `sandbox` restricts the approved tester. `public` enables public enrollment. |
| `methods` | The enabled sign-in methods. Default `["email", "google"]`. |
| `deletion_grace_days` | Days between a deletion request and permanent deletion. Default 30. 0 deletes at once. Set the same number in `config.ts`. |
| `owner_proof_minutes` | The owner-proof window in minutes: how long after a sign-in the customer can add a method or delete the account. Default 15. Allowed 1 to 60. See [Sign-in and linking API](#sign-in-and-linking-api). |
| `origin` | Exact HTTPS origin, without path or trailing slash. Loopback HTTP is allowed only for synthetic transports. |
| `CUSTOMER_AUTH_PEPPER` | At least 32 secret bytes when UTF-8 encoded; shared by all workers. Rotation invalidates outstanding email proofs. It also makes stored Apple tokens unreadable: see [Apple](#apple). |
| `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET` | This app's Google OAuth client. |
| `allowed_email` | In sandbox mode, one normalized approved inbox. No aliases or alternate addresses are admitted. |
| `allowed_google_subject` | In sandbox mode, the exact approved Google `sub`, prebound to that inbox. |
| `allowed_apple_subject`, `allowed_phone_number` | In sandbox mode, the one approved Apple `sub` and the one approved number. The number must be a mobile number in a country of `sms_countries`, in E.164 form, for example `+14155552671`. Otherwise the app does not start when `sms` is in `methods`. |

[Methods](#methods) lists the settings of each method.

The existing host `SESSION_SECRET`, secure cookie settings, and exact-origin CSRF contract still apply. In local development, the Expo web dev server (Metro) serves the website on `http://localhost:8081` and forwards `/auth/` and `/api/` to FastAPI. It keeps the browser's `Origin` header, so set `origin = "http://localhost:8081"` for a local synthetic run. A proxy that changes `Origin` makes every customer write fail with `403`.

The client's login screen shows "Sign-in is not set up for this app yet" when `GET /auth/session` returns 503, and it then hides the customer form. That route returns 503 when any host Google setting is missing or invalid: `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`, `SESSION_SECRET`, a non-empty `[auth].auth_allowed_emails`, or a base URL (`[auth].app_base_url` or the host URL). The host function `missing_settings()` in `app/auth/middleware.py` lists them. A customer-only deployment must still set these values, or change the host's not-configured gate. Otherwise the login form never shows. The sandbox host must also keep legacy Google auth restricted to the approved tester; customer routes do not change the old allowlist. Use a dedicated sandbox database. Do not reuse public sessions or identity state when activating sandbox mode.

For a local fixture, inject `CustomerRuntime(origin=..., pepper=..., sender=RecordingEmailSender(), google=GoogleExternal(..., httpx2.MockTransport(...)))` and set `mode = "synthetic"` in `[customer_auth]`. The tests demonstrate this setup. Recorded codes stay in test memory. The database stores an HMAC of each code and intent, not the code itself. There is no code-reading HTTP endpoint.

For an HTTPS app, construct the runtime during startup:

```python
from app.services.customer_identity import CustomerRuntime

app.state.customer_runtime = CustomerRuntime.from_config(
    sender=code_sender,  # Only when `methods` contains "email". Leave it out otherwise.
    on_registered=None,  # Optional host callback; see below.
    success_path="/home",  # Fixed local path after a Google or Apple sign-in.
    on_delete=(),  # Your app's cleanup; see Account deletion.
)
```

On an Expo host, `/` is the public landing screen and `/home` is the signed-in screen. `from_config` defaults `success_path` to `/`, so pass `/home` explicitly.

`from_config` refuses a setup that contains `email` and has no sender with a callable `send_code`. A setup without `email` needs no sender.

`from_config` accepts only explicit `sandbox` or `public` mode. It validates configuration before provider requests. Google uses the fixed discovery URL, Authlib verification, a ten-second HTTP timeout, no environment proxy, and no transport redirects. The route bounds each sender call to ten seconds. The host owns sender client startup and shutdown. Record provider acceptance separately from delivery; a timeout can be ambiguous. A sender error consumes the intent and keeps the generic email-start response.

Register `<origin>/auth/customer/google/callback` exactly in the Google OAuth client. Use an External app with the approved tester during sandbox verification. The default authorization request uses state, nonce, PKCE S256, and `openid email`. Normal Google ID tokens need not contain `auth_time`. The recipe does not use `iat` or `auth_time` as owner proof. It uses the time of the customer's sign-in to this app, with any method. See [Sign-in and linking API](#sign-in-and-linking-api). Authlib still validates signature, issuer, audience, nonce, expiry, and state; the recipe also requires a stable subject, exact audience, and verified contact email. See Google's [OpenID Connect guide](https://developers.google.com/identity/openid-connect/openid-connect).

## Methods

### Email code

No settings. It needs the host's code sender. At least one enabled method must create accounts: email, Google, Apple, or a text code with `sms_signup = true`. Otherwise the app refuses to start.

### Google

Uses the app's Google OAuth client, as [Runtime configuration](#runtime-configuration) describes.

### Phone (text code)

By default, a customer signs up with another method, links a number on the website's Account screen, and can then sign in with a text code. A text code then never creates an account. With `sms_signup = true`, a text code to a new number also creates an account. See [Sign-up with only a phone number](#sign-up-with-only-a-phone-number). [Twilio Verify](https://www.twilio.com/docs/verify) makes, sends, and checks each code. The app never sees or stores one.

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
# A text code to a number with no account creates an account. Keep SMS_SIGNUP in config.ts the same.
sms_signup = false
# Sign-up texts in one UTC day, for the whole app.
sms_daily_signups = 50
```

A text that links a number and a text that signs in count apart for each number and IP address. The app-wide cap counts both. A text that deletes an account in the phone app counts as a sign-in text.

List `TWILIO_API_KEY_SID=` and `TWILIO_API_KEY_SECRET=` in `.env.example`, and declare both in `render.yaml` with `sync: false`.

`sms_daily_global` is your largest possible number of texts in a day. When the per-number or per-IP cap refuses a sign-in text, the request uses no part of the other caps. When the sign-up cap or the app-wide cap refuses it, the request keeps its places in the per-number and per-IP caps, so these caps show nothing about the number. A link that sends no text still counts for its own number and IP address, so the reply is the same whether or not a text went out. The ten-minute limits of [Sign-in and linking API](#sign-in-and-linking-api) apply too. The app accepts mobile numbers only: it refuses toll-free, premium-rate, and landline numbers, and numbers of countries that are not in the list. `+1` covers more than twenty countries, so the check uses the region, not the prefix.

A sign-in does not show whether a number is linked. The reply is the same, the app sends the text after the reply, and every failed code check takes three seconds, also when Twilio is slow. A correct code that Twilio confirms later than that also fails, and the customer starts again. A provider failure is also hidden there, and the log has `SMS provider failed to send`.

A link start hides the same things from a signed-in customer. It gives the normal `202` and sends no text when the app-wide cap is full, when the provider fails, or when the number belongs to an account past its grace period. If customers report that no text arrives, check the log and the day's count against `sms_daily_global`. The app checks the account again just before it calls Twilio, so a grace period that ends in between costs no text.

One limit remains near the app-wide cap. The replies are the same, but a customer can notice that no text arrives on their own phone. A person who knows that one text is left can start a sign-in for another number and then link their own phone. If their text does not arrive, the other number probably used the last one, so it is linked. Other customers' texts make this hard to use.

Phone companies give old numbers to new people. A text code confirms the owner as every other linked method does. So a person who gets a customer's old number can sign in, then add a method or delete the account within the owner-proof window. The product owner accepted this risk on 2026-12-26, to keep one simple rule. After a text-code sign-in, the account screen and the phone app show only masked addresses. A text-code sign-in can also restore an account that waits for deletion, as any other sign-in can. So a person who gets the number during the grace period can stop the deletion.

#### Sign-up with only a phone number

With `sms_signup = true`, a sign-in start for a number with no account sends a code. The correct code creates a new account. Its only method is the number, with the issuer `phone`. Its owner ID is `customer:<account id>`, as for every other sign-up. The account has no email address. The product owner added this feature on 2026-12-26.

| Setting | Value |
| --- | --- |
| `sms_signup` | `true` lets a text code create an account. Default `false`. Required when `methods` is `["sms"]`: without it, `CustomerRuntime.from_config` raises `ValueError` and the app does not start. Set `SMS_SIGNUP` in `config.ts` to the same value. Without `sms` in `methods`, it has no effect. |
| `sms_daily_signups` | Sign-up texts in one UTC day, for the whole app. Default 50. Minimum 1. |

Rules:

- **The same reply.** The start reply for a number with an account, a new number, and a refused number is the same generic `202`, as for every sign-in. A refused number is a number that a cap, the sandbox, or a full sign-up cap stops. The reply never shows whether a number has an account, or whether a text went out. A bad number still gets `422 invalid_phone_number` or `422 country_not_supported`, because that answer is the same for every person.
- **The sign-up cap.** A text to a number with no account is a sign-up text. The sign-up cap counts admitted sign-up texts: a text counts against `sms_daily_signups` when the start lets it through, also if the person never enters the code. A sign-up text also counts against the app-wide cap. The app checks the number again just before it calls Twilio. If that check skips the text or fails, no call to Twilio starts. Then the app gives back the text's place in the sign-up cap and its place in the app-wide cap. A failed check logs `SMS check before the send failed` with the error type only. After a call to Twilio, the app gives back nothing, also when Twilio refuses the request or does not answer in time. So a flood of sign-ups to new numbers, sent or refused, can use at most `sms_daily_signups` of the app's `sms_daily_global` texts in a day. The rest of the app-wide cap stays for texts to numbers that already have an account. An attacker can sign up numbers that they control. Right after the sign-up, such a number has an account, so texts to it use the rest of the app-wide cap, within the caller caps. The recipe accepts this risk. See "SMS pumping" in the accepted risks below. When the sign-up cap is full, a new number gets the normal reply and no text, and the app-wide cap does not change.
- **The caller caps.** Each admitted sign-in start uses one place of the per-number cap and one of the per-IP cap. This is the same for a number with an account, a new number, and a number that the sandbox, the sign-up cap, or the app-wide cap refuses. A full sign-up cap or app-wide cap does not give these places back. So a caller cannot learn from their own limits whether a number has an account. The app-wide cap counts only texts that the start lets through. The phone-app deletion start uses the same rule. It commits its counts before it checks the account. If a deletion request or an unlink commits first, the start sends no text and keeps its counts.
- **What a caller can still learn.** At the exact edge of the sign-up cap or of the app-wide cap, a caller who also has a phone number can learn something. For example, the caller starts a sign-in for a target number, and then for their own number. If their own number gets no text, the target's text may have used the last place of a cap. That can show whether the target has an account. The caller cannot read the cap counters, so they must find the edge by trial. Each probe costs real texts. The recipe accepts this risk.
- **The other limits stay.** The country list, the per-number, per-IP, and app-wide daily caps, the ten-minute limits, and Twilio Verify with Fraud Guard apply to sign-up texts too.
- **Sandbox mode.** Only `allowed_phone_number` can sign up. The admission hook of [Sandbox sign-in admission](#sandbox-sign-in-admission) also runs first. The sandbox admits a phone-only account only while its number is `allowed_phone_number`.
- **A second check at the code step.** The app checks `sms_signup` again when the customer enters the code. If you turn sign-up off after a start, that code creates no account.
- **Two sign-ups of one number.** If two browsers enter correct codes for one new number at about the same time, one creates the account. The result in the other browser depends on the timing. If the first account exists before the second check, the second browser signs in to the same account. If both checks find no account, the database refuses the second account, and the second browser gets `409 phone_in_use`. Its code is then used up. That person can sign in with the number again. Either way, the number gets one account and one registration.

A phone-only account works on every route. It signs in to the website and to the phone app. The phone sign-in page shows "the phone number ending in" and the last two digits in place of an email. The account screen shows "Phone ending in" and the last two digits. After a fresh text-code sign-in, the customer can add Google or an email, as with every owner proof. The first added address goes into the account's registration receipt, so lifecycle email can start. See [Optional registration callback](#optional-registration-callback). In the phone app, the customer deletes it with a code that the app texts to its number. A text-code sign-in restores it during the grace period. Permanent deletion removes its number, sessions, receipts, and profile.

**Bot check.** With sign-up on, any person can make the app text any number in the allowed countries, until a cap stops them. Fraud Guard and the caps limit the cost, but they do not stop all SMS pumping. For a public launch, add a bot check if the app's text spend matters. Use the admission hook `app.state.customer_email_admission` of [Sandbox sign-in admission](#sandbox-sign-in-admission). When the host sets it, the recipe calls it before each email-code and text-code start, in every mode. A sign-in start that it refuses gets the normal reply and sends no text. Cloudflare Turnstile is one example. The host adds the widget to the form. The client sends the widget's token in a request header, because the start body refuses unknown fields. The hook reads the header and checks the token. The recipe does not include a bot check.

The hook runs for more than sign-in starts. These starts call it:

- Every email-code start: sign-in, link, and reauthentication. A refused start gets the generic `202` and sends no code.
- Every text-code start: sign-in, link, and reauthentication. A refused sign-in gets the generic `202` and sends no text. A refused link or reauthentication gets `401`.
- A Google or Apple link start. A refused start gets `401`. In sandbox mode, a Google or Apple sign-in or reauthentication start calls it too. In public mode, they do not.
- The iOS Apple button (`POST /auth/customer/apple/native/start`). A refused start gets `401`.

Link, reauthentication, and iOS Apple starts have no bot-check token. So the hook must admit them by another rule. For a link or a reauthentication, a signed-in customer session can be that rule. The iOS Apple button has no browser session, so it needs a different rule, for example an app attestation check. The bot check then applies to email-code starts too.

**Cap alerts.** When a daily text cap refuses a text, the app logs one warning line with the event `customer_sms_cap_reached` and the cap name: `sms-signup`, `sms`, `sms-ip`, `sms-number`, `sms-ip-link`, or `sms-number-link`. The line holds no number, IP address, or email. Each process logs each cap once in each UTC day. A full cap can mean SMS pumping, or new customers who get no text, so set an alert on this event.

One Twilio Verify Service sends the codes for sign-in and for the phone-app deletion. Both codes go to the same number and prove the same thing. Twilio can send the same pending code again for the second purpose. A deletion still needs the phone app's credential and its own deletion intent.

Accepted risks:

- **Lost phone.** An account with only a phone number has no other way in. If the customer loses the phone and cannot keep the number, the account is lost. The recipe has no support-assisted recovery. In a setup with Google or email, ask the app to suggest that these customers add Google or an email on the Account screen. In "Text code only", the customer has no second method to add.
- **SMS pumping.** Without a bot check, a person can make the app send texts up to the daily caps. Fraud Guard and the caps limit the cost. A number that an attacker signs up has an account right after the sign-up, so its texts use the part of the app-wide cap that the sign-up cap does not hold.
- **Recycled or swapped number.** A phone company can give an old number to a new person, and an attacker can move a number to a new SIM. The new holder of the number gets the whole phone-only account, with its data. For an account with other methods, see the paragraph above about old numbers.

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

In sandbox mode, the recipe calls the guard for every sign-in start: Google, email, Apple, and text code. The iOS Apple button has no browser session, so a guard that needs one refuses it. It checks admission before creating an intent, updating rate counters, or sending a code. In public and synthetic modes, it calls a guard that the host set for every email-code and text-code start, for the iOS Apple button, and for Google and Apple linking. Only the boolean `True` admits a request. Exceptions, timeouts, and false results deny it. Sandbox mode denies these requests when the guard is absent. Public and synthetic deployments without a guard retain public enrollment. Email denial keeps the generic `202` response; Google denial returns `401`.

Recipient checks apply in addition to admission. Every email send checks the exact approved inbox in sandbox mode. Google proof checks both the approved subject and verified email before identity or session creation. An unapproved target address cannot receive a sign-in code.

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
| `GET /auth/customer/google/callback` | Validates Google proof, consumes the intent, and opens the session. Redirects to this intent's checked `next`, else to the runtime's fixed local `success_path`. A link or a reauthentication returns to `account_path`. Returns account JSON when the intent has no `next` and `success_path` is `None`. A refused callback redirects with `303` to `/login?error=signin_failed` for a sign-in, or to `<account_path>?error=signin_failed` for a link or a reauthentication. A refused sign-in keeps its checked `next` in the login address, but only when the refused intent is the one that this browser started. An old account that must be upgraded first is refused in the same way. With `success_path` set to `None`, the callback returns `401 verification_failed`, or `401 customer_account_upgrade_required` for an old account. The log line `customer_callback_refused` gives the method, the reason, and the purpose, with no code, token, email address, or phone number. |
| Every start endpoint with `purpose: link` | Requires owner proof, or returns `403 owner_proof_required`. A kind that the account already has returns `409 method_already_linked` (`409 phone_already_linked` for a phone number). Creates a link intent and records the time of the owner proof in it. An email link sends one code, to the new address only. |
| The email or text-code verification, or the Google or Apple callback, for that link intent | Requires the same browser, the same account, and independent proof of the new method. A link must finish within ten minutes of its start, or within the owner-proof window if that is shorter. If another link of the same kind finished first, the email or text-code verification returns `409 method_already_linked` (`409 phone_already_linked` for a phone number). The Google or Apple callback then returns `409 method_already_linked` when `success_path` is `None`, and it redirects to the account path with `error=signin_failed` in a browser flow. In each case, the server uses up the intent, so a repeat of the same proof fails. A link preserves the account and its owner ID. The new session keeps the sign-in time and the method of the session that started the link, so a link does not renew owner proof. |
| Every start endpoint with `purpose: reauth` | Proves a method already attached to the account and rotates the session. The new session is fresh owner proof. |
| `POST /auth/customer/sms/start` with `phone`, `purpose` | Generic `202` and `intent_id`. A `link` can return `403 owner_proof_required`, `409 phone_already_linked`, or `429 try_later` for the customer's own limits. A `reauth` can return `429 try_later` or `503 sms_unavailable`. A bad number is `422 invalid_phone_number` or `422 country_not_supported` for every purpose. |
| `POST /auth/customer/sms/verify` with `intent_id`, `code` | Signs in, or links the number. A number of another account is `409 phone_in_use`, only after the correct code. |
| `POST /auth/customer/apple/start`, `POST` and `GET /auth/customer/apple/callback` | As the Google routes. Apple posts its result from its own site, without the session cookie. The `POST` redirects to the `GET`, which checks the browser. With `success_path` set, a readable form `POST` with a missing or bad `state` also redirects to the `GET`, which then shows the refusal page. With `success_path` set to `None`, it returns `400 invalid_request`. A form that cannot be read returns `400`, and a form that is too large returns `413`. |
| `POST /auth/customer/apple/native/start`, `/finish`, `/restore` | The iOS button. `finish` takes the identity token, the authorization code, and a PKCE challenge, and returns a one-time code for `POST /auth/mobile/token`. |
| `POST /auth/customer/deletion` with `confirm: true` | Starts [account deletion](#account-deletion). Needs owner proof, or returns `403 owner_proof_required`. |
| `POST /auth/customer/restore` | Restores an account that waits for deletion, after a sign-in in this browser. |
| `POST /api/customer/deletion/start`, `/confirm` | Deletion in the phone app, with an email code, a new Apple result, or a text code to the account's number (`method: "sms"`). Both return `404 method_disabled` when the method is off, also when it was on at the start. A text-code start can return `429 try_later` or `503 sms_unavailable`. |
| `GET /api/customer/account` | The linked methods with masked labels. `owner_proof` is true while this browser has owner proof, and `owner_proof_expires_at` is the Unix time in seconds when it ends (`null` without owner proof). `owner_proof_seconds_left` is the number of seconds until it ends, from the server's clock (`null` without owner proof). `proof_methods` lists the linked methods that are on. A sign-in with any of them is owner proof. It can be empty after you turn a method off. |
| `POST /auth/customer/logout` | Revokes the current session and clears the cookie. Shared host logout uses the same operation. |

Owner proof is a customer session in this browser whose sign-in is inside the owner-proof window (`owner_proof_minutes`, 15 by default), with a method that the account has and that is on. Every method counts the same: email, Google, Apple, and a text code. A `reauth` start gives a fresh sign-in. Every link and the deletion check owner proof at the start. A link records the time of that check. A link must finish within ten minutes of its start, or within the owner-proof window if that is shorter. A finished link does not renew owner proof. A host Google session is not a customer session, so it never has owner proof.

The account screen follows the same rule. Without owner proof, it shows one "Confirm that it is you" card with every linked method that is on. With owner proof, it shows the methods that the account does not have yet, the delete card, and the minutes that are left. It loads the account again when the window ends. It never offers a method kind that the account already has. When the account has every method kind that is on, the screen says only that the customer can delete the account. After a link, it shows "Sign-in method added." above the methods that the account can still add. After a refused Google or Apple callback, it shows "Sign-in did not finish. Try again." until a confirmation or a link on the same page succeeds. The minutes come from `owner_proof_seconds_left`, so a wrong device clock does not change them. The screen measures the time since the load with the page's own clock (`performance.now()`), so a change of the device clock on the page does not change them either. Some browsers stop that clock and the timers while the device sleeps. So the screen also loads the account again each time the page becomes visible. If that load fails, the screen tries once more five seconds later, because the network can need a moment after the device wakes. Only the latest load changes the screen, so an older answer that arrives last is ignored. After each load that still has owner proof, the screen sets a new timer. The timer waits at least five seconds between loads. If a load fails, the screen hides the methods to add and the delete card, and it shows the "Confirm that it is you" card. The server still checks the window on each request.

A link proves the new method on its own: an email link sends a code to the new address, and a Google or Apple link needs the provider's proof. The code is bound to its browser, its intent, and its account, so a code for another intent, browser, or account fails. An account has one method of each kind: one email address, one Google identity, one Apple identity, and one phone number. A link of a kind that the account already has gets `409 method_already_linked`, also for the same identity again. A phone number gets `409 phone_already_linked`. The server checks at the link start, and again when the link finishes, so two open links of one kind add one method. Before the second check, the link locks the account row (`FOR NO KEY UPDATE` on Postgres). So two links of one kind that finish at the same time also add one method. A sign-in in another tab can still add its session while the link holds this lock. After the lock, the link checks again that the account is active, that the intent has not expired, and that the owner-proof window has not ended. The lock can wait, so a link can pass these checks at the start of the request and fail them here. Then the link writes the new identity. After that, it ends the session that started it, in one statement that also checks that the session is not ended yet. A first sign-in in another tab writes its identity and ends the session in the same order, so neither one waits for the other. If a sign-in in another tab or a logout ended that session first, the link changes nothing and fails. That statement can also wait, so the link then checks the intent, the owner-proof window, and the expiry of the old session again. A link that fails here keeps its intent spent, and the browser keeps its old session. Linking moves no data: the account keeps its owner ID, and host data stays under the host owner ID, even when the linked Google identity is a host user's. An identity already assigned to another account is a conflict, never a merge. In sandbox mode, a link sends a code only to the approved inbox.

The intent columns `step_up_hash` and `step_up_contact` held the owner code before 0.9.0-pilot. They are unused, and they stay in the schema to avoid a schema change. `step_up_verified_at` holds the time of a link's owner proof.

A host Google session can start a reauthentication. It acts for the customer account that the same Google identity signs in to. If there is none, the first such request creates one with a `customer:` owner ID. It does so only when the request continues: a start that is refused before it creates its intent creates no account. If the Google start fails after that, the empty account stays. A retry uses the same account. That account never holds the host user's data. If two first requests arrive at the same time, both use the one account that binds the Google identity first. A link of any kind (email, Google, Apple, or text code) from a host Google session gets `403 owner_proof_required` and creates no account. After the reauthentication, the browser holds a customer session, which can link.

Intents expire after ten minutes. An intent permits at most five verification attempts. Issuance uses atomic database counters: five per normalized address, twenty per client IP, and one hundred globally per ten-minute window. Email starts and Google starts share the global and per-IP counters. The per-address counter applies when the call has an email address. An attempt that the global, per-IP, or per-address limit refuses does not count toward the global budget. So one IP can use at most twenty of the hundred. Five IPs together can still use the whole budget, and email starts share it with Google starts. The global counter is checked first, so a full budget adds no per-IP or per-address counter row. A refused attempt deletes a per-IP row that it created. So stored rows stay bounded by allowed attempts, whatever the number of client IPs. Rows are kept for one window after they expire, so a request that read its window just before a boundary still finds its rows, unless it stalls for more than a full window. On Postgres, cleanup skips expired rows that another request has locked, so it does not wait on a row lock. A later attempt deletes them. Rate keys use HMACs. Email issuance over budget sends nothing and retains its generic response. Google starts over budget return `429 try_later`. The client IP is the host's `client_ip`: the address in the header that `CLIENT_IP_HEADER` names, or the socket peer when that header is missing or invalid. It groups IPv6 addresses by /64 and counts an IPv4-mapped address as its IPv4 address. Without that setting, all requests behind a proxy share the proxy's address. Name only a header that the trusted proxy sets, and test the policy at the deployed proxy before wider use.

Consumption, identity mapping, registration receipt, and session creation commit together. Sessions use token hashes, expire after eight hours, and rotate with fresh browser binding and CSRF on sign-in or linking. Code replay, session switching, or concurrent verification cannot open two sessions from one intent. Auth responses use no-store and no-referrer headers. Keep OAuth query strings, codes, cookies, and tokens out of proxy and application logs.

## Optional registration callback

Set `CustomerRuntime.on_registered` to an async host callback. The recipe invokes it only after the first successful verification of a newly created owner commits. The `VerifiedRegistration` event contains:

- `event_id`: stable UUID for this account's registration.
- `account_id`: app-owned account UUID.
- `owner_id`: the account's owner ID, `customer:<account_id>`.
- `verified_at`: Unix time in seconds.
- `recipient_ref`: internal opaque reference to the receipt's verified recipient.
- `method`: the method that created the account: `email`, `google`, `apple`, or `sms`. Added in 0.10.0-pilot.

The transaction stores a receipt in `recipe_customer_registrations` (`CustomerRegistration`). The receipt has these columns: `event_id`, `account_id`, `verified_at`, `recipient_ref`, and the private `recipient_email`. The receipt has no `method` column: only the event has `method`. After a text-code sign-up (`method` is `sms`), `recipient_email` is an empty string, because the account has no email address. A callback or a feed that sends email must skip a receipt with an empty `recipient_email`. Resolve the opaque reference server-side from `CustomerRegistration`. Never accept a browser-supplied recipient reference as authorization. Returning login, linking, reauthentication, and replay produce no new-registration callback.

A phone-only account can add an email code, Google, or Apple later. The first such link writes the verified address into the empty `recipient_email` and sets `verified_at` to the link time. For Apple, this is the address that Apple gives, also a private relay address. `event_id` and `recipient_ref` stay the same. A later link does not change the address again. The link does not call the callback. So a host that uses the callback and no feed gets no event for the added address. With the lifecycle-email feed, the link time becomes the signup time. The runner reads the receipt on its next tick, or when the customer opts in. The enrollment waits for consent, and its consent window starts at the link. The sequence starts at the opt-in.

A host Google user who first signs in through the customer flow gets a new customer account, so the callback runs for that person too. This includes the operator. If the host passes registrations to the lifecycle email recipe, the operator can get its welcome email the first time they use the customer flow. The lifecycle recipe sends it only after the operator opts in, and only to an address in its `allowed_recipients`. An account that a host Google session created for a reauthentication (see [Sign-in and linking API](#sign-in-and-linking-api)) produces no callback, and a later customer sign-in to it is a returning login.

The callback has a five-second budget. Its failure does not undo authentication, expose host exceptions, or invoke it again on login. This is an at-most-once in-process notification, not guaranteed external delivery: a process can stop after commit and before invocation. Hosts that need recovery can reconcile committed receipts and deduplicate by `event_id`. The callback imports no lifecycle code, grants no campaign consent, and sends no marketing messages. The host must obtain explicit consent before passing any event to a campaign.

## Account deletion

The customer deletes the account on the Account screen, on the website or in the phone app, after a fresh owner check and a confirmation. The public page `/delete-account` explains how. Give its address to Google Play. After a request, the website sends the person to `/delete-account?requested=1`. The page then shows only the outcome: when the deletion happens, that a sign-in within the grace period restores the account, and a "Sign in to restore" link to `/login`. It does not show the delete steps again.

1. At the confirmation, the account waits for deletion. Every browser and phone session ends. `account_for_owner` raises `AccountPendingDeletion`, a `LookupError`.
2. During the grace period, a sign-in offers a restore and opens nothing else. The offer lasts ten minutes. A restore ends the account's older sessions.
3. After the grace period, a sign-in is refused. The worker deletes the account: its methods, sessions, sign-in attempts, registration receipt, phone sessions, and host profile. It revokes Apple tokens last. First, a short transaction deletes the account's sign-in attempts. This transaction does not lock the account. It waits for a link that holds one of the attempts. That link then finds an account that waits for deletion, and it fails. One transaction covers all the other steps. If a step fails, nothing else is deleted, the log has `customer_deletion_failed` with the account ID and the error type, and the worker tries again an hour later.

Alert on `customer_deletion_failed`. An account that fails each hour needs a person.

Known limit: an email or text-code sign-in in the last moment of the grace period can fail with an error that the customer can retry. The deletion then fails too, and the worker tries it again on its next run.

Known limit: the phone app's deletion confirmation checks the phone credential when the request starts. Then it checks the code or the Apple result with the provider and waits for the account lock. These steps take a few seconds. If the phone credential signs out or expires during these seconds, the confirmation still completes. The person proved the account's email, number, or Apple account a few seconds before. Bootstrap has no credential check that runs in the caller's transaction and does not extend the session. So the recipe does not check the credential again at the end.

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

They call `/api/customer-accounts/`. A customer session gets `403 agent_key_required`. They are not MCP tools. The replies hold no email address or phone number. `find` also takes a phone number, such as `+14155550123`. Use it for an account from a text-code sign-up, which has no email address.

## Frontend integration

Add the native Apple library to `dependencies` in `client/package.json`, also while Apple is off, because the phone build imports it:

```json
"expo-apple-authentication": "~58.0.3"
```

Read the host's `DESIGN.md` and `client/src/design/tokens.ts`. The form uses the client's `Button` and `Text` components and its token classes, such as `bg-surface`, `text-danger`, and `border-signin-border`. It adds no token source, global CSS, route group, or provider.

The main files:

- `api.ts` holds the requests and the checks for the web form. The phone build uses its texts and checks. Each write first reads a CSRF token from `GET /auth/customer/session`, then sends it in `X-CSRF-Token` with the browser cookie. It never sends an `Authorization` header. It accepts a provider URL only on `https://accounts.google.com` or `https://appleid.apple.com`.
- `CustomerAuth.web.tsx` is the form on the website. Expo loads it for the web build only. It loads the host's `client/assets/google-g.png`, which the host login screen also uses.
- `redirect-lock.ts` allows one Google or Apple redirect at a time on the page. The customer forms and the login screen's "App owner? Sign in" link use it.
- `config.ts` lists the methods to show, where the Apple button shows, whether a text code creates an account, and the grace period.
- `AccountSettings.web.tsx` and `AccountSettings.tsx` are the account screen's content: linked methods, a new method (website only), the owner check, and deletion.
- `CustomerAuth.tsx` is the iOS and Android build. On the sign-in screen it renders only the native Apple button, on iOS with Apple on. On the account screen it tells the person to open the website. For the other methods, the phone app signs a customer in through the website in the system browser, and linking stays on the website. The [phone app](#phone-app) section describes the flow.

Screens that render the form import `@/recipes/customer-auth/CustomerAuth` and do not check the platform.

The form checks the basic shape of an email address before it sends a request. It shows separate fixed text for a failed start, a failed code, too many attempts (429), and an unavailable service (503). When a person presses a Google or Apple button, every redirect and code button of every form on the page stays disabled until the browser leaves. The login screen's "App owner? Sign in" link is disabled too. A press of that link disables the customer buttons in the same way. So two redirects cannot overlap, also when the account screen shows two forms. If the start fails, the buttons are enabled again. If the page comes back from the browser's back cache, or the page is still open ten seconds after the redirect starts, the form starts over, because the proof is spent. A back-cache restore during an email-code step keeps that step. After an email sign-in, a "Continue" button repeats the host session check without sending the code again, in case the first check failed.

On the login screen, render the customer form, and refresh the session after success. On the website, do not show the host's Google button for the app owner next to "Customer sign-in with Google". With two Google buttons, a customer can press the owner button by mistake. So while the customer form shows on the website, replace the owner's Google button and its caption with a small link under the form: "App owner? Sign in". The link calls the same `start()` as the button. On iOS and Android, keep the host's Google button, because the phone app signs customers in through the website. `start()` takes the page's redirect lock first, so the link and the customer buttons cannot start two redirects. It gives the lock back when the start fails. On iOS and Android, `signIn` returns only when the system browser closes, also after a cancel. So the phone app gives the lock back at once. In `client/src/app/login.tsx`:

```tsx
import { CustomerAuth } from "@/recipes/customer-auth/CustomerAuth";
import { LEAVE_TIMEOUT_MS, takeRedirectLock, useRedirectLocked } from "@/recipes/customer-auth/redirect-lock";

const { status, signIn, refresh } = useSession();
const customerNext = params.next === next ? next : undefined;
// customer-auth: the customer form shows unless the session check runs or Google is not set up.
const customerForm = status !== "loading" && status !== "not_configured";
// On the website, the customer form comes first. The owner's Google sign-in is then a small
// link under it, so two Google buttons never sit side by side.
const ownerLink = customerForm && Platform.OS === "web";
// customer-auth: one Google or Apple redirect at a time on the page, the owner's included.
const redirectLocked = useRedirectLocked();

async function start() {
  const release = takeRedirectLock();
  if (!release) return;
  setBusy(true);
  setFailure(undefined);
  try {
    await signIn(next);
    // The website leaves for Google now. If it stays, the page gets its lock back later.
    // In the phone app, the sign-in returns when it ends, also after a cancel.
    if (Platform.OS === "web") setTimeout(release, LEAVE_TIMEOUT_MS);
    else release();
  } catch (error) {
    release();
    // The host's existing error handling, unchanged.
  } finally {
    setBusy(false);
  }
}

{ownerLink ? null : (
  <>
    {/* The host's existing Google button and its caption. Add `redirectLocked` to its `disabled`. */}
  </>
)}
{customerForm ? <CustomerAuth onAuthenticated={refresh} next={customerNext} /> : null}
{ownerLink ? (
  <Button
    variant="ghost"
    onPress={start}
    disabled={busy || redirectLocked}
    aria-busy={busy}
    className="self-start"
  >
    <Text variant="small">App owner? Sign in</Text>
  </Button>
) : null}
```

The install fixture's `host.patch` has the full edit. Copy `client/tests/customer-auth-login.test.web.tsx` and `client/tests/customer-auth-login.test.native.tsx` with it. The web test checks that the website shows no owner Google button beside the customer form, that the link is the last control, and that the host button stays when Google sign-in is not set up. It also checks both press orders: a customer redirect disables the link, and a press of the link disables the customer buttons until its start fails. The native test checks that the phone app's Google button works again at once after a cancelled sign-in. In `client/e2e/a11y.e2e.ts`, change the login-screen button name from "Sign in with Google" to "App owner? Sign in".

A failed Google or Apple sign-in returns to `/login?error=signin_failed`. When this browser started the sign-in with a checked `next`, the address keeps that `next`, so a new sign-in still opens it. The host login screen shows "Sign-in did not finish. Try again." for every error code that it does not know, so it needs no change for this code.

`next` is the login screen's checked path. It falls back to `/home`. Set `customerNext` only when the checked path equals the query value. Pass `customerNext` to the customer form. Otherwise the Google callback uses the runtime's `success_path`.

After an email sign-in, `refresh()` changes the session status to `signed_in`. The login screen opens `next` and uses a full page load for a backend route. After a Google sign-in, the server redirects to the checked return path when one was supplied. The form renders an `<h2>` under the screen's `<h1>`.

If the app uses [page-sign-in](../page-sign-in/RECIPE.md), add the form to `client/src/pages/sign-in/screen.tsx`, which renders the login route. Keep its signed-in redirect. Use the same `customerNext` check and the screen's existing `refresh`. Keep the host Google button outside the customer form. The form labels its own button “Customer sign-in with Google.” Apply the same layout rule: on the website, while the customer form shows, render the form first and replace the screen's `GoogleButton` with a small "App owner? Sign in" link under the form that calls the screen's `start`. Use the same redirect lock: at the start of `start`, call `takeRedirectLock()` and return when it gives `null`. Call the release function when the start fails. When it succeeds, call it after `LEAVE_TIMEOUT_MS` on the website, and at once on iOS and Android. Disable the link while `useRedirectLocked()` is true. Do not copy `client/tests/customer-auth-login.test.web.tsx` or `client/tests/customer-auth-login.test.native.tsx`, because that screen has other labels. In `client/e2e/a11y.e2e.ts`, use the name of the new link. If the app shell replaces the Home header, place the Account link in a visible control in that shell or in the Home page body.

The form shows whenever host Google sign-in is configured. It does not know whether the customer runtime exists. While `app.state.customer_runtime` is `None` (step 6), every customer action shows "Sign-in is unavailable. Try again later." The account screen is in the same state. Copy the account screen and its test with the overlay. Add the login edit and the Home link when you configure the runtime. If the setup has email sign-in, add them when you also configure the code sender. Until then, you can accept that state. Until the Home link exists, nothing links to the account screen. The install fixture adds both edits at once so that the client checks build the form.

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

The form keeps codes, intents, and CSRF tokens in memory only. It writes nothing to browser storage. A link asks only for the proof of the new method: the code from the new email address or phone, or the Google or Apple sign-in. The server checked the owner proof at the start. A Google success returns through the backend to the checked `next` of a sign-in, or else to `success_path`. The host session check (`GET /auth/session`) then recognizes the customer cookie.

The host's Jest setup does not transform `@rn-primitives`. The web test mocks `@rn-primitives/slot`, which the shared `Button` imports. The web test renders with `react-dom` in jsdom, because the native test renderer cannot hold React Native Web DOM elements.

## Phone app

With shared backend step 8, a customer can sign in to the iOS and Android app. Customer linking stays on the website. The flow:

1. The app opens `/auth/mobile/authorize` in the system browser. With no signed-in person, that page sends the browser to the website's login screen with `next` set to the page.
2. The customer signs in with an email code or with Google in the form. After an email sign-in, the login screen opens `next` with a full page load (step 8). A Google sign-in returns to `next` through the callback.
3. The page asks `mobile_customer_session` for the browser's customer and shows the confirmation form with the customer's email. For an account with no email, it shows "the phone number ending in" and the last two digits. The customer confirms, and the app gets its credential.

Bootstrap stores this text in the `email` value of the phone session, and the session claims carry it as `email`. For an account with no email, the value is a display label, such as "the phone number ending in 71". It is not an address. Never send email to it, and never use it to find an account.

Bootstrap's `app/auth/mobile.py` owns the credential, the confirmation form, and the code exchange. This recipe supplies only the two functions in `app/auth/customer_mobile.py`. Each phone session records `subject_kind`: `google` or `customer`. A customer phone session works on the app API routes in `NATIVE_APP_OPERATIONS`, as a Google phone session does. It also works on Bootstrap's own phone routes: `GET /auth/mobile/session` and `POST /auth/mobile/logout`. Every other route, the CLI key routes included, refuses it. Its claims say `auth_method: "customer"`, so operator-only checks refuse it too.

At code exchange, on each `NATIVE_APP_OPERATIONS` request, and on `GET /auth/mobile/session`, Bootstrap asks `mobile_customer_active`. Only `True` allows the request. `POST /auth/mobile/logout` does not ask, so the phone can sign out during a customer check outage.

| State | Answer | Result on the phone |
| --- | --- | --- |
| The account exists, and the mode admits its email or its phone number | `True` | The request runs. |
| `[customer_auth].mode` is empty | `False` | `403 not_allowed`. Bootstrap revokes the session. Turning the mode on again does not bring it back. |
| Sandbox mode, the approved email changed, and the account does not have the approved phone number | `False` | `403 not_allowed`, and the session is revoked. |
| The account waits for deletion, there is no account for the actor, or the account has no email and no phone number | `False` | `403 not_allowed`, and the session is revoked. |
| The runtime is missing or invalid, or the check fails | Raises | `503 customer_check_unavailable`. The session stays. |
| `customer_mobile.register(app)` did not run | No function | `503 customer_check_unavailable`. The session stays. |

A customer browser sign-out does not end the phone session. The phone app's Sign out signs the app out at once and tries to delete the saved credential from the device. It ends the server session only when the logout request succeeds; offline, the server session ends at its normal expiry. If both the delete and the logout request fail, a later launch can load the saved credential again. Removing an email from `[auth].auth_allowed_emails` does not affect a customer phone session.

Revoking a customer's browser sessions does not end their phone sessions. In `public` mode, the active check answers `True` while the account exists and has an email identity or a phone number. The recipe has no switch that disables one customer without a deletion request. To end one customer's sessions, for example after a lost phone, do these steps in order. Replace `<account id>` with the account's ID in `recipe_customer_accounts`, and `<owner id>` with its `owner_id`.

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
pnpm --filter client lint
pnpm --filter client test --runInBand
pnpm --filter client export:web
```

`pnpm --filter client lint` runs `expo lint`. The recipe's client files pass it with no `eslint-disable` comment. Do not add one to a recipe file.

If `pnpm install` changes `pnpm-lock.yaml`, commit it with the recipe. The app's Docker build and CI run `pnpm install --frozen-lockfile`, and they stop when `pnpm-lock.yaml` does not match the `package.json` files.

On an app that skipped step 8, leave out the `test_customer_auth_phone.py` and `test_customer_auth_methods.py` commands. Leave `app/auth/customer_mobile.py` and those two test files out of the first `ruff` command. `test_customer_auth_methods.py` checks, on an app that has step 8, that the recipe loads and deletes an account without the file.

The host suite covers Google sessions, native app sessions, agent keys, CLI login/pages, MCP, and owner-scoped profiles. The recipe tests cover normal Google without `auth_time`, public enrollment, owner proof for every link and the deletion, a refused Google callback that returns to the login or account screen, expiry, replay, browser/intent/account binding, collisions, sandbox admission before sends/counters, approved recipients, bad claims, sender errors, configuration, CSRF, logout, registration events, local callback routing, and the CLI key routes that refuse a customer session. They also check that a customer who uses the operator's Google account or email address reads and changes only their own profile with `/api/me`. An account with an old `google:` owner ID is refused on its session, a new email or Google sign-in, a reauthentication from the host session, and `account_for_owner`, and the refusal writes no row. Other tests cover reauthentication from a customer session and from the host session, a link start from the host session that is refused and creates no account, and registration only for a sign-in that creates the account. The optional Stripe case also checks that a host user and a customer with the same Google account get separate billing accounts. The Postgres check races two first requests from one host Google user. The optional Stripe case skips when Stripe is absent.

The phone tests sign a customer in with an email code and with Google, confirm phone sign-in, and call `/api/me` with the phone credential. They check that the phone sign-in page shows a customer exactly when `GET /auth/session` reports one: signed out, signed in, mode off, sandbox email no longer approved, and an account from before 0.6.0-pilot. For an `Authorization` header, a test calls `mobile_customer_session` directly and checks that it ignores the cookie. Through a phone request, they check each row of the table in "Phone app" except two. A test calls `mobile_customer_active` directly for an unknown actor. Bootstrap's own tests cover the last row. They also check that the CLI key routes refuse a customer phone session, that turning the mode off refuses the code exchange, and that the SQL in "Phone app" ends one customer's sessions and unused codes. They check that the active check refuses a `google:` actor and an account with no email and no phone number. They check that the server keeps a Google return path only for a sign-in, only when it stays on this app and is ASCII text, and only for the sign-in that sent it. They also check that the return path works when `success_path` is unset.

The client tests cover the web form and the phone build. The web form test checks CSRF and the cookie on every request, no `Authorization` header, eight-digit codes only (including a pasted code with separators), the email shape check, one request for a double press, one code for the new method of a link, Google HTTPS URLs only, every redirect and code button of every form on the page kept disabled after one redirect press and enabled again after a failed start, a back-cache restore, or a stopped navigation, a kept email-code step after a back-cache restore, the fixed error texts, focus after Enter, "Start again", "Continue" after a sign-in, the reset on a mode change, and that unmount clears a pending code. It also checks that the account screen keeps "Sign-in method added." when the session email changes after a link, and that no browser storage is used. It checks that a Google sign-in sends `next`, and that an email sign-in and a link do not. The phone build test checks that the sign-in screen renders nothing with the default methods and that no request is made. The method tests cover the phone and Apple steps, the restore offer, the native Apple button, and deletion on each platform. They check that the account screen never offers a kind that the account has, never shows two buttons with the same label, shows one confirm card without owner proof, and loads again when the window ends. They check that the screen counts from `owner_proof_seconds_left` with a wrong device clock and with a device clock that changes on the page, loads again while owner proof lasts and when the page becomes visible, tries a failed load after a wake once more, applies only the latest load, and hides the add and delete actions after a failed load. They also check that "Sign-in method added." shows above the methods that are left, and that a confirmation clears the message of a failed callback. They check that the delete-account page shows only the outcome and the restore link after a request. They check the phone text with `SMS_SIGNUP` on and off, and that the phone app deletes an account with only a phone number after a text code. The login tests check the login edit, which includes the shared redirect lock on the website and its release after a cancel in the phone app.

From the catalog root, using the installed fixture's Python and a cached `postgres:16-alpine` image:

```sh
/path/to/disposable-app/.venv/bin/python recipes/customer-auth/checks/postgres_check.py /path/to/disposable-app
uv run --no-project --with pytest pytest -q -p no:cacheprovider tests
uvx ruff check --no-cache recipes tests
```

The `-p no:cacheprovider` and `--no-cache` options keep cache folders out of the catalog checkout.

The method tests use Twilio and Apple test doubles in the process, and no test makes a network request. They cover phone linking, unlinked and refused numbers, the caps, owner proof with each method (a text code too), the window limits of 60 and 3600 seconds, the end of owner proof one second after the window, a link that waits for the account lock or for its old session past its intent expiry, its owner-proof window, or the expiry of that session, `owner_proof_expires_at`, bad Apple tokens, replay, restore, permanent deletion, a failed cleanup step, and the legal hold. For sign-up with a text code, they check the new account and its event, one start reply for every number, no account without `sms_signup`, the startup error for `["sms"]` without it, the sign-up cap, the sandbox number, and a phone-only account in the phone app, on the Account screen, in the CLI, and in permanent deletion. They also check the caller caps when the sign-up cap or the app-wide cap is full, the places that come back after a sign-up text that stops before the app calls Twilio, the app-wide cap after many refused sign-up texts, the cap log line, a sign-up race at the code step, a deletion confirm with a wrong intent or after a deletion request and a restore, a deletion start that a deletion request or an unlink overtakes, the deletion start's counts that commit before the account lock, and the sandbox settings of each setup. For a phone-only account, they check that the first email-code, Google, Apple, or Apple relay link fills the receipt, with no callback. They check that a later link, a refused link, and a link of another account's identity do not change it, that an account with an email keeps its receipt, and that permanent deletion removes the filled receipt. They run migration `recipe_customer_v4` on SQLite: it fills a receipt in issuer order, skips an address that does not print and takes the next usable one, skips an account that waits for deletion, and changes nothing on a second run. A restore fills the receipt that the migration skipped. They check that sign-in accepts an email address with a character that does not print, and that a sign-up or a link with such an address leaves the receipt empty. In an app that also has lifecycle-email, a test runs the recipe's feed and `sync_signups`: the feed skips the empty receipt, returns it once after the link, and a repeat `record_signup` is no conflict. A second link after the sync adds no rejection. The test then checks that the enrollment waits for consent from the link time, and that an opt-in near the end of that window starts the sequence.

The Postgres check creates its own container and dynamic loopback port. It applies the 0.7 schema, adds an account as version 0.7.1 writes it, upgrades, and checks that the account, profile, and session still work. It checks metadata, races phone links, races two email links and two Google links of one kind, restores, and three deletion workers. It races a link against a sign-in in another tab of the same browser, against a first sign-in with the same new identity, and against permanent deletion. It also checks a link that waits for its old session past its intent expiry, two text-code sign-ups for one number that both find no account before either one writes it, and a deletion confirm in the phone app against permanent deletion of the same account. It also checks that a text-code deletion start that waits for a held account lock does not stop another caller's text start. It checks that a Google link and an email-code link of one phone-only account that finish at the same time both link. It reads the receipt between the two commits: the receipt has the first link's address and time, and the second link changes neither. It applies `recipe_customer_v4` to two 0.10 accounts with an empty receipt: it fills the active one and skips the one that waits for deletion. It runs the migration again while a deletion request holds an account lock: the migration waits, then skips that account, which stays pending with an empty receipt. A second run fills nothing. Then it races email verification and rate counters. At the end, it downgrades to the host head before the install. It reads that head from the `down_revision` of the installed `recipe_customer_auth.py`. It removes the container and temporary files. It does not pull an image or connect to an existing database. Run it on an app that has only this recipe's migrations. In an app with other recipe migrations or a merge revision, the check fails at an Alembic step.

Use the login and account screens on the website at phone (390 px) and desktop (1440 px) widths, in both themes. Verify email sign-in, the "Confirm that it is you" card, linking, sign-in with the linked email, and sign-out with fake services. The recipe has no command that starts the server with the recording sender and fake Google. `from_config` refuses `synthetic` mode, so only the tests inject it. To do this browser check, write a local-only startup that injects the synthetic runtime after the host's startup, and do not commit it. Run the Expo web dev server with `API_PROXY_TARGET` set to that server, and set `[customer_auth].origin` to the dev server's address. The mock Google transport cannot complete a browser redirect to Google, so the recipe tests cover the Google return.

Real-provider verification remains a separate activation step. It requires the exact approved Google subject and inbox, host admission gate, External OAuth client and callback, a verified transactional sender if the setup has email sign-in, HTTPS cookie configuration, and server-only credentials. This recipe's automated checks use synthetic data and make no real provider calls.

## Rollback

To turn off one method, remove it from `methods` and from `config.ts`. Its linked rows stay. To stop only new text-code sign-ups, set `sms_signup = false` and `SMS_SIGNUP = false`. Accounts that already have only a phone number can still sign in, because text-code sign-in stays on. In "Text code only", this change stops the app at startup, because no method could create an account. To pause new sign-ups in that setup, first turn on another method that creates accounts, `email` or `google`. Or keep sign-up on.

Before you turn a method off, look for accounts that would keep no method that is on. Such a customer cannot sign in, delete the account, or add a method, and the Account screen tells them to contact support. Every linked method that stays on confirms the owner, a text code too. In this query, put the issuers of the methods that stay on. This example turns Apple off:

```sql
SELECT a.id FROM recipe_customer_accounts a
WHERE NOT EXISTS (
  SELECT 1 FROM recipe_customer_identities i
  WHERE i.account_id = a.id
    AND i.issuer IN ('email-code', 'https://accounts.google.com', 'phone')
);
```

The issuer of Apple is `https://appleid.apple.com`. Before you turn a method off, ask each customer in the list to add another method while the method still works. Or keep the method on until those accounts are gone, or handle each deletion request by hand.

Unset `mode` and restart to disable customer access. The deletion worker then stops too, so due deletions wait. Keep the runtime for logout while sessions drain, or revoke customer sessions before removal. Existing host auth remains available. Preserve identity and owner rows while reviewing recovery: reverting to Google-only auth cannot recover an email-first owner's data.

With `mode` unset, each customer phone session ends on its next request (`403 not_allowed`). A phone that sends no request keeps its row until the session expires. Google phone sessions are not affected.

### Return to 0.7.x

The downgrade from `recipe_customer_v3` has a guard. It stops while version 0.7 would mishandle an account. Keep `0.7` stopped until the downgrade passes. Run the commands from a shell that has the `0.8` files, because `0.7` does not have this migration.

First check that a return is possible. Do these checks while `0.8` runs. If one fails, stay on `0.8`.

1. Run `alembic -c app/db/migrations/alembic.ini current`. It must print `recipe_customer_v4 (head)`. The downgrade of `recipe_customer_v4` changes nothing. If the app has later migrations, a downgrade also reverses them, so get a reviewed plan first.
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

   The query must return no row. An account in this list has only Apple, only a phone, or both. Its customer loses access on `0.7`, and the downgrade guard does not catch an account with only Apple after step 6. Ask such a customer to add an email or Google first.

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

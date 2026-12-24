# Xcode StoreKit purchase profile

Profile version `0.2.1-xcode`. Version 0.2.1-xcode tells you to commit `pnpm-lock.yaml` after `pnpm install`. The profile code does not change.

Use this profile to test a subscription in the iOS build of a Bootstrap Expo app with Xcode StoreKit Testing. The phone opens the native purchase sheet and sends the signed transaction to FastAPI. FastAPI verifies it against a pinned public test certificate, binds it to the signed-in person, and saves the latest verified state in Postgres.

## Identity

Purchases use the Bootstrap account. The phone app signs in with Bootstrap's native sign-in and sends its `mbl1.` credential. This profile adds no second sign-in, no customer account, and no purchase credential. The `customer-auth` recipe is not necessary.

- Only the phone app can buy. Each purchase handler is in `NATIVE_APP_OPERATIONS` (`app/auth/mobile.py`). The routes do not use the host's `validate_token`. An agent key, or any other `Authorization` value that is not the native credential, gets 401 on all four routes, including `GET /api/mobile/account`. A browser session gets 403 `native_app_only` on `GET /api/mobile/account` and 401 on the purchase routes.
- Every purchase request checks the native session again. Google sessions use the host email allowlist. If the app installs customer phone sign-in, customer sessions use that recipe's active-account check.
- A person has one purchase account (`storekit_accounts`), keyed by the signed-in actor ID. The app makes it on the first `GET /api/mobile/account`. Its random `app_account_token` UUID goes into each StoreKit transaction. The server accepts a transaction only when that UUID matches the signed-in person's account.
- One person's credential cannot read or change another person's purchase account. `tests/integration/test_storekit_native.py` checks this.

## Install

1. Install the base Mobile Purchases overlay (`overlay/`) in a Google Bootstrap app with the Expo client (`client/`). Then compare this profile's `overlay/` with the app and copy it. The profile replaces nothing in the base overlay. It adds its own router, models, migration, and the phone client.
2. Copy the files. Do not mount the base router (`app/routes/mobile_purchases.py`). It is copied, because the base tests import it. The app mounts only the StoreKit routes.
3. Set the migration's `down_revision` to the app's current Alembic head. It ships as `002`. Do not assume a number. Bootstrap adds migrations over time. Inspect the actual history with `.venv/bin/alembic -c app/db/migrations/alembic.ini heads`. Stop if the app has more than one head or already has the revision ID `storekit_purchases`. Change only the `down_revision` of `storekit_purchases.py`, and only before a database has applied it. In `app/db/migrations/env.py`, import the models after `Base`:

   ```python
   from app.db.models import Base
   import app.db.storekit_models  # noqa: F401  (mobile-purchases StoreKit profile)
   ```

   The migration adds three tables. It does not change Bootstrap's sign-in tables, so no one is signed out.

4. In `app/auth/mobile.py`, add exactly these four handlers to `NATIVE_APP_OPERATIONS`. Add no other route. Do not add CLI-login, agent-key, or admin routes.

   ```python
   # mobile-purchases StoreKit profile. Purchases are phone-only.
   "app.routes.mobile_account:account",
   "app.routes.storekit_purchases:status",
   "app.routes.storekit_purchases:subscribe",
   "app.routes.storekit_purchases:restore",
   ```

5. In `app/main.py`, register the routes before `web_client.mount(app)`. Use the app's normal session factory.

   ```python
   from datetime import UTC, datetime

   from app.db.engine import AsyncSessionLocal, engine
   from app.routes import mobile_account, storekit_purchases
   from app.services.storekit import DatabasePurchaseGateway, XcodeTransactionVerifier
   from app.services.storekit_config import storekit_settings

   # mobile-purchases StoreKit profile: phone-only purchase routes. Each handler
   # is in NATIVE_APP_OPERATIONS (app/auth/mobile.py). Off (503) until [storekit] is set.
   app.state.storekit_purchases = storekit_purchases.PurchaseService(
       DatabasePurchaseGateway(
           AsyncSessionLocal, storekit_settings, XcodeTransactionVerifier(storekit_settings),
       ),
       authenticate=mobile_account.purchase_authenticator(AsyncSessionLocal),
       account_for_owner=mobile_account.purchase_account_resolver(AsyncSessionLocal),
       clock=lambda: datetime.now(UTC),
   )
   app.include_router(mobile_account.router)
   app.include_router(storekit_purchases.router)
   ```

6. Confirm `client/.gitignore` uses `/ios/` and `/android/`. Current Bootstrap writes those lines. If an older app has unanchored lines, add the leading slashes so Git keeps the Swift source in `client/modules/storekit-purchases/ios/`.
7. In `client/app.json`, add `"./plugins/with-storekit.cjs"` to `expo.plugins`. Prebuild then copies `client/storekit/Products.storekit` into the iOS project and selects it in the run scheme. Match the subscription ID in that file to the configured product.
8. In `client/src/app/(app)/_layout.tsx`, wrap the signed-in outlet, so StoreKit reconciles renewals and refunds on every screen. In `client/src/app/(app)/home.tsx`, import `Link` from `expo-router` and add a Purchases link before Sign out:

   ```tsx
   import { PurchasesProvider } from "@/purchases/PurchasesProvider";

   if (status === "signed_in") {
     return (
       <PurchasesProvider>
         <Slot />
       </PurchasesProvider>
     );
   }
   ```

   ```tsx
   <Link href="/purchases" asChild>
     <Button variant="ghost">
       <Text>Purchases</Text>
     </Button>
   </Link>
   ```

9. Record `{"store": "xcode-storekit"}` in the Mobile Purchases install record, with the profile version and the file hashes. Record the files in steps 3 to 8 as `"kind": "shared"`.

The profile adds no npm dependency and no `expo-dev-client`. The local module needs a native development build (`pnpm --filter client ios`). Expo Go and the web have no StoreKit module.

## Settings

Add this section to `config/app.toml` for a local test, or to the deployed test service's TOML. Use your app's bundle ID and one subscription product. If the active file has no StoreKit bundle, product, or Xcode environment, `GET /api/mobile/account` and the purchase routes answer 503 `purchases_disabled`.

```toml
[storekit]
bundle_id = "com.example.agenticmobile"
allowed_environments = ["Xcode"]
xcode_certificate = "config/storekit/xcode-local.cer"

[[storekit.offers]]
offer_id = "pilot_monthly"
product_id = "com.example.agenticmobile.pilot.monthly"
feature_key = "pilot_premium"
```

The bundle ID must match `expo.ios.bundleIdentifier` in `client/app.json`. The certificate is a public test certificate, not a secret. There are no environment variables.

If the app sells access with the Stripe Checkout recipe, pass `web_grants=read_stripe_grants` to `PurchaseService`. The adapter reads the billing account for the authenticated owner and maps each Stripe grant to that owner's purchase account. The gateway checks access across independent grants from Stripe and StoreKit.

```python
from app.db.checkout_models import CheckoutAccount
from app.services.checkout import grant_snapshots
from app.services.purchase_gateway import FeatureGrant, PurchaseIdentity


def grant_time(value: int | None) -> datetime | None:
    return None if value is None else datetime.fromtimestamp(value, UTC)


async def read_stripe_grants(identity: PurchaseIdentity) -> tuple[FeatureGrant, ...]:
    async with AsyncSessionLocal() as db:
        billing_account = await db.get(CheckoutAccount, identity.owner_id)
        if billing_account is None:
            return ()
        rows = await grant_snapshots(db, billing_account.account_id)
    return tuple(
        FeatureGrant(
            account_id=identity.account_id,
            provider="stripe",
            source_id=row["source_id"],
            feature_key=row["feature_key"],
            valid_until=grant_time(row["valid_until"]),
            revoked_at=grant_time(row["revoked_at"]),
        )
        for row in rows
        if row["provider"] == "stripe_test" and row["owner_id"] == identity.owner_id
    )
```

## Files

The profile owns these paths. None of them replaces a base overlay file.

| Path | Purpose |
| --- | --- |
| `app/db/storekit_models.py` | Purchase accounts, transaction lineages, and verified transactions |
| `app/db/migrations/versions/storekit_purchases.py` | The three tables. Set its `down_revision` to the host head (step 3). |
| `app/routes/mobile_account.py` | `GET /api/mobile/account` and the native-only purchase authenticator |
| `app/routes/storekit_purchases.py` | `status`, `subscribe`, and `restore` under `/api/mobile-purchases/{account_id}` |
| `app/services/storekit.py` | Xcode signature verification and the database gateway |
| `app/services/storekit_config.py` | `[storekit]` settings |
| `client/src/app/(app)/purchases.tsx` | The Purchases screen. The web build says purchases are in the phone app. |
| `client/src/purchases/PurchasesProvider.tsx` | Loads the account through `useSession().apiFetch` and keeps StoreKit in step |
| `client/src/purchases/purchases.ts` | The headless purchase flow and API client |
| `client/src/purchases/PurchasePanel.tsx`, `purchase-panel-state.ts` | Subscribe, restore, and refresh controls |
| `client/src/purchases/purchase-mock.ts` | The synthetic store for tests |
| `client/modules/storekit-purchases/` | The local Swift module |
| `client/plugins/with-storekit.cjs` | The Expo config plugin for the StoreKit test file |
| `client/storekit/Products.storekit` | The local test catalog |
| `client/tests/purchases.test.ts`, `purchase-panel.test.ts`, `purchases-screen.test.native.tsx`, `storekit-plugin.test.node.ts` | Client tests |
| `tests/unit/test_storekit.py`, `tests/integration/test_storekit_native.py`, `tests/integration/test_storekit_migration.py` | Server tests |

## Build and accept on a Mac

**Open gap: the certificate pin is unverified until a simulator purchase runs.** The verifier pins the certificate that Xcode **Save Public Certificate** writes. It is not yet confirmed that Xcode signs StoreKit 2 transactions with that same certificate. If it does not, every purchase fails closed with a verification error, and no one gets access. The recipe stays in development until the steps below pass.

1. Select the StoreKit file in Xcode. Choose **Editor → Save Public Certificate**. Put the public certificate at the configured path and restart the backend. A missing certificate returns a verification error. The profile accepts only Xcode test signatures. Use a test account and a separate test app service.
2. Run `pnpm --filter client ios`. Sign in with an allowlisted Google account. Open Purchases from the home header.
3. Buy the configured subscription. Check that the app grants access only after the server accepts the signed transaction. Restore after a reinstall. Make two test renewals. Refund the earlier one while the app is closed. Reopen the app and check that the refund removes only its own grant. If Stripe is installed, check that its grant stays active. [StoreKit transaction history](https://developer.apple.com/documentation/storekit/transaction/all)
4. Sign out and sign in as a second allowlisted person on the same device. Check that the first person's purchase does not appear and that a restore does not move it.

App Store Connect products, Apple's sandbox certificates, App Store Server Notifications, TestFlight, and production billing need a separate integration.

## Verify

From the app root:

```sh
pnpm install --no-frozen-lockfile
.venv/bin/python -m pytest -q tests/unit/test_storekit.py tests/integration/test_storekit_native.py tests/integration/test_storekit_migration.py
pnpm --filter client typecheck
pnpm --filter client test --runInBand
pnpm --filter client export:web
grep -rl "Purchases are in the phone app" client/dist/_expo/static/js/web
.venv/bin/python -m pytest -q
.venv/bin/ruff check .
```

If `pnpm install` changes `pnpm-lock.yaml`, commit it with the profile. The app's Docker build and CI run `pnpm install --frozen-lockfile`, and they stop when `pnpm-lock.yaml` does not match the `package.json` files.

The tests use throwaway signing keys, the real Bootstrap native sign-in, and in-process HTTP. They do not compile Swift or open the purchase sheet.

## Upgrade from 0.1.0-xcode

Version 0.1.0 used the `customer-auth` recipe's customer account and a changed copy of the `expo-shell` mobile sign-in, with the old `mobile/` app. Version 0.2.0 uses the Bootstrap account and the `client/` app. There is no data migration from 0.1.0: its ledger belongs to customer accounts that 0.2.0 does not use. Export the 0.1.0 ledger if you need its history. Then downgrade past `storekit_customer_sessions`, remove the 0.1.0 files, and install 0.2.0. Testers cannot restore 0.1.0 purchases, because 0.2.0 makes a new `app_account_token` for each person. Delete the old test transactions in the Xcode Transaction Manager. Then buy again.

## Roll back

1. Stop the app.
2. Export the test ledger if you need to keep its history. The downgrade deletes it.
3. Downgrade to the revision before `storekit_purchases`.
4. Remove the four handlers from `NATIVE_APP_OPERATIONS`, the routes and state in `app/main.py`, the model import in `env.py`, the plugin in `client/app.json`, the provider in `(app)/_layout.tsx`, the Purchases link, and the `[storekit]` settings. Remove the profile files. Keep the anchored `client/.gitignore` lines if another local module needs them. Restart the app.
5. Rebuild the iOS app to remove the local module. Native sign-in sessions keep working.

If you install the profile again after a roll back, it makes a new `app_account_token` for each person. Earlier test purchases do not restore. Delete them in the Xcode Transaction Manager and buy again.

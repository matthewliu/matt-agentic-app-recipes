# Mobile purchases

Recipe ID `mobile-purchases`, version `0.4.1` (synthetic pilot).

Version 0.4.1 tells you to commit `pnpm-lock.yaml` after `pnpm install`. The app's Docker build and CI install with a frozen lockfile. The recipe code does not change.

Test an iOS digital subscription and restore against a dedicated FastAPI purchase API. Verified events update account-level feature access, with the same grant rule as web payments. The base overlay is a server library: a purchase gateway, a synthetic ledger, and a router factory. The phone app and the Xcode StoreKit test are in the [StoreKit profile](storekit/README.md).

## Compatibility and installation

Use a Bootstrap app with Google sign-in and the Expo client (`client/`), from public Bootstrap `5a0c41f` or later. The current install fixture and the StoreKit integration tests need a host with `/api/me`. The app needs Python 3.12 or newer, FastAPI, Pydantic 2, pytest, pytest-asyncio, and HTTPX. Record the full catalog and app commits before you copy.

The recipe needs no other recipe. Purchases use the person's Bootstrap account. The `customer-auth` recipe is not necessary. Stripe and lifecycle email are optional.

To test a purchase on an iPhone or in the iOS Simulator, install the base overlay and then the [StoreKit profile](storekit/README.md). The profile adds the phone screens, the native module, and the routes that the app mounts.

To use only the server library, copy `overlay/app/` and `overlay/tests/` into the app. The recipe owns these paths:

| Destination | Purpose |
| --- | --- |
| `app/services/mobile_purchases.py` | Typed snapshots and a synthetic purchase ledger. |
| `app/services/purchase_gateway.py` | Verification interface, synthetic StoreKit adapter, grant projection and union. |
| `app/routes/mobile_purchases.py` | Router factory. The host supplies the credential check and the owner resolver. |
| `tests/unit/test_mobile_purchases.py` | Ledger and restore contract cases. |
| `tests/unit/test_purchase_gateway.py` | FastAPI and verifier-binding cases using in-process requests. |

There are no migrations, environment variables, or client files in the base overlay. Do not add provider keys. Public offer IDs and product IDs are code configuration. The server owns their mapping.

Compare existing destinations before you copy. Record the version, the full catalog commit, the app base commit, the owned paths, the shared integration sections, and the installed hashes in `.recipes/installed.json`. Use the [catalog format](../../README.md#record-and-update-a-recipe). Matching repeat installs need no changes. Compare both recipe revisions and local edits before you update.

## The router factory

The installed tests create their own FastAPI app. A standard install does not mount `create_purchase_router` in `app/main.py`, because the base overlay has only the synthetic gateway. The StoreKit profile mounts its own routes with a verified gateway.

To mount the factory in a host, pass a `PurchaseGateway`, a credential authenticator, an `account_for_owner` resolver, and a server clock. Mount it before `web_client.mount(app)`. Keep the synthetic adapter in a test-only composition module.

`authenticate(token, request)` receives the bearer value and the request. It returns a `PurchaseIdentity` or `None`. The identity holds the account ID, the unchanged host owner ID, the purchase scopes, and an expiry. The router accepts only what the host accepts, so the host owns the credential decision. In a Bootstrap Expo app, accept the native app sign-in (`mbl1.`) only:

- Put each purchase handler in `NATIVE_APP_OPERATIONS` (`app/auth/mobile.py`).
- Call `native_claims` from the authenticator. It checks the route opt-in, the session, and the `AUTH_ALLOWED_EMAILS` allowlist on every request.
- Return `None` for a browser session, an agent key, or any other credential.

The StoreKit profile's `purchase_authenticator` in `app/routes/mobile_account.py` does this. Do not add CLI-login, agent-key, or admin routes to `NATIVE_APP_OPERATIONS`.

`account_for_owner(owner_id)` resolves the current account on each operation. Both callbacks can be synchronous or asynchronous. The router authenticates the owner and checks the purchase scope before it resolves an account. Do not rewrite existing actors or infer owners from email. Each account in this pilot maps to exactly one unchanged host owner.

Only tests and a labelled synthetic demo inject `SyntheticStoreKit` or `SyntheticTransactionVerifier`.

## Dedicated API and verification

All three endpoints require a bearer credential. Browser cookies alone are ignored. The requested account must match both the credential's account and the current owner-to-account resolver.

| Endpoint under `/api/mobile-purchases/{account_id}` | Required scope | Request |
| --- | --- | --- |
| `GET /status` | `purchases:read` | No body. |
| `POST /subscribe` | `purchases:write` | `offer_id` and opaque `proof` reference. |
| `POST /restore` | `purchases:restore` | `platform: "ios"` and up to 20 `purchase_refs`. |

Responses contain `account_id`, `owner_id`, `feature_key`, `checked_at`, `has_access`, and source grants. Successful responses use `Cache-Control: no-store`. Invalid evidence returns a generic 400, a credential that the host rejects returns 401, a mismatched account or scope returns 403, and unavailable verification returns 503. Extra client fields such as `verified` or `account_id` in the restore body are rejected. Configure the host and proxy so that they do not log authorization headers or proof bodies, and apply no-store to error responses too.

`StoreKitTestAdapter` wraps a `TransactionVerifier`. `SyntheticTransactionVerifier` accepts only allowlisted opaque references and returns immutable fixture transactions. It never decodes client JSON as verified claims. The adapter checks the app ID, the literal `synthetic` environment, the configured product-to-offer mapping, and the transaction's account token against both account and owner. A client-selected offer cannot change the feature mapping. The test offer is `pilot_monthly`, feature `pilot_premium`, and product `synthetic.monthly`.

The verifier boundary must verify the selected provider's proof and reconcile current state before it returns a `StoreTransaction`. Its type is not cryptographic evidence. The base implementation rejects sandbox and production fixtures, does not verify Apple JWS, and must not authorize paid production access. The StoreKit profile adds a verifier for Xcode test signatures. The 200-character proof field is a synthetic reference limit, not an Apple receipt format.

Transactions carry a reconciled revision, a verified timestamp, a paid-through expiry, a state, and an optional revocation time. Use the individual store transaction ID as `purchase_id`. Each paid renewal gets a separate grant. Keep subscription-lineage mapping inside the verifier. A refund for an earlier transaction must not revoke a separate renewal. The adapter rejects future verification, a refund without a revocation time, active-but-revoked snapshots, and an expiry that has not occurred. The ledger deduplicates `(source, event_id)`, rejects conflicting replay or ownership changes, and prevents an older revision from restoring revoked access. A cancelled purchase sheet yields no event. A cancelled subscription renewal keeps access until the paid-through boundary.

Restore verifies the supplied references plus the adapter's known references for that account. The whole batch applies or none does. The verifier must return explicit current revocations. Missing results alone do not revoke earlier grants. An empty restore grants nothing new. A verification outage grants nothing new.

## Account grants shared with web

The shared snapshot is `account_id`, `provider`, `source_id`, `feature_key`, `valid_until`, and `revoked_at`. Effective access is the union of sources for the same account and feature whose `revoked_at` is null and whose expiry is null or later than the server clock. The expiry boundary itself denies access. A null expiry supports a durable web one-time grant. The iOS slice requires a subscription expiry.

Pass `web_grants(identity)` to `create_purchase_router` for current host billing state. The callback can be async. The router calls it once per operation after credential, scope, and owner/account authorization. It passes the result to the gateway without a cache. It checks credential expiry again after the read and before a ledger write. Raise `RestoreUnavailable` for a failed billing read. The router then returns 503 and applies no purchase event. Never return an old successful snapshot after an outage.

The app owns the database session and any Stripe import. For example, adapt an app-owned billing reader as follows:

```python
async def current_web_grants(identity):
    async with AsyncSessionLocal() as db:
        rows = await read_current_billing_grants(db, identity.account_id)
        return tuple(FeatureGrant(
            account_id=row.account_id,
            provider="stripe",
            source_id=row.source_id,
            feature_key=row.feature_key,
            valid_until=row.valid_until,
            revoked_at=row.revoked_at,
        ) for row in rows)

app.include_router(create_purchase_router(
    gateway,
    authenticate=authenticate_purchase_credential,
    account_for_owner=resolve_owner_account,
    clock=lambda: datetime.now(UTC),
    web_grants=current_web_grants,
))
```

`read_current_billing_grants`, the authenticator, and the account resolver are host adapters. Import `FeatureGrant` from `app.services.purchase_gateway`. Adapt the host billing schema's field names in the callback. Query current persisted grants on every call, including after refunds. A host without Stripe omits `web_grants`, and the default gateway supplies no web grants. The synchronous `PurchaseGateway.web_grants(account_id)` callback stays available for existing installations. A router callback takes precedence, including an empty tuple. The recipe imports no Stripe code. The gateway filters foreign accounts and features and reserves provider `ios` for its verified mobile ledger. An iOS refund revokes only that iOS grant. A valid Stripe or other independent web grant survives. Normal cancellation keeps paid-through access. Account ownership and API scopes still apply when feature access is granted.

Use one fixture ledger per app and environment. Its state is in memory. Production needs durable event and source uniqueness, ownership bindings, ordered reconciliation, and transactional updates under concurrency. The StoreKit profile keeps this state in Postgres. FastAPI alone opens that database. Account transfers, family sharing, upgrades, grace periods, refund reversals, and offline access need explicit policy and provider mapping before you turn them on.

## Verify

After you copy the overlay, run from the app root:

```sh
.venv/bin/python -m pytest --confcutdir=tests/unit -q tests/unit/test_mobile_purchases.py tests/unit/test_purchase_gateway.py
.venv/bin/python -m pytest -q
.venv/bin/ruff check .
```

The first command excludes the app's database fixtures. The tests use synthetic credentials and in-process HTTP. They cover account, owner, and scope rejection; credentials that the host rejects; the host's credential decision; expired or revoked credentials; app, product, and environment binding; invalid proof; cancellation; expiry; duplicate and stale events; atomic restore; and refunds with surviving web access. Async host-reader cases check current grants after refunds, simultaneous reads for different accounts, denied scopes, read failures, and credential expiry during a read.

With the StoreKit profile, also run these commands from the app root. They are the same as in the [profile's Verify section](storekit/README.md#verify):

```sh
pnpm install --no-frozen-lockfile
.venv/bin/python -m pytest -q tests/unit/test_storekit.py tests/integration/test_storekit_native.py tests/integration/test_storekit_migration.py
pnpm --filter client typecheck
pnpm --filter client test --runInBand
pnpm --filter client export:web
grep -rl "Purchases are in the phone app" client/dist/_expo/static/js/web
```

If `pnpm install` changes `pnpm-lock.yaml`, commit it with the recipe. The app's Docker build and CI run `pnpm install --frozen-lockfile`, and they stop when `pnpm-lock.yaml` does not match the `package.json` files.

The profile's Mac checks need Xcode. See [Build and accept on a Mac](storekit/README.md#build-and-accept-on-a-mac).

## Upgrade from 0.3.0

Version 0.3.0 had a headless client and a panel in `mobile/` for the `expo-shell` recipe, and its router refused every `mbl1.` token. Version 0.4.0 removes the `mobile/` files and the `expo-shell` dependency. The phone screens are in the StoreKit profile, which uses the Bootstrap `client/` app. The router now calls `authenticate(token, request)` and leaves the credential decision to the host.

1. Remove `mobile/src/purchases.ts`, `mobile/src/PurchasePanel.tsx`, `mobile/src/purchase-mock.ts`, `mobile/tests/purchases.test.ts`, and `mobile/src/PurchasePilot.tsx` if you made it. Remove the Purchases route from `mobile/src/App.tsx`.
2. Copy the new `app/routes/mobile_purchases.py` and `tests/unit/test_purchase_gateway.py`.
3. If the host mounts `create_purchase_router`, change its authenticator to accept `(token, request)`. Make sure that it accepts only the credential that you intend.
4. Update the install record.

## Official references and remaining choices

Matthew approved an iOS digital subscription with restore and the same account-level feature access as web. Live product identifiers, Apple test account configuration, and detailed grace, refund, and support policies remain open.

Apple distinguishes renewal cancellation, expiry, refunds, and refund reversals in its [notification types](https://developer.apple.com/documentation/appstoreservernotifications/notificationtype). Apple's [appAccountToken](https://developer.apple.com/documentation/appstoreserverapi/appaccounttoken) is an app-generated UUID returned in transaction information. The StoreKit profile keeps one per purchase account. Apple's [restore synchronization](https://developer.apple.com/documentation/storekit/appstore/sync()) can prompt for store authentication and should follow an explicit user action. These references do not select a vendor or validate the synthetic adapter against Apple.

## Roll back

Remove the StoreKit profile first if it is installed. See its roll-back steps. Then remove any host router registration and revert the owned files and the install record after you review later edits. The base overlay has no migrations or provider state. Removing app code does not cancel a subscription or issue a refund.

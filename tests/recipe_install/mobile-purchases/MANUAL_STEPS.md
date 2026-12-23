# mobile-purchases: manual install steps

The fixture copies the mobile-purchases overlay to a new Expo Universal app from the public Bootstrap pin. It copies the StoreKit profile files named in `[[copies]]`. Then it applies `host.patch`.

| File | Edit | Guide source |
| --- | --- | --- |
| `app/auth/mobile.py` | Add the four handlers `app.routes.mobile_account:account` and `app.routes.storekit_purchases:status`, `:subscribe`, `:restore` to `NATIVE_APP_OPERATIONS`. Add no other route. | StoreKit README, install step 4. |
| `app/db/migrations/env.py` | Import `app.db.storekit_models` after `Base`, so Alembic sees the StoreKit tables. | StoreKit README, install step 3. |
| `app/main.py` | Set `app.state.storekit_purchases` to a `PurchaseService` and include `mobile_account.router` and `storekit_purchases.router` before `web_client.mount(app)`. | StoreKit README, install step 5. |
| `client/app.json` | Add `"./plugins/with-storekit.cjs"` to `expo.plugins`. | StoreKit README, install step 7. |
| `client/src/app/(app)/_layout.tsx` | Wrap `<Slot />` in `<PurchasesProvider>` inside the signed-in branch. | StoreKit README, install step 8. |
| `client/src/app/(app)/home.tsx` | Import `Link`. Put a "Purchases" link to `/purchases` before "Sign out" in the page header. | StoreKit README, install step 8. |

The fixture leaves `[storekit]` unset, so the purchase routes answer 503 `purchases_disabled`. The host tests turn the settings on in process.

No gaps are known. The StoreKit README gives the exact code for each edit.

The pinned Bootstrap already anchors generated native projects in `client/.gitignore`.

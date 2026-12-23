# Mobile purchase design

The StoreKit profile's Purchases screen uses the Bootstrap client's design system. Colors, type, spacing, and radii come from `client/src/design/tokens.ts` through NativeWind classes. Controls are the shared `Button` and `Text` from `@/components`, and the screen sits in the shared `Page`. The profile adds no color, font, or size of its own. Read the app's `DESIGN.md` before you change the screen.

The app owns the route, the header link, and the offer label. Keep subscribe, restore, and refresh as separate actions. Subscribe is the primary button, restore is secondary, and refresh is a ghost button. Show access only from the latest server response. Keep the last server grants on screen while an operation runs, and clear the notice when a new operation starts. Disable the buttons during an operation, and discard results after unmount, sign-out, or an account change.

Status text is in a polite live region, so a screen reader announces the result. A failure shows in an alert region with the `text-danger` color and a "Try again" button. The web build shows one sentence: purchases are in the phone app. Android shows that purchases are in the iOS app.

The screen never shows a credential, a signed transaction, or the `app_account_token`.

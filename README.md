# Agentic App Recipes

Add a feature to an app created with [Agentic App Bootstrap](https://github.com/matthewliu/matt-agentic-app-bootstrap). Give your coding agent this repository and tell it which recipe to add. The app keeps the installed code in its own repository.

> Add transactional email to this app. Check the app first, show the proposed edits, and run the recipe checks after applying them.

## Before you start

Each builder creates these accounts in their own name. Do not share an account, a key, or a provider project with another builder or another app. The theme demo and the recipe checks need no account.

Keep each secret out of Git, client code, and agent chat. On your computer, put it in the app's gitignored `.env`. On Render, declare its name in `render.yaml` with `sync: false`, then set the value on the web service's **Environment** page. Put all other settings in `config/app.toml` for local runs and in `config/render.toml` for Render. The app on Render reads only `config/render.toml`.

Prices are in US dollars. They were checked on 2026-12-22 on each provider's pricing page, which the Cost column links. Check the page again before you pay.

### Accounts for every app

| Account | Used for | What you set | Cost | Setup steps |
| --- | --- | --- | --- | --- |
| GitHub | The app's private repository. Render deploys from it. | Sign in to the GitHub CLI with `gh auth login`. | Free. The Free plan includes private repositories. [GitHub pricing](https://github.com/pricing) | [GitHub and Render setup](https://github.com/matthewliu/matt-agentic-app-bootstrap#create-an-app-with-github-and-render) |
| Render | The app's web service and Postgres database. | Apply the app's Blueprint. Sign in to the Render CLI with `render login`. | The Hobby workspace is $0 a month plus compute. A paid web service starts at $7 a month, and a paid Postgres database at $6 a month. A free web service stops after 15 minutes without traffic. A free Postgres database expires 30 days after you create it. [Render pricing](https://render.com/pricing) | [Start the first deploy in Render](https://github.com/matthewliu/matt-agentic-app-bootstrap#start-the-first-deploy-in-render) |
| Google Cloud | The Google OAuth client for sign-in. | The redirect URI `<app URL>/auth/callback`. The secrets `GOOGLE_CLIENT_ID` and `GOOGLE_CLIENT_SECRET`. The setting `[auth].auth_allowed_emails`. | Google's OAuth client pages list no fee. | [Google sign-in walkthrough](https://github.com/matthewliu/matt-agentic-app-bootstrap/blob/main/docs/google-oauth-walkthrough.md) |

The customer sign-in recipe uses the same Google OAuth client. Add the redirect URI `<app URL>/auth/customer/google/callback` to that client. The two sign-ins are separate: Bootstrap's Google sign-in is for the owner and approved emails, and the recipe's sign-in is for the public. See [Runtime configuration](recipes/customer-auth/RECIPE.md#runtime-configuration).

### Accounts for each recipe

Create an account only for a recipe that you install.

| Account | Recipe | What you set | Cost | Setup steps |
| --- | --- | --- | --- | --- |
| Sentry | Sentry error reporting | One project for each app, with the FastAPI platform. Two email alert rules. The secret `SENTRY_DSN`. The setting `[sentry].environment`. | The Developer plan is free: one user, 5,000 errors, and 30 days of history. The Team plan is $26 a month billed yearly, or $29 billed monthly. [Sentry pricing](https://sentry.io/pricing/) | [Set up Sentry](recipes/sentry-errors/RECIPE.md#set-up-sentry) |
| PostHog | PostHog | One project for each app and stage. The settings `[analytics].provider`, `[posthog].project_token`, and `[posthog].host`. The secret `TELEMETRY_ID_SECRET`, which Render generates. | Free each month: 1,000,000 events, 5,000 replay recordings, and 1,000,000 feature flag requests, shared by all projects of the organization. The next million events cost $0.00005 each. [PostHog pricing](https://posthog.com/pricing) | [Set up the PostHog project](recipes/posthog/RECIPE.md#set-up-the-posthog-project) |
| Stripe | Stripe Checkout | A Stripe sandbox with two Prices and one webhook endpoint at `/api/billing/webhook`. The secrets `STRIPE_SECRET_KEY` and `STRIPE_WEBHOOK_SECRET`. The settings `[checkout].mode`, `[checkout].once_price_id`, and `[checkout].monthly_price_id`. | No monthly fee. A live US domestic card payment costs 2.9% + $0.30. Stripe Billing adds 0.7% of subscription volume. The recipe uses test mode only, which moves no money. [Stripe pricing](https://stripe.com/pricing) | [Install](recipes/stripe-checkout/RECIPE.md#install-into-a-standalone-app) and [endpoint setup](recipes/stripe-checkout/RECIPE.md#api-version-and-endpoint-setup) |
| Resend | Transactional email, lifecycle email, and the email codes of customer sign-in | A verified sender domain. The secret `RESEND_API_KEY`. The setting `[email].from_address`. | The Free plan sends 3,000 emails a month, 100 a day, from up to 3 domains. Pro is $20 a month for 50,000 emails. [Resend pricing](https://resend.com/pricing) | [Configure Resend](recipes/transactional-email/RECIPE.md#configure-resend) |
| Twilio | Customer sign-in, only for text codes | One Verify Service with Fraud Guard on and Geo Permissions that match the app's country list. The secrets `TWILIO_API_KEY_SID` and `TWILIO_API_KEY_SECRET`. The settings `[customer_auth].sms_verify_service_sid`, `sms_countries`, and the daily caps. | $0.05 for each successful verification, plus $0.0083 for each SMS in the US. Other countries have their own SMS price. [Twilio Verify pricing](https://www.twilio.com/en-us/verify/pricing) | [Phone](recipes/customer-auth/RECIPE.md#phone-text-code) |
| Apple developer | Customer sign-in, only for Sign in with Apple | An App ID with Sign in with Apple, a Services ID for the website, and a key. The secret `APPLE_PRIVATE_KEY`. The settings `[customer_auth].apple_team_id`, `apple_key_id`, `apple_services_id`, and `apple_bundle_id`. | The Apple Developer Program is $99 a year. [Apple enrollment](https://developer.apple.com/support/enrollment/) | [Apple](recipes/customer-auth/RECIPE.md#apple) |
| Apple developer | Expo contact picker and mobile purchases | You need it only to build for a physical iPhone. Select your signing team in Xcode. The iOS Simulator and the Xcode StoreKit test need no Apple account. These recipes do not set up App Store Connect products or TestFlight. | The Apple Developer Program is $99 a year, in local currency where available. [Apple enrollment](https://developer.apple.com/support/enrollment/) | [Build on the Mac](recipes/expo-contact-picker/RECIPE.md#build-and-accept-on-the-mac) and [StoreKit profile](recipes/mobile-purchases/storekit/README.md) |
| Google Play Console | No recipe yet. You need it only to publish the Android app on Google Play. | A developer account, paid with a credit or debit card. | $25 once. [Google Play Console fee](https://support.google.com/googleplay/android-developer/answer/6112435) | [Google Play Console help](https://support.google.com/googleplay/android-developer/answer/6112435) |
| AI provider | AI backend | An OpenRouter account. The secret `AI_API_KEY`. The settings `[ai].provider`, `[ai].model`, `[ai].live_enabled`, `[ai].retention_policy_approved`, and the dollar budgets. | You buy credits. OpenRouter adds a 5.5% fee to each credit purchase. Each model has its own price per token. Free models allow 50 requests a day. [OpenRouter pricing](https://openrouter.ai/pricing) and [model prices](https://openrouter.ai/models) | [Configuration](recipes/ai-backend/RECIPE.md#configuration) |

## Themes

[See all 20 themes](docs/themes/README.md). Each theme page shows every page recipe in that theme on desktop and phone. The themes are the [20 options](recipes/theme/RECIPE.md#options) of the theme recipe.

### Choose one theme for each app

- Each app has one theme. You choose it when you install the theme recipe.
- The people who use the app cannot change the theme. The app has no theme picker.
- Light and dark mode are separate from the theme. A person picks one in **Settings > Appearance**, and the device keeps the choice. The settings page recipe adds that screen.
- A developer can change the theme later. Install the theme recipe again with another option, as [Change the option](recipes/theme/RECIPE.md#change-the-option) describes. The app then uses the new option's files. The old option's files stay until you delete them. Edits that the app made to the old option's files do not carry over: review them and copy what you need. If the app edited `DESIGN.md`, the install keeps that file and shows the difference for review.
- To go back to the neutral base theme, follow [Rollback](recipes/theme/RECIPE.md#rollback).
- Install the UI kit 0.8.0 or later before a theme. With an earlier kit, the theme fails the type check. With UI kit 0.4.0, the Gumdrop and Recess themes crash on iOS and Android.
- A theme needs no account, key, or payment. Its fonts are self-hosted under the SIL Open Font License. Its photos are demo photos. Before launch, replace them or turn photos off, as [Demo photos](recipes/theme/RECIPE.md#demo-photos) describes.

Preview the themes before you choose. The next section shows how.

### See the themes live

Run one command from the repository root. You need Node 22 or later and pnpm (`corepack enable pnpm`).

```sh
pnpm themes
```

The command installs the harness packages, exports all 20 themes, and starts a local gallery at `http://127.0.0.1:4960`. The server starts at once, and each theme opens when its export is done. On 2026-12-22, the first run took 217 s with `--jobs 4`. The default is 2 exports at a time. A later run exports only the themes whose source changed.

- The index page shows each theme with links to every page.
- Each theme runs at its own path, for example `http://127.0.0.1:4960/harbor/dashboard`.
- A strip above each page has a theme list. Pick a theme to open the same page in that theme.
- A fake backend signs you in as a demo person and answers chat with fixed replies. No keys or accounts are needed.
- The server listens on `127.0.0.1` only. To open it on a phone through Tailscale, see [View the gallery on a phone](tools/frontend-harness/README.md#view-the-gallery-on-a-phone).

To serve fewer themes or use another port, add options, for example `pnpm themes --themes harbor,riso --port 4970`. To click through one theme only, run `pnpm --dir tools/frontend-harness demo harbor` and open `http://127.0.0.1:4950`.

## Recipes

| Recipe | Adds |
| --- | --- |
| [Transactional email](recipes/transactional-email/RECIPE.md) | A server-side sender, an example account notice, and a test sender. |

## Recipes in development

| Recipe | Adds | Stage |
| --- | --- | --- |
| [Customer sign-in](recipes/customer-auth/RECIPE.md) | Public customer accounts: sign-in with an email code, Google, Apple, or a text code, explicit account linking, account deletion, and customer sessions in the Expo phone app. Bootstrap's own sign-in is for the owner and approved emails only. | Sandbox adapter and local checks |
| [Stripe Checkout](recipes/stripe-checkout/RECIPE.md) | Expo web checkout for one-time purchases and subscriptions, with account-level feature access. | Hosted Stripe sandbox adapter |
| [Expo contact picker](recipes/expo-contact-picker/RECIPE.md) | A Contacts screen in the Bootstrap Expo app: pick one email or phone number on iOS, or type it on Android and the web. | Native device checks pending |
| [Mobile purchases](recipes/mobile-purchases/RECIPE.md) | A subscription in the Bootstrap Expo app's iOS build, tested with Xcode StoreKit, with verified grants on the person's Bootstrap account. | Xcode test profile |
| [Lifecycle email](recipes/lifecycle-email/RECIPE.md) | A welcome email and one follow-up with Expo web consent, delivery status, and unsubscribe. | Verified with Resend in the sandbox |
| [AI backend](recipes/ai-backend/RECIPE.md) | A streaming API for the signed-in person in the browser or the phone app, with a fake provider and explicit usage limits. Agent keys stay refused. | Test provider pilot |
| [Sentry error reporting](recipes/sentry-errors/RECIPE.md) | An email alert for each new or regressed API error. The event has the request ID, and access secrets are removed. | Expo install fixture. Live check pending. |
| [PostHog](recipes/posthog/RECIPE.md) | Product events and masked replay for Expo web, iOS, and Android. Expo web also has flags and an A/B example. | Live sandbox verification pending |
| [UI kit](recipes/ui-kit/RECIPE.md) | Components, app and marketing shells, hero effects, and a neutral base theme for Expo apps on the web, iOS, and Android. Install it before any theme or page. | No recorded `recipe@expo` install fixture yet |
| [Home page](recipes/page-home/RECIPE.md) | A signed-in start screen with a welcome band, tiles to the app's other pages, and a demo summary. | No recorded `recipe@expo` install fixture yet |
| [Dashboard page](recipes/page-dashboard/RECIPE.md) | A signed-in dashboard with stats, a sortable table, and an edit panel on demo data. | No recorded `recipe@expo` install fixture yet |
| [Settings page](recipes/page-settings/RECIPE.md) | Profile and notification settings on demo values, and a working appearance choice. | No recorded `recipe@expo` install fixture yet |
| [Sign-in page](recipes/page-sign-in/RECIPE.md) | The theme's look on the host Google sign-in screen, with its behavior unchanged. | No recorded `recipe@expo` install fixture yet |
| [Feed page](recipes/page-feed/RECIPE.md) | A social feed in eight compositions with a composer, likes, and mute on demo posts. | No recorded `recipe@expo` install fixture yet |
| [Chat page](recipes/page-chat/RECIPE.md) | Streamed AI chat on the web, iOS, and Android, with Stop, Retry, and Copy, in a thread, document, or spotlight layout. Needs AI backend 0.5. | No recorded `recipe@expo` install fixture yet |
| [Market page](recipes/page-market/RECIPE.md) | Public listings as stays, pins, or a filtered shop, with static HTML and JSON-LD. | No recorded `recipe@expo` install fixture yet |
| [Pricing page](recipes/page-pricing/RECIPE.md) | Public plans with a billing switch, a trial paywall, a comparison, and FAQ JSON-LD. | No recorded `recipe@expo` install fixture yet |
| [Landing page](recipes/page-landing/RECIPE.md) | A public home page in five compositions with hero effects and FAQ JSON-LD. | No recorded `recipe@expo` install fixture yet |
| [Theme](recipes/theme/RECIPE.md) | One of 20 looks for the app: colors, fonts, surfaces, and default page layouts. Choose the option at install, for example `harbor` or `riso`. | No recorded `recipe@expo` install fixture yet |

## Set up each recipe

Each section below says what the recipe adds, what it needs, what it costs, what a person must do, and what the agent does. A person does each step that needs a sign-up, a payment, a domain, a device, or a choice about data. The agent does the rest. [Add a recipe](#add-a-recipe) gives the steps that every install shares, such as the install record.

Install in this order when you use more than one recipe:

1. The UI kit, then one theme, then the page recipes.
2. Transactional email before lifecycle email. A customer sign-in app with email sign-in on HTTPS also needs a sender for its email codes.
3. The AI backend before the chat page.

Secrets go in the places that [Before you start](#before-you-start) describes. Sentry is the exception: its secret goes only in the host's secret settings.

### UI kit

- **Adds:** themed components, app and marketing shells, hero effects, section backgrounds, motion presets, and the neutral base theme. Every theme and page recipe needs it.
- **Needs:** a Bootstrap app with Google sign-in and the Expo `client/`. No account.
- **Cost:** none.
- **The agent:** checks the host app, copies the files, adds the dependencies, and makes the shared edits. See [Check the host app](recipes/ui-kit/RECIPE.md#check-the-host-app) through [Verify](recipes/ui-kit/RECIPE.md#verify).

### Theme

- **Adds:** one of 20 looks: colors, fonts, surfaces, type scale, density, and default page layouts.
- **Needs:** the UI kit 0.12.0 or later. No account.
- **Cost:** none.
- **A person:** picks one option, for example `harbor` or `riso`. Use `pnpm themes` to compare them. See [Choose one theme for each app](#choose-one-theme-for-each-app).
- **The agent:** copies the chosen option, makes the three shared edits, and records the option as `"choices": {"theme": "<id>"}`. See [Shared edits](recipes/theme/RECIPE.md#shared-edits) and [Verify](recipes/theme/RECIPE.md#verify). In a new app, the agent then does the [design pass](#design-pass-for-a-new-app) before it changes any style.

### Page recipes

Each page recipe adds one screen with demo data. A page needs the UI kit. Without a theme, it uses the UI kit's neutral base theme. No page needs an account or costs money. For each page, the agent follows the guide's Check the host app, Files, Shared edits, and Verify sections.

#### Home page

- **Adds:** the signed-in `/home` screen with a welcome band, tiles to the app's other pages, and a demo summary. It replaces the body of `home.tsx`.
- **Needs:** Bootstrap public commit `78ba1a0` or later. See [Check the host app](recipes/page-home/RECIPE.md#check-the-host-app).

#### Dashboard page

- **Adds:** a signed-in dashboard with stat meters and a stat chart, a sortable table, search results, an archive, and an edit panel on demo data.
- **Needs:** the UI kit 0.11.0 or later. A person can [choose the picture](recipes/page-dashboard/RECIPE.md#choose-the-picture).

#### Settings page

- **Adds:** profile and notification settings with demo values, and a working **Appearance** choice for light and dark mode.
- **Needs:** the UI kit 0.6.0 or later. See [Verify](recipes/page-settings/RECIPE.md#verify).

#### Sign-in page

- **Adds:** the theme's look on the Google sign-in screen at `/login`. Sign-in works as before.
- **Needs:** `client/src/session/server-page.ts` (Bootstrap public commit `205c2ec`).
- **A person:** reviews the diff of `client/src/app/login.tsx` with the person who owns the app's sign-in. Before release, tests real Google sign-in with a test account. See [Shared edits](recipes/page-sign-in/RECIPE.md#shared-edits).

#### Feed page

- **Adds:** a social feed in eight compositions with a composer, likes, and mute on demo posts.
- **Needs:** the UI kit 0.11.0 or later.
- **A person:** can [choose a composition](recipes/page-feed/RECIPE.md#choose-a-composition) and [the pictures](recipes/page-feed/RECIPE.md#choose-the-pictures).

#### Chat page

- **Adds:** streamed AI chat at `/chat` on the web, iOS, and Android, with Stop, Retry, and Copy, in three layouts. Thread is a messenger with reply bubbles: Gumdrop, Interchange, Pebble, Recess, Relay, Respawn, and Socket. Document shows replies as prose on the page: Broadsheet, Dispatch, Library, Meridian, Murmur, Porcelain, and Slate. Spotlight opens with the theme's band photo and shows replies as cards: Awning, Departures, Glaze, Harbor, Riso, and Sunday.
- **Needs:** the UI kit 0.8.0 or later, and the AI backend `0.5.0-prototype` or later. Chat works with the AI backend's fake provider, so it needs no AI account until you turn on a live provider. See [Dependencies](recipes/page-chat/RECIPE.md#dependencies).
- **A person:** can [choose a layout](recipes/page-chat/RECIPE.md#choose-a-layout) other than the theme's own.

#### Landing page

- **Adds:** a public home page at `/` in five compositions, with hero effects and FAQ JSON-LD.
- **A person:** replaces the demo text before the app publishes its public pages with `LLMS_TXT_PUBLIC_URL`. See [Security and search](recipes/page-landing/RECIPE.md#security-and-search).

#### Market page

- **Adds:** public listings at `/market` as stays, pins, or a filtered shop, with static HTML and JSON-LD.
- **A person:** keeps `LLMS_TXT_PUBLIC_URL` empty while the page shows demo listings. See [Check the host app](recipes/page-market/RECIPE.md#check-the-host-app).

#### Pricing page

- **Adds:** public plans at `/pricing` with a billing switch, a trial paywall, a comparison, and FAQ JSON-LD. No button charges a card.
- **A person:** changes the demo prices before the app publishes its public pages. To take payments, also install Stripe Checkout and keep the prices on the server. See [Check the host app](recipes/page-pricing/RECIPE.md#check-the-host-app).

### Transactional email

- **Adds:** a server-side plain-text sender through Resend, an example account notice, and a test sender.
- **Needs:** Python 3.12 or later and HTTPX 0.27 or later. A Resend account and a domain that you control.
- **Cost:** the Resend Free plan covers 3,000 emails a month and 100 a day. See [Before you start](#accounts-for-each-recipe).
- **A person:**
  1. Signs up at [Resend](https://resend.com).
  2. Adds the sender domain in Resend, adds the DNS records that Resend shows at the domain's DNS provider, and waits until Resend marks the domain verified.
  3. Creates a sending API key and sets it as `RESEND_API_KEY` on the Render web service's **Environment** page.
  4. Chooses the sender address for `[email].from_address`.
- **The agent:** follows [Install](recipes/transactional-email/RECIPE.md#install) and [Configure Resend](recipes/transactional-email/RECIPE.md#configure-resend), then runs [Verify](recipes/transactional-email/RECIPE.md#verify). It adds a call site only when the app has an event that sends mail.
- **Without an account:** the tests use the recording sender and need no Resend key.

### Lifecycle email

- **Adds:** a welcome email and one follow-up, sent only after the person agrees, with delivery status and one-click unsubscribe.
- **Needs:** a mail sender from transactional email, and a sign-up source: customer sign-in or the Google callback. Public sending is not available yet: the app sends only to approved test addresses.
- **Cost:** Resend sending only. This recipe adds no other account.
- **A person:**
  1. Lists the approved test addresses in the delivery policy's `allowed_recipients`.
  2. Writes the subject and text of each email in `[[lifecycle.steps]]`.
  3. Signs in with a test account, opens **Email preferences**, agrees, and later stops the emails.
- **The agent:** makes the [Shared edits](recipes/lifecycle-email/RECIPE.md#shared-edits), sets the [Configure](recipes/lifecycle-email/RECIPE.md#configure) values, [starts the runtime](recipes/lifecycle-email/RECIPE.md#start-the-runtime), and runs [Verify](recipes/lifecycle-email/RECIPE.md#verify).
- **Without an account:** use the fake delivery, which sends nothing. See [Open gaps](recipes/lifecycle-email/RECIPE.md#open-gaps) for what is not built yet.

### Customer sign-in

Bootstrap's own Google sign-in is owner sign-in. It admits only the emails in the app's allowlist, such as the owner, admins, or a team, and it has no public sign-up. Install this recipe when the public must create accounts.

Before the install, the agent asks the person to choose one of four sign-in setups. See [Choose a sign-in setup](recipes/customer-auth/RECIPE.md#choose-a-sign-in-setup).

- **Adds:** public customer accounts with email-code and Google sign-in, optional Apple and text-code sign-in, account deletion, explicit account linking, and customer sessions in the Expo phone app. Customer accounts are separate from owner accounts.
- **Needs:** the app's Google OAuth client, the Bootstrap `/api/me` route and migration `004`, and a mail sender on HTTPS when the setup has email sign-in. A setup without email needs no mail sender. The recipe is in a sandbox pilot.
- **Cost:** none beyond Google and the mail sender, if any. Text codes need Twilio, and Apple sign-in needs the Apple Developer Program. Both are off by default.
- **A person:**
  1. Adds the redirect URI `<app URL>/auth/customer/google/callback` to the Google OAuth client. The client must be an External app with the approved tester added.
  2. Chooses the approved tester's inbox and Google account for the sandbox admission settings.
  3. Uses a separate sandbox database.
  4. Decides what account deletion does with the app's own records, and updates the privacy policy.
- **The agent:** follows [Shared backend integration](recipes/customer-auth/RECIPE.md#shared-backend-integration), sets [Runtime configuration](recipes/customer-auth/RECIPE.md#runtime-configuration) and [Sandbox sign-in admission](recipes/customer-auth/RECIPE.md#sandbox-sign-in-admission), does the [Frontend integration](recipes/customer-auth/RECIPE.md#frontend-integration) and [Phone app](recipes/customer-auth/RECIPE.md#phone-app) steps, and runs [Verify](recipes/customer-auth/RECIPE.md#verify). It generates `CUSTOMER_AUTH_PEPPER`, at least 32 bytes, for the server environment.
- **Without an account:** the tests use synthetic mode with a recording mail sender and test doubles for Google, Apple, and Twilio.

### Stripe Checkout

- **Adds:** hosted Stripe Checkout on Expo web for one-time purchases and subscriptions, with account-level feature access. Only Stripe test mode is supported: the recipe refuses live keys.
- **Needs:** a Bootstrap app with Google sign-in and a database, a Stripe account, and an HTTPS address for the webhook.
- **Cost:** test mode moves no money. Live card fees are in [Before you start](#accounts-for-each-recipe).
- **A person:**
  1. Signs up at [Stripe](https://stripe.com) and opens a sandbox.
  2. Creates two test Prices: one one-time and one recurring. Their amounts must match the server catalog.
  3. Creates a webhook endpoint at `<app URL>/api/billing/webhook` with API version `2024-06-20` and the events that [API version and endpoint setup](recipes/stripe-checkout/RECIPE.md#api-version-and-endpoint-setup) lists. If that version cannot be selected, stop.
  4. Sets `STRIPE_SECRET_KEY` (`sk_test_…`) and `STRIPE_WEBHOOK_SECRET` (`whsec_…`) in the server environment.
  5. Before a phone app links to Checkout, checks the Apple and Google payment rules.
- **The agent:** follows [Install](recipes/stripe-checkout/RECIPE.md#install-into-a-standalone-app) and [Add the billing screens](recipes/stripe-checkout/RECIPE.md#add-the-billing-screens), then runs [Verify](recipes/stripe-checkout/RECIPE.md#verify). [Rollback](recipes/stripe-checkout/RECIPE.md#rollback) undoes the install.
- **Without an account:** `[checkout].mode = "mock"` takes no payment.

### Mobile purchases

- **Adds:** an iOS subscription with restore, tested with Xcode StoreKit. A purchase grants feature access on the person's account by the same rule as web payments.
- **Needs:** a Mac with Xcode. The recipe does not set up App Store Connect products, TestFlight, or production billing.
- **Cost:** none for the Xcode test. To sell on the App Store, you need the Apple Developer Program.
- **A person:**
  1. On the Mac, selects the StoreKit file in Xcode and chooses **Editor > Save Public Certificate**.
  2. Runs the app in the iOS Simulator, signs in with an allowlisted Google account, and buys, restores, renews, and refunds in Xcode.
- **The agent:** follows the [StoreKit profile install](recipes/mobile-purchases/storekit/README.md#install), sets the [settings](recipes/mobile-purchases/storekit/README.md#settings), and runs [Verify](recipes/mobile-purchases/RECIPE.md#verify).
- **Without an account:** the tests use a synthetic StoreKit.

### AI backend

- **Adds:** a streaming AI API at `POST /api/ai/chat` for the signed-in person in the browser or the phone app, with usage limits. Agent keys cannot call it. It stores no conversations.
- **Needs:** a Bootstrap app with Google sign-in. A live provider needs an [OpenRouter](https://openrouter.ai) account.
- **Cost:** the fake provider is free. Live use costs the model's price per token plus OpenRouter's fee on credits. The recipe's dollar budgets do not cap the provider's invoice. See [Before you start](#accounts-for-each-recipe).
- **A person:**
  1. Approves the provider's data retention terms, the model, and the dollar budgets.
  2. Signs up at OpenRouter, buys credits, and creates an API key.
  3. Sets the key as `AI_API_KEY` on the Render web service's **Environment** page only when live use is turned on.
- **The agent:** follows [Install](recipes/ai-backend/RECIPE.md#install) and [Configuration](recipes/ai-backend/RECIPE.md#configuration), then runs [Verify](recipes/ai-backend/RECIPE.md#verify). It keeps `live_enabled = false` until the person approves.
- **Without an account:** `[ai].provider = "fake"` makes no network call.

### Sentry error reporting

- **Adds:** an email alert for each new or regressed API error. Each event has the request ID, and secrets are removed from it.
- **Needs:** a Sentry account with one FastAPI project for each app.
- **Cost:** the recipe guide uses the free Developer plan, which has one user. See [Before you start](#accounts-for-each-recipe).
- **A person:** follows [Set up Sentry](recipes/sentry-errors/RECIPE.md#set-up-sentry):
  1. Creates the organization and chooses the data region (US or EU). The region cannot change later.
  2. Creates one FastAPI project for the app.
  3. Copies the DSN from **Project Settings > Client Keys (DSN)** into the host's secret settings as `SENTRY_DSN`. The DSN does not go in the local `.env`.
  4. Creates the two alert rules, turns off IP address storage, and updates the app's privacy notice.
- **The agent:** follows [Install](recipes/sentry-errors/RECIPE.md#install) and [Configuration](recipes/sentry-errors/RECIPE.md#configuration), then runs [Verify](recipes/sentry-errors/RECIPE.md#verify).
- **Without an account:** reporting stays off until `SENTRY_DSN` is set. The tests use an in-memory transport.

### PostHog

- **Adds:** product events and masked session replay for Expo web, iOS, and Android. Expo web also gets feature flags and an A/B test example.
- **Needs:** a PostHog account with one project for each app and stage. Native replay needs iOS 15, Android API 26, and Xcode 26.3 or later.
- **Cost:** see [Before you start](#accounts-for-each-recipe). Replay and flags use the shared monthly allowance.
- **A person:** follows [Set up the PostHog project](recipes/posthog/RECIPE.md#set-up-the-posthog-project):
  1. Creates the project and copies its `phc_` project token and host. No personal API key is needed.
  2. Turns on Session Replay, and checks retention and member access.
  3. Records each tester's consent before replay records them.
  4. Updates the app store privacy details before public release.
- **The agent:** follows [Install](recipes/posthog/RECIPE.md#install), then [Verify and roll back](recipes/posthog/RECIPE.md#verify-and-roll-back).
- **Without an account:** use a separate sandbox project with test data. To turn PostHog off, set `[analytics].provider` to `"umami"` or `"off"`.

### Expo contact picker

- **Adds:** a Contacts screen. On iOS the person picks one email or phone number from the system picker. Android and the web use manual entry.
- **Needs:** the Bootstrap Expo `client/`. A Mac with Xcode and CocoaPods for the iOS build. No account and no backend change.
- **Cost:** none for the iOS Simulator. A physical iPhone needs a signing team in Xcode. See the Apple developer row in [Before you start](#accounts-for-each-recipe).
- **A person:** builds and checks the app on the Mac, including VoiceOver and TalkBack. See [Build and accept on the Mac](recipes/expo-contact-picker/RECIPE.md#build-and-accept-on-the-mac).
- **The agent:** follows [Install on an app branch](recipes/expo-contact-picker/RECIPE.md#install-on-an-app-branch) and [Native builds](recipes/expo-contact-picker/RECIPE.md#native-builds), then runs [Verify](recipes/expo-contact-picker/RECIPE.md#verify).

## Design inspiration

To find a look before you pick or change a theme, browse [Refero](https://refero.design) for screens from real products and [Aura](https://aura.build) for design systems to start from. Use them for ideas only. Their images, code, and text keep their own licenses: do not copy them into this catalog or into a theme, and do not copy another product's brand name, licensed fonts, illustrations, or exact layout.

### Design pass for a new app

The agent that builds a new app does this pass before it styles the app. It does the pass once, after the theme install and before the first style change.

1. Name the product type, for example "invoicing for freelancers" or "a neighborhood events app".
2. On [Refero](https://refero.design), study real app screens of that product type: lists, detail pages, forms, empty states, and settings.
3. On [Aura](https://aura.build), study landing pages of that product type: the hero, the section order, the backgrounds, and the motion.
4. Pick the theme option, the page compositions, and the [backgrounds and motion presets](recipes/ui-kit/RECIPE.md#backgrounds-and-motion) that match what you found.
5. In the app's `DESIGN.md`, add a section `## References`. List each reference that you used: its link, what you took from it, and the date.
6. Run the [Avoid AI giveaways](#avoid-ai-giveaways) checklist on each screen of the app. In `DESIGN.md`, record each item that you changed.

The license rule above applies. Study the references only. Do not copy their assets, code, or text (copy) into the app.

#### Avoid AI giveaways

Many generated apps use the same defaults. Readers see these defaults and know that the app came from a template. Some catalog demo pages use them as placeholders. The pricing page shows three plans. The dashboard shows "+12% vs November". The home page starts with "Welcome back". Before you launch the app, find each item in the table and replace it.

| Giveaway | Do this instead |
| --- | --- |
| The same type scale and density on all screens. | Set the theme's type scale and density tokens (kit 0.12.0) to match the product. A data tool gets smaller text and tighter rows. A reading app gets larger text and more line spacing. A playful app gets more space. Do not set body text below 12 px. Keep touch targets at 44 px on phones and at 24 px or more on the web. |
| A centered hero with "Start free" and "Book a demo", and a "Free for 14 days" line. | Pick the landing composition that fits the product: `editorial` for publishing, `split` for a tool that shows its screens, `app` for a phone app. Name the first real step in the main button, for example "Send your first invoice". Show a trial line only if the app has a trial. |
| Three pricing plans with the middle plan highlighted. | Show the plans that the business sells. One plan or usage pricing is correct if that is the offer. Highlight a plan only for a stated reason. |
| A quote card on a photo. | Use a real customer quote, with permission, next to the work it describes. If you have no real quote, remove the quote section. |
| Generic copy, for example "momentum", "one calm place", or "grows with your team". | Use the product's own nouns and verbs: the records, the people, and the result. The landing demo gives each theme its own headline in `THEME_HEROES` in `demo.ts`. Replace those lines with the app's own words. |
| A dark page with a blue or violet glow, or a dot grid, by default. | Use the theme's canvas, colors, and hero effect. Put a background only where the theme sets one (`effects.backdrops`). Let the reader choose dark mode. Do not make it the default look. |
| Stock photos that do not show the product. | Show the product: screenshots, the app's own content, or photos of the real place, goods, or people. If you have none, set `USE_PHOTOS` to `false` and use the kit's drawn pictures. The theme demo photos are for previews only. |
| The same rounded bordered cards, icons in tinted squares, and pill badges on all surfaces. | Use the theme's skin slots and [signature details](recipes/ui-kit/RECIPE.md#signature-details). Use a table, a ruled list, or plain text where a card adds nothing. Use a badge only for a status that the reader must see. |
| Green "+12%" stat changes. | Show the figures that the user acts on, with their period and source. Show a change only if the app calculates it from real data. Use the theme's status colors, and also show the change in words or with a sign, not only in color. |
| A "Welcome back" heading over four photo cards. | Start the screen with the user's next task: items due, recent records, or new messages. Use photo tiles only for visual content. |

## Add a recipe

Install only the recipes you choose and any prerequisites listed in their guides. App code connects recipes that share an account or an API. Each recipe guide shows how to test its own installation.

1. Open the existing app in the coding agent. Give the agent this catalog's URL, the recipe ID, and the feature you want.
2. Ask the agent to read the recipe guide at a specific catalog Git commit. It checks the app layout and shows new files, shared file edits, dependencies, settings, and any migration.
3. Apply the recipe on an app branch. Use the guide's shared file edits as instructions and preserve your app's own changes. Run the recipe checks and the affected app tests. Commit `pyproject.toml` with `uv.lock`, and `package.json` with `pnpm-lock.yaml`. The app's Docker build and CI install from the lockfiles and stop when a lockfile does not match.
4. Record the recipe ID, version, catalog commit, and affected paths in the app's `.recipes/installed.json`. Use the format below. Review the diff before adding secrets or enabling a provider.

The catalog is build-time material. The app uses its own source, dependencies, and services at runtime. Put secret values in the server's gitignored environment file or hosting settings.

## Record and update a recipe

Use one record for each installed recipe. Store the SHA-256 of each file as installed, including files the recipe changes. For a shared file, record the app commit before the change and the integration section that changed. The app commit and installed hashes let a maintainer compare the old original, the installed version, and the current local file.

```json
{
  "transactional-email": {
    "version": "0.2.0",
    "catalog_commit": "<full catalog Git commit>",
    "app_base_commit": "<full app Git commit before the change>",
    "choices": {"sender": "resend"},
    "files": {
      "app/services/transactional_email.py": {
        "sha256": "<hash of the installed file>",
        "kind": "owned"
      }
    }
  }
}
```

A shared file has `"kind": "shared"` and an `"integration"` field naming the section the recipe changed, for example `"Shared edits 1"`. Keep credentials and personal data out of this file.

To get the hashes of the files that a recipe copies, run this command from the app root. Replace `<catalog>` with the path of your catalog checkout and `<recipe-id>` with the recipe ID. For the theme, use `<catalog>/recipes/theme/options/<option>/overlay`.

```sh
(cd <catalog>/recipes/<recipe-id>/overlay && find . -type f -print0) | xargs -0 sha256sum | sed 's|  \./|  |'
```

Each output line is `<sha256>  <path>`. For each shared file, run `sha256sum <path>`. If your computer has no `sha256sum` command, for example an older Mac, use `shasum -a 256` in place of `sha256sum`. The output is the same.

A later recipe can change a file that an earlier recipe recorded. For example, each page recipe adds a line to `client/src/components/ui/shell/nav-items.ts`, and the theme changes `client/src/components/ui/theme/active.ts` and `client/src/design/tokens.ts`. The UI kit record lists all three files. When a recipe changes a file that another record lists, update both records. In the new recipe's record, add the file as `"kind": "shared"` with its `"integration"`. In the earlier record, change the file's `sha256` to the new hash. If you do not, the earlier record shows a false local change at its next update.

To update, ask the agent to compare the pinned recipe with the version you want. Check recorded hashes and inspect any overlapping edits before writing. If a file conflicts, the agent reports the overlap and leaves the file intact until the maintainer chooses how to resolve it. A repeat install at the same version with matching files requires no change. If a recorded file is missing or has changed, inspect it before continuing.

A Git revert can undo the app's source change. If the recipe has run a migration or changed external service state, first review the recipe's rollback section.

## Report a problem

Open a GitHub issue in this repository. Include these items:

- The recipe ID and version.
- The error text.
- The catalog commit. Run `git rev-parse --short HEAD` in your catalog checkout to get it.

Do not open a pull request. This repository is a copy of a private repository, and the next sync replaces changes made here. Do not put keys or `.env` values in an issue.

## Compatibility

Use a current Bootstrap app with Google sign-in and the Expo Universal client. The install matrix uses the [public Bootstrap pin](tests/recipe_install/bootstrap.toml). For an older app, check the prerequisites in the guide before you install a recipe.

Move app policy before you enable the updated recipe. Put local values in `config/app.toml`. Put service values in the host's TOML file. The deployed app reads its host file only. Keep credentials in the server environment.

| Previous environment setting | TOML setting |
|---|---|
| `CUSTOMER_AUTH_MODE` | `[customer_auth].mode` |
| `CUSTOMER_AUTH_ORIGIN` | `[customer_auth].origin` |
| `CUSTOMER_AUTH_ALLOWED_EMAIL` | `[customer_auth].allowed_email` |
| `CUSTOMER_AUTH_ALLOWED_GOOGLE_SUBJECT` | `[customer_auth].allowed_google_subject` |
| `CHECKOUT_RECIPE_MODE` | `[checkout].mode` |
| `STRIPE_ONCE_PRICE_ID` | `[checkout].once_price_id` |
| `STRIPE_MONTHLY_PRICE_ID` | `[checkout].monthly_price_id` |
| `APP_PUBLIC_ORIGIN` for Checkout | `[auth].app_base_url`, if different from the host URL |
| `MOBILE_REDIRECT_URI` | `[mobile].mobile_redirect_uri` |
| AI policy variables such as `AI_PROVIDER` | The lower-case setting without `AI_`, such as `[ai].provider` |
| `TRANSACTIONAL_EMAIL_FROM` | The sender address passed to the recipe. See Transactional Email. |

Keep `AI_API_KEY`, `CUSTOMER_AUTH_PEPPER`, `STRIPE_SECRET_KEY`, `STRIPE_WEBHOOK_SECRET`, and `RESEND_API_KEY` in the server environment. Use the recipe's test mode before you enable a provider. Confirm that the updated app reads the intended mode and settings. Preserve already-applied migrations.

Start with the recipe's prerequisites. The transactional email recipe needs a Python backend with HTTPX. Review the actual app layout before applying a recipe to an older or customized app.

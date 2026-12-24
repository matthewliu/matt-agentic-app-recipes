# PostHog

Recipe ID `posthog`, version `0.3.2-preview`.

Version 0.3.2-preview tells you to commit `pnpm-lock.yaml` after `pnpm install`, and the [sandbox runbook](SANDBOX.md) installs Bootstrap and the app with uv. The recipe code does not change.

Use PostHog to measure activation, retention, and feature use. This recipe adds masked replay on web, iOS, and Android. It uses the same successful API events for web, native, CLI, and MCP actions. The web experiment hook can measure an app-owned prompt. The phone app also sends screen views.

Use Umami for page views and simple event counts. Keep it if you do not need experiments or replay. PostHog adds those features but also adds project settings, retention decisions, and usage costs. Check current allowances before enabling it. [PostHog pricing](https://posthog.com/pricing)

## Compatibility

Use a Google app generated with Expo Universal and file configuration. The host must expose `app.telemetry.track`, `app.telemetry.current_actor_email`, `app.analytics.delivery`, and `app.analytics.policy`. The request context must expose `subject_kind`. The Expo session hook must expose `userId` and `subjectKind`. The Expo client uses separate web and native PostHog SDKs. Native replay needs React Native 0.75 or later, iOS 15 or later, Android API 26 or later, and Xcode 26.3 or later when Expo uses CocoaPods. Replay needs a new native development build. Product analytics can run in Expo Go. [Native requirements](https://posthog.com/docs/session-replay/installation/react-native)

The app can collect product analytics for its Google accounts and for verified customer accounts. Install customer-auth and follow the customer section below to use both recipes together.

## Install

1. Create an app branch. Record the app and catalog commits. Record the current head with `.venv/bin/alembic -c app/db/migrations/alembic.ini heads`.
2. Copy the files under `overlay/` to the app. Check for local changes at each destination.
3. Install the pinned SDKs from the app root. Let Expo choose compatible versions of the native dependencies. Add `expo-localization` to the Expo plugins in `client/app.json` if Expo did not add it. In `expo.ios.infoPlist`, set `"com.posthog.posthog.CAPTURE_PUSH_NOTIFICATION_OPENED": false`. Keep other Info.plist values.

   ```sh
   pnpm --filter client add -E posthog-js@1.467.3 posthog-react-native@5.5.1 @posthog/react-native-plugin@3.1.0
   pnpm --filter client exec expo install expo-file-system expo-application expo-device expo-localization
   ```

4. In `app/main.py`, import the recipe and register it before the web catch-all. Keep the existing Bootstrap analytics router.

   ```python
   from app import posthog_recipe

   app.state.posthog_sender = posthog_recipe.make_sender
   app.state.posthog_prepare_event = posthog_recipe.prepare_event
   app.include_router(posthog_recipe.router, prefix="/api")
   ```

5. In `client/src/analytics/page-view.web.ts`, import `trackPostHogPage` from `@/recipes/posthog/browser.web`. Call `if (await trackPostHogPage(page)) return;` inside `trackPageView` after the opt-out check, before the Umami fetch. Keep the existing Umami path for rollback.
6. Mark the public subtree that web replay can record. Add `nativeID="posthog-replay-safe"` to one `View` on the landing screen (`/`). This is the only DOM subtree available for replay. Add one marker only. Put only public static content in the marked `View`. The file to edit depends on the landing page:
   - Without the [landing page recipe](../page-landing/RECIPE.md), edit `client/src/app/index.tsx`. Add the marker to the existing `View` that wraps the public “Open the app” link.
   - With the landing page recipe, `client/src/app/index.tsx` is a one-line re-export. Edit `client/src/pages/landing/sections.tsx`. In the `Ctas` function, add the marker to the `View` that wraps `<Link href="/home" asChild>`. Each of the five compositions shows `Ctas` one time. Record `sections.tsx` as a shared file of this recipe. The `page-landing` record also lists that file. Change its `sha256` in that record to the new hash.

   An update of the landing page recipe replaces `sections.tsx`. Add the marker again after the update. If you install the landing page recipe after this recipe, the install replaces `index.tsx` and removes the marker. Then add the marker to `sections.tsx`.

   Without the marker, web replay does not start and sends no recording. Product events and page views do not change.
7. In `client/src/session/provider.web.tsx`, import `clearAnonymousId` from `@/recipes/posthog/browser.web`. Call it after a successful logout and before setting the new session state.
8. In `client/tests/analytics.test.web.ts`, add `jest.mock("@/recipes/posthog/browser.web", () => ({ trackPostHogPage: jest.fn(async () => false) }));`. This keeps those tests focused on the Umami path. The recipe tests cover PostHog and the provider switch.
9. In `tests/unit/test_analytics_config.py`, import `policy` from `app.analytics`. In both `test_missing_or_invalid_umami_config_disables_analytics` and `test_analytics_config_exposes_only_website_and_collection_endpoint`, add `monkeypatch.setattr(policy, "provider", "umami")` before the request. These tests exercise Umami even when the app selects PostHog.
10. In `app/auth/mobile.py`, add `"app.posthog_recipe:native_config"`, `"app.posthog_recipe:get_replay_consent"`, and `"app.posthog_recipe:set_replay_consent"` to `NATIVE_APP_OPERATIONS`. The config handler returns the current session's analytics ID. The consent handlers require a customer session.
11. Set the new migration's `down_revision` to the head recorded in step 1. Include `from app.db import posthog_models  # noqa: F401` next to the host model imports in `app/db/migrations/env.py`. Keep the existing `target_metadata`. Run `.venv/bin/python -m app.db.migrate`.
12. In `client/src/app/_layout.tsx`, import `NativePostHogBoundary` from `@/recipes/posthog/native-boundary`. Wrap the child of `SessionProvider` with `<NativePostHogBoundary>`. Keep the wrapper below the session provider.
13. Record the imported files and shared edits in `.recipes/installed.json` using the [catalog format](../../README.md#record-and-update-a-recipe). Include the lock file if the app tracks it.

## Set up the PostHog project

1. Create a dedicated project for this app and stage. Use synthetic data in the sandbox project. Keep production in a different project.
2. Open project settings. Copy the public project token that starts with `phc_`. Copy the Host value. Use `https://us.i.posthog.com` for US Cloud or `https://eu.i.posthog.com` for EU Cloud. Personal and private API keys are unnecessary.
3. In a local app, set the following sections in `config/app.toml`. For a Render service, set them in `config/render.toml`. Change the existing sections if present.

   ```toml
   [analytics]
   provider = "posthog"

   [posthog]
   project_token = "phc_replacewithyourprojecttoken"
   host = "https://us.i.posthog.com"
   replay_enabled = false
   send_person_email = false
   native_replay_enabled = false
   native_replay_consented_emails = []
   customer_replay_enabled = false
   customer_web_replay_paths = ["/home"]
   customer_native_replay_paths = []
   ```

4. Keep `TELEMETRY_ID_SECRET` in the server environment. Render generates it if missing. For local testing, put a distinct random secret in the ignored `.env`. A secret change changes the account ID sent to PostHog.
5. Restart the app and reload the browser. Sign in and update the profile time zone with `<app> me update --timezone Europe/London` or the write-enabled MCP `me_update` tool with `{"timezone": "Europe/London"}`. In PostHog, confirm `sign_in_succeeded` and `profile_updated`. Filter on `caller_kind` to see how each event reached the API.
6. Create a funnel from `sign_in_succeeded` to `profile_updated`. Use `profile_updated` for retention and feature-use reports. Customer web sign-in does not emit the Bootstrap sign-in event. Use a customer page view as the first step in a web customer funnel. [Funnels](https://posthog.com/docs/product-analytics/funnels)

Keep `send_person_email = false` by default. Enable it only for Google testers who agreed to share their verified sign-in address. The server adds the address to the PostHog person profile for a verified Google account. It skips customer and unclassified addresses. The browser config and replay omit it. Turning it off stops new sends. To remove addresses that PostHog already received, remove the email property in the project.

## Customer analytics and replay

Install customer-auth first. Record its migration head before adding the PostHog migration. In its browser branch of `app/auth/middleware.py`, publish telemetry after `customer.validate_session` returns:

```python
if request.headers.get("authorization") is None and customer.has_session(request):
    claims = await customer.validate_session(request, db)
    telemetry.publish_authenticated_actor(claims["sub"], "web", subject_kind="customer")
    return claims
```

The phone flow publishes the account kind after the host validates the native credential. The same customer gets the same analytics ID on web and phone. A separate Google account with the same email gets another ID. Selecting PostHog enables product analytics. The app respects browser privacy signals.

Keep `customer_replay_enabled = false` until the app has consent controls in its account settings. Use these routes from that screen through the host's `useSession().apiFetch`:

| Method and path | Use |
| --- | --- |
| `GET /api/analytics/posthog/replay-consent` | Read the signed-in customer's choice and its revision. The first read returns `{"allowed": false, "revision": 0}`. |
| `PUT /api/analytics/posthog/replay-consent` | Send `{"allowed": true, "revision": 0}` only after the customer agrees. Use the revision from the last read. Send `{"allowed": false}` to withdraw. |

Explain what replay captures before the customer agrees. Keep withdrawal available from the same screen. Use the API response to update the setting. If an opt-in returns `409 consent_changed`, read the current choice and ask again before sending a new opt-in. A withdrawal takes effect even if a device was about to send an older opt-in. The web write requires the host's CSRF header. The phone write requires a verified native customer credential. Agent keys and Google accounts cannot change customer replay consent. A customer can withdraw if the app switches back to Umami.

Review each exact path before adding it to `customer_web_replay_paths` or `customer_native_replay_paths`. The customer phone list starts empty. Phone recording also requires `native_replay_enabled = true`. On web, add the `posthog-replay-safe` marker to a reviewed subtree. Use only static analytics labels. Register any new web page label in the host tracker and in `browser.web.ts`. Keep sign-in, account settings, chat, payments, and contacts outside replay. Check the masks with synthetic data in a dedicated project. Use this check before enabling customer replay for live users.

Both recorders recheck customer replay permission every five seconds while they hold a grant. A phone without replay permission checks the policy every 30 seconds and when it comes to the foreground. A grant expires after 15 seconds without a fresh check. A navigation or lost browser focus ends the web recording. Reload the page to start a new browser recording. Foregrounding the phone app requires a fresh check before replay resumes. Withdrawal stops future capture. Earlier recordings follow the project's retention and deletion settings.

Upgrade from `0.2.2-preview` by copying the updated overlay, registering the model, and applying the new migration as described above. Add the two new consent handlers to the native allowlist. Keep customer replay off until the app completes the live check.

## Native replay

1. Enable Session Replay in the dedicated PostHog project. Start with a project that accepts events from test accounts.
2. Set `native_replay_enabled = true` in the active TOML file. Record each tester's affirmative consent before adding their verified address to `native_replay_consented_emails`. Use private test configuration for tester addresses. Remove an address and restart the API when consent ends. The app checks again on foreground and about every 30 seconds while active.
3. Review the screens in `native_replay_paths`. The default list is `["/home", "/dashboard", "/feed", "/market", "/pricing", "/"]`. The paths name Home and any installed themed demo pages. Paths match exactly. Review a screen and any modal or portal it opens before adding it. Keep sign-in, settings, payments, and contacts out of replay. Use `PostHogMaskView` on custom sensitive views.
4. Rebuild the two native apps. Run these commands from the app root. Use your selected simulator or emulator.

   ```sh
   pnpm --filter client ios
   pnpm --filter client android
   ```

5. Sign in as a consenting tester. Use synthetic data. Verify that the recording masks text, input values, and images on both platforms. Leave the approved screen and check that recording stops. Repeat after withdrawal and when switching accounts. Verify that screen events use the same ID as the server's `caller_kind=mobile` events.

An app visit has one recording. The recorder pauses on paths outside the allowlist. It resumes the same recording on a permitted path. A temporary system interruption also pauses replay, and the app checks consent again before resuming. Backgrounding the app or changing accounts ends the visit.

To update from `0.2.0-preview`, replace `native-analytics.ts`, `native-boundary.native.tsx`, and their two tests from the overlay. Rebuild both native apps. The existing replay settings and SDK versions still apply.

To update from `0.2.1-preview`, replace `experiment.ts` and `experiment.web.ts` to use `usePromptExperiment`. Existing screens can keep using `useItemsExperiment`. New apps add the prompt only where they need an experiment, so installation has no Home screen edit.

To update from `0.3.0-preview`, replace `native-boundary.native.tsx`. The signed-out branch no longer sets the replay grant in the effect, so the file passes `pnpm --filter client lint` (`expo lint`). The grant is still null when signed out. Behavior does not change, and the native apps need no rebuild.

Native replay captures screenshots. Custom drawing, video, and some overlays can contain content the default masks do not recognize. The recipe turns off touch coordinates, network telemetry, and logs in native replay. It also turns off push-token and notification-open capture. Verify replay on each platform with the app's actual screens. Before public distribution, add the app's own consent and withdrawal controls and update the store privacy disclosures. [Mobile replay privacy](https://posthog.com/docs/session-replay/mobile)

## Web replay and experiments

- Enable session replay in the PostHog project. Inspect the replay retention and member access. Set `replay_enabled = true` only after reviewing the landing page. Replay captures the marked public control with masked text and inputs while the tester is signed out. Visit the landing page in a new browser tab. Check the recording before collecting real traffic. Verify that sign-in, signed-in screens, network bodies, headers, console output, and URL query data are absent. [Replay privacy](https://posthog.com/docs/session-replay/privacy)
- To test an experiment, connect `usePromptExperiment(showPrompt)` from `@/recipes/posthog/experiment` to a prompt the app shows on `/home`. Pass `true` only when the prompt can appear in the signed-in web UI. Render the regular text for `control` and the alternate text for `treatment`. Render neither while the value is `pending`. The hook returns control when PostHog cannot assign a variant or the gate is off. The phone implementation always returns control. To test a different web route, update the exposure path checks and URL in `experiment.web.ts` together, then check the exposure on that route.
- The hook uses Boolean flag `items-prompt-experiment-enabled` and multivariate flag `items-prompt` with variants `control` and `treatment`. These existing flag keys and the earlier `useItemsExperiment` export still work in installed apps. For a new experiment, change the keys in `experiment.web.ts` and the PostHog project together. Use the event that represents the tested action, such as `profile_updated` for a time-zone prompt. Verify exposures and the conversion in PostHog. Keep authentication and writes independent of the flag. [Feature flags](https://posthog.com/docs/feature-flags), [experiments](https://posthog.com/docs/experiments)

Each public recording covers one screen. It stops on navigation or when the window loses focus. To record a different public screen, replace the landing pathname and its URL filter in `browser.web.ts` and `replay.web.ts`. Move the marker to that screen's public subtree. Repeat the synthetic privacy check on that route and after leaving it.

## Verify and roll back

Run `.venv/bin/python -m pytest -q tests/unit/test_posthog_recipe.py tests/unit/test_posthog_native.py`. Run `pnpm install --no-frozen-lockfile` in a fresh checkout. If it changes `pnpm-lock.yaml`, commit it with the recipe: the app's Docker build and CI run `pnpm install --frozen-lockfile`, and they stop when the lockfile does not match. Run `pnpm --filter client typecheck`, `pnpm --filter client test --runInBand`, and `pnpm --filter client export:web`. Confirm that the browser sends one page view and that a native API request uses `caller_kind=mobile` in the server event.

Use the [sandbox runbook](SANDBOX.md) for the live demo.

Set `[analytics].provider` to `umami` to return to Umami or `off` to turn both providers off. Restart the app. Reload the browser tabs for the cutover. Keep the existing Umami website ID and send URL. Each project keeps its earlier data. Keep the consent table when you only change providers. To uninstall, disable replay first. Save a backup before any database change. If the PostHog revision is the current head, downgrade to the previous revision before removing the migration file. That downgrade deletes the saved consent. If another migration follows it, add a removal migration instead of rewriting history. Remove the shared edits and recipe files. Remove the SDK when no other app code uses it.

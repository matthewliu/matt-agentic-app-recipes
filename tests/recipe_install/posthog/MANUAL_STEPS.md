# PostHog Expo install fixture

The fixture generates an Expo app from the public Bootstrap pin. It copies the recipe overlay, then applies these edits.

| Host file | Edit |
| --- | --- |
| `app/main.py` | Register the PostHog sender, event preparation, and config endpoints. |
| `app/auth/mobile.py` | Admit native credentials on PostHog config and consent handlers. |
| `app/db/migrations/env.py` | Register the consent model with Alembic. |
| `client/app.json` | Register the Expo localization plugin and turn off the iOS notification-open hook. |
| `client/package.json` | Record the pinned PostHog SDKs and the Expo dependency versions for this host. |
| `client/src/analytics/page-view.web.ts` | Try the optional PostHog sender before Umami. |
| `client/src/app/index.tsx` | Mark the public web replay area. |
| `client/src/session/provider.web.tsx` | Clear the web analytics identity at sign-out. |
| `client/src/app/_layout.tsx` | Mount the native analytics boundary inside the session provider. |
| `client/tests/analytics.test.web.ts` | Stub the PostHog path in the Umami tests. |
| `tests/unit/test_analytics_config.py` | Select Umami in its tests. |
| `config/app.toml` | Select PostHog with a blank token and native replay disabled. |

The patch records the dependency edits from the installation commands. The fixture installs those dependencies with pnpm. It runs the installed backend and client tests and exports the web app. The test code uses synthetic provider responses. The fixture sends no events or replay to a PostHog project.

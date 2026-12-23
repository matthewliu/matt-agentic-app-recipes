# PostHog sandbox run

Start on localhost. Use a dedicated PostHog project, approved testers, and synthetic data. Generate a separate Expo Universal app for this demo. Use a Bootstrap Google account for the operator checks. Install customer-auth for the customer checks. Keep customer replay disabled until the app has consent controls.

## Option 1. Run on localhost

### Prepare the app

1. Check out the public Bootstrap revision in the [recipe install pin](../../tests/recipe_install/bootstrap.toml). From the Bootstrap checkout, install the CLI and generate the test app.

   ```sh
   python3 -m venv .venv
   .venv/bin/pip install -e .
   .venv/bin/agentic-app-bootstrap create-app posthog-local --no-github --no-deploy
   cd ../posthog-local
   git init -b main
   git add -- .
   git commit -m "Generate local Expo test app"
   ```

2. Apply the [PostHog recipe](RECIPE.md) to the generated app. Install the Python dependencies and start the local database with Docker running.

   ```sh
   python3 -m venv .venv
   .venv/bin/pip install -e '.[dev]'
   test -f .env || cp .env.example .env
   docker compose up -d --wait db
   .venv/bin/posthog-local-migrate
   ```

3. Set `[auth].app_base_url` in `config/app.toml` to `http://localhost:8000`. Ask each tester to agree to share their verified email with the dedicated PostHog project. Add only testers who agree to `[auth].auth_allowed_emails`. Use a Google web OAuth client with the redirect URI `http://localhost:8000/auth/callback`. Set `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`, `SESSION_SECRET`, and `TELEMETRY_ID_SECRET` in the app's ignored `.env`. Generate separate random values for the two secrets. [Google setup](https://github.com/matthewliu/matt-agentic-app-bootstrap/blob/main/docs/google-oauth-walkthrough.md)
4. Add the [sandbox policy](#sandbox-policy) to `config/app.toml`. Leave the project token empty during app setup.
5. Export the Expo website and start FastAPI from the app directory. FastAPI serves the exported website and its API on the same origin.

   ```sh
   pnpm export:web
   .venv/bin/uvicorn app.main:app --host 127.0.0.1 --port 8000 --no-access-log
   ```

6. Open `http://localhost:8000`. Confirm Google sign-in and the protected Home page. Complete the [PostHog project setup](#set-up-the-posthog-project) before handing the app to the tester.

### Add the project settings

Set `[posthog].project_token` and `[posthog].host` in `config/app.toml`. Restart FastAPI. Open `http://localhost:8000` in a fresh browser tab and run the [demo checks](#run-the-demo).

## Option 2. Use a new Render service

This option creates a new paid service and database. Get Matthew's approval before creating them.

Generate a separate Expo Universal app and apply the recipe. Add the [sandbox policy](#sandbox-policy) to `config/render.toml`. Apply its Render Blueprint after approval. Set the Google OAuth callback to `https://<sandbox-host>/auth/callback`. Configure Google credentials. Limit the allowlist to testers who agree to share their verified email with the dedicated PostHog project. Confirm Google sign-in and the protected Home page.

Set `[posthog].project_token` and `[posthog].host` in `config/render.toml`. Deploy through the normal main-branch release process. Open the sandbox URL and run the [demo checks](#run-the-demo).

## Sandbox policy

Add these sections to the active config file. Before adding the project token, confirm that every account in the allowlist agreed to share its verified email. Keep `send_person_email = false` if that check is incomplete.

```toml
[analytics]
provider = "posthog"

[posthog]
project_token = ""
host = "https://us.i.posthog.com"
replay_enabled = true
send_person_email = true
```

## Set up the PostHog project

Complete these steps in the dedicated project.

1. Open the project's settings. Copy the public token that starts with `phc_` and its ingestion host. Use `https://us.i.posthog.com` or `https://eu.i.posthog.com` to match the project region.
2. Open **Session Replay** and enable recording. Check retention and member access. The app limits replay to its marked public control while the tester is signed out. [Replay setup](https://posthog.com/docs/session-replay/installation)
3. In **Feature Flags**, create a Boolean flag named `items-prompt-experiment-enabled`. Enable it for the sandbox testers.
4. Create a multivariate flag named `items-prompt`. Add `control` and `treatment`. Split eligible testers 50/50. [Flag setup](https://posthog.com/docs/feature-flags/creating-feature-flags)
5. In **Experiments**, create an experiment and choose **Select existing flag**. Select `items-prompt`. Use `profile_updated` as the conversion metric. Start the experiment. Keep test accounts in the results for this demo. [Experiment setup](https://posthog.com/docs/experiments/creating-an-experiment)
6. Create an activation funnel with `sign_in_succeeded` followed by `profile_updated`. [Funnels](https://posthog.com/docs/product-analytics/funnels)
7. For the rollback check, create a test website in Umami. Follow the generated app README to set `[app].umami_website_id` and, for a self-hosted collector, `[app].umami_send_url` in the active config file.

## Run the demo

1. Open the landing page in a new signed-out tab. Stay on the landing page until a replay appears. Click **Open the app** and sign in. Check that the replay shows only the public control and masks its text. Check that sign-in, signed-in pages, URL queries, and email are absent from the replay.
2. Use `posthog-local me update --timezone Europe/London` or the write-enabled MCP `me_update` tool with `{"timezone": "Europe/London"}`. Check for `profile_updated`. Check that the event has `caller_kind=cli` or `caller_kind=mcp`. Check the person profile for the sandbox email. Check that the browser config contains no email.
3. To demo the experiment, add a time-zone prompt to the signed-in Home page (`/home`). Use the [experiment hook](RECIPE.md#web-replay-and-experiments) to show different text for each variant. Use two approved test accounts. If they get the same variant, try more approved identities or set tester-specific rollout rules in PostHog. Check that each visible variant records a `$feature_flag_called` exposure.
4. After each exposure, update the time zone with the same account. Check the experiment and activation funnel for `profile_updated`. Disable the Boolean gate and reload the treatment account's page. Check that the normal prompt returns and that no new exposure appears.
5. Set `[analytics].provider` to `umami` in the active config file. Restart the app and reload the browser. With a test Umami website configured, confirm that Umami receives new events and PostHog receives none after the reload.


## Run the native demo

Use the same dedicated project and the [native replay setup](RECIPE.md#native-replay). Use an app development build on iOS and Android. Expo Go cannot record a replay.

1. Start with a test account outside `native_replay_consented_emails`. Sign in to the phone app. Check for a screen event and confirm that PostHog shows no replay for that account.
2. Record affirmative consent. Add the tester's verified address and enable `native_replay_enabled`. Restart FastAPI. Sign in again or bring the app to the foreground.
3. Spend 15 seconds on Home. Play back the recording in PostHog. Confirm that the signed-in email is masked. To check inputs or images, repeat on a reviewed screen that contains them. Use synthetic values.
4. Move to an excluded route. Sign out or background the app and check that the recording stops. Sign in with another test account. Check that the first account's recording and screen events are not attached to the second account.
5. Remove consent and restart FastAPI. Reopen the app. Check that mobile screen events continue and no new recording starts. Leave email collection off unless the test has separate consent to share the verified address.

## Verify customer replay before live use

1. Use a dedicated project and synthetic customer accounts. Verify customer product events with replay off first.
2. Give consent in the app's account settings. Verify that the browser and phone use the same analytics ID. Check a separate Google account with the same email address. It must use a separate ID.
3. Use a reviewed customer path on each enabled platform. Inspect stored recordings for text, input, images, and URL data. Confirm that excluded paths contain no frames.
4. Withdraw consent while another client records. Verify that the recording stops at the next check. Check the 15-second cutoff when the app cannot reach the API.
5. Return to an approved screen after giving consent again. Verify that the phone starts a new recording. Reload the browser to start a new web recording.
6. Disable customer replay after the check. Leave it disabled on a hosted testbed until the owner approves the recordings and the consent controls.

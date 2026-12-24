# Recipe install fixtures

These fixtures install each recipe into a freshly generated Bootstrap app and run the checks from the recipe guide. The workflow `.github/workflows/recipe-install.yml` runs standalone jobs and the recorded combined installs.

## Hosts

The pinned Bootstrap generates one Expo app in `client/` for web, iOS, and Android. The host migration head is `004`.

- Each fixture sets `hosts = ["expo"]`. A workflow job is named `RECIPE@expo`, for example `lifecycle-email@expo`.
- `host.patch` records the changes to files that Bootstrap generated.
- `[[copies]]` can put a profile's migration in `app/db/migrations/versions/`. The runner applies the migration rule to that copy.

## What a job does

1. It checks out Bootstrap at the commit in `bootstrap.toml` and installs the Bootstrap CLI.
2. It runs `agentic-app-bootstrap create-app recipe-base --no-github --no-deploy`.
3. For each prerequisite and then the recipe, it copies `recipes/<recipe>/overlay/`, applies the named copies in `install.toml`, applies the migration rule below to the overlay and copied migrations, and applies `host.patch`.
4. It runs each `[[dependencies]]` command from `install.toml`, for example the guide's `uv add`. Then it installs the Python app with `uv sync --locked --extra dev`, as the app's CI does. The app's Dockerfile also uses `--locked`. The install fails when `uv.lock` does not match `pyproject.toml`.
5. It runs each `[[verify]]` command from `install.toml`, then the host test suite and `ruff check .`. Fixtures that need Expo checks list the client checks and web export in `[[verify]]`.
6. For a recipe that ships migrations, it reads the Alembic head of the generated host before the install. It requires exactly one head before the install and one head after it. Then it runs the app migrate command, `alembic check`, a downgrade to the pre-install host head, and the migrate command again against a disposable Postgres 16 database.

The runner uses a synthetic `SESSION_SECRET` and no provider keys. It does not activate the app's virtual environment.

## Migration rule

The recipe migrations chain to Bootstrap revision `002` as shipped. The recipe guides tell the installing agent to change only the `down_revision` of the recipe's first revision when the host head is newer. The runner does the same step:

1. Before the overlay copy, it reads the host's Alembic head from the migration scripts. It requires one head.
2. If the head is not `002`, it changes only the `down_revision` of the recipe revision that names `002` to the host head. It prints the change. Later recipe revisions stay as shipped.

On the pinned Expo host the head is `004`, so `lifecycle-email@expo` proves the rule.

## How a fixture shows guide gaps

- `host.patch` holds every hand edit to a host-owned file. `MANUAL_STEPS.md` lists each edited file, the guide text that asks for it, and each gap.
- In `install.toml`, `guide` is the command as the guide writes it, and `run` is the command that the job runs. When the two differ, `gap` says why. This applies to `[[dependencies]]` and `[[verify]]`.
- `host.patch` never edits `pyproject.toml` or `uv.lock`. `create-app` writes `uv.lock` with the package versions of that day, so a patch to it does not apply later. Put the guide's `uv add` command in `[[dependencies]]`.
- `[[not_run]]` lists guide checks that the job cannot run, with the reason.
- `tests/test_recipe_install_fixtures.py` fails if a patched file is not in `MANUAL_STEPS.md`, if a changed command has no gap note, or if a recipe has neither a fixture nor a pending entry.

A passing job shows that the recorded install works. It does not show that the guide is complete. Read `MANUAL_STEPS.md` for that.

## Run one recipe locally

Use a Bootstrap checkout at the pinned commit. Run `uv sync --locked` in it to install the CLI. The runner needs uv 0.13.0 or newer, pnpm 10, and Node.js. Docker must run for the recipe check scripts.

```sh
python tests/recipe_install/run_install.py lifecycle-email@expo \
  --bootstrap ../agentic-app-bootstrap \
  --bootstrap-cli ../agentic-app-bootstrap/.venv/bin/agentic-app-bootstrap \
  --work /tmp/recipe-install \
  --database-url postgresql://postgres:postgres@127.0.0.1:5432/recipe_install
```

The runner also accepts the recipe name without `@expo`. Each run makes a new folder under `--work` and prints its path. The runner does not delete existing files.

## Update the fixtures

- **New Bootstrap commit.** Change `sha` in `bootstrap.toml`. Run every matrix entry. If a patch does not apply, install the recipe again from its guide and record a new `host.patch`.
- **Changed recipe.** Run the recipe on the pinned Expo host. If a patch does not apply, or its guide changed a host edit, record a new patch and update `MANUAL_STEPS.md`.
- **New recipe.** Add `tests/recipe_install/<recipe>/` with `install.toml` (with `hosts`), `host.patch`, and `MANUAL_STEPS.md`. Add its `RECIPE@expo` entry to the workflow matrix.
- **Record a patch.** Generate the host and commit it. Install the prerequisites, copy the overlay, apply the migration rule, and commit again. Make the hand edits, then run `git add -N . && git -c diff.suppressBlankEmpty=true diff`. The patch then holds only the hand edits, not the overlay files.
- **New recipe that cannot install yet.** Add `tests/recipe_install/<recipe>/pending.toml` with `reason` and `blocker`. Do not add the recipe to the workflow matrix. See "Pending recipes".

## Combined installs

`customer-auth-stripe@expo` installs the customer-auth and Stripe Checkout overlays into one app. It applies a single combined `host.patch`. The runner chains each recipe's first migration to the current host head. The job checks the owner and billing boundaries, the Expo client, and migration upgrade and downgrade.

`customer-auth-posthog@expo` verifies the shared account ID, customer email suppression, and consent on web and phone. It does not need a live PostHog project.

The `[components]` table in `install.toml` names the recipes in install order. Each value is the SHA-256 digest of that recipe's standalone `host.patch`. If a patch changes, reconcile the combined edits on a fresh app. Re-record the combined patch and update the digest. An overlay collision also fails the fixture.

## Pending recipes

A recipe can have a pending entry while it lacks a recorded install on the pinned host.

```toml
reason = "The frontend harness checks this recipe separately from the install matrix."
blocker = "The pinned Expo host has no recorded install fixture for this recipe."
```

- `reason` says why the pinned Bootstrap app has no recorded install. `blocker` names the missing thing. Each must have at least four words. Placeholders such as `TBD` fail.
- The catalog tests report each pending recipe as skipped, with its blocker. The other catalog checks still run.
- The workflow does not install a pending recipe. `run_install.py` stops with `SKIP <recipe>` for it.
- A recipe in the README "Recipes" table is labelled ready. A ready recipe must have a full fixture. A ready recipe cannot have a pending prerequisite.
- When the blocker is resolved, replace `pending.toml` with a full fixture and add the recipe to the workflow matrix.

## When the workflow runs

The workflow is off by default. A maintainer turns on automatic runs with the repository variable `RECIPE_INSTALL_ENABLED` set to `true`. A maintainer can also start one run with "Run workflow" (`workflow_dispatch`).

## Bootstrap source

The job fetches the public Bootstrap mirror `matthewliu/matt-agentic-app-bootstrap` at the `sha` in `bootstrap.toml` with plain `git fetch` over HTTPS. It sends no token. The job stops if `bootstrap.toml` names another repository or a SHA that is not 40 hex characters.

Pass `--database-url` for a new, empty Postgres database. The runner stops if the database already has an Alembic version, because the downgrade step drops recipe tables.

## Not covered

- Recipe combinations without a recorded combined install. An app that installs several recipes must reconcile shared edits and verify its single migration head.
- Live providers, browser sign-in, devices, simulators, and Render deploys.
- Client checks beyond those listed in each fixture.

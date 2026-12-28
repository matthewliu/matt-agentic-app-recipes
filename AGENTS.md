# Agentic App Recipes

This catalog adds opt-in features to apps created by Agentic App Bootstrap. Install recipes as app source on a reviewable branch.

This private repo has a public mirror, `matthewliu/matt-agentic-app-recipes`. `scripts/sync-public.sh` copies the tracked files on the allow list from `origin/main`. It never copies `docs/plans/`, `docs/work/`, or `scripts/`. Keep private names out of every file that the script copies: company and client names, personal paths, private hosts, and real email addresses. The script scans for them and stops the sync on a match. Run `scripts/sync-public.sh --local <public-checkout>` to check before a PR merges.

## Checks

- Run `uv run --no-project --with pytest pytest -q tests` from the catalog root.
- Run `uvx ruff check recipes tests` for Python lint.
- Apply the recipe to a test app and run the commands in its `RECIPE.md`. The catalog test checks the package layout. The installed app tests check behavior.
- CI reads Bootstrap from its public mirror. Never add secrets or cross-repo tokens to CI.

## Layout

- `recipes/*/RECIPE.md` describes compatibility, settings, tests, and rollback.
- `recipes/*/overlay/` holds source files relative to the target app root.
- `tests/` checks the catalog contract.

Keep shared app edits in recipe guides. An app may already have changed those files. Record catalog and app commits before edits so an update can identify overlapping changes.

Keep the Expo package independent of the web package. The API alone opens Postgres. Client bundles contain public settings only. Route reads through app authentication and ownership checks.

Use synthetic data and test settings in pilot apps. Keep production secrets, provider state, and device build credentials out of the catalog.

## Migrations and rollback

- A recipe changes the schema and data through Alembic migrations that the app's pre-deploy command applies. Reason: a reviewer approves each change, and git keeps it.
- Write each migration so that the earlier recipe version still works with the new schema. Add tables and nullable columns. Remove old ones only in a later release.
- In an update guide, the rollback is a deploy of the earlier application code. Keep the applied migrations. Do not make `alembic downgrade` or SQL that changes data the default rollback. Reason: a downgrade can drop tables that hold customer data, including tables from another recipe's later migration.
- Use a downgrade or SQL that changes data only in a separate procedure: a return to a version that cannot read the new data, or removal of the recipe. The procedure makes a backup first, stops the writers, and runs read-only checks that must pass. Where the downgrade can lose data, the migration has a guard that stops it. `customer-auth`'s "Return to 0.7.x" is the model.
- These rules cover operator steps on a shared database. Each migration still defines `downgrade()`. Checks on a disposable test database can downgrade.

## Sign-in rules

- Do not add a security rule that makes one sign-in method depend on another without the product owner's approval. Reason: such rules made a live test show duplicate Google buttons and blocked phone-first accounts from adding a method.
- Ask which sign-in setup the app uses before you install or change `customer-auth`. Never assume one.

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

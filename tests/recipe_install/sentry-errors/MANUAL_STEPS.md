# sentry-errors: manual install steps

The fixture copies the sentry-errors overlay to a new Expo Universal app from the public Bootstrap pin. Then it applies `host.patch`.

| File | Edit | Guide source |
| --- | --- | --- |
| `app/request_logging.py` | Import `report_request_error`. Call it as the first line of the `except Exception as exc:` branch. | Install step 5. |
| `app/main.py` | Import `with_error_reporting`. Wrap the lifespan: `lifespan=with_error_reporting(lifespan)`. | Install step 6. |
| `config/app.toml` | Add `[sentry]` with `environment = "development"`. | Install step 7. |
| `config/render.toml` | Add `[sentry]` with `environment = "production"`. | Install step 7. |
| `.env.example` | Add an empty `SENTRY_DSN=` with the guide's comment. | Install step 8. |
| `render.yaml` | Declare `SENTRY_DSN` with `sync: false` under the web service's `envVars`. | Install step 9. |

Notes:

- Install step 4 is not in `host.patch`. The fixture runs the guide's `uv add sentry-sdk==3.1.0` (`[[dependencies]]` in `install.toml`), which edits `pyproject.toml` and `uv.lock`. The runner then installs with `uv sync --locked --extra dev`. Each app writes its own `uv.lock` at create time, so a patch to it would not apply.
- Install step 10 (host guard tests) does not apply. A new Bootstrap app has neither `ALLOWED_ENV_KEYS` nor `ALL_SETTINGS`.
- The guide's Verify section also runs the full host suite. The runner runs it after the guide checks, so `install.toml` does not repeat it.
- `send_user_email` stays at its default, `false`. The recipe tests ignore the app's `[sentry]` table, so they pass with either value.
- The live check (`python -m app.error_reporting_check` with a real DSN) is in `[[not_run]]`.

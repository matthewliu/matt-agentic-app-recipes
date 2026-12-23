# ai-backend: manual install steps

The fixture copies the ai-backend overlay to a new Expo Universal app from the public Bootstrap pin. Then it applies `host.patch`.

| File | Edit |
| --- | --- |
| `app/main.py` | Include `recipe_ai.router`. |
| `config/app.toml` | Add the `[ai]` table with the fake provider and its limits. |
| `config/render.toml` | Add the same table for a hosted app. |
| `.env.example` | Add an empty `AI_API_KEY=` entry. |
| `app/auth/mobile.py` | Add `app.routes.recipe_ai:chat` to `NATIVE_APP_OPERATIONS`. |

The guide also declares `AI_API_KEY` in `render.yaml` for hosted use. This fixture uses the fake provider and does not deploy.

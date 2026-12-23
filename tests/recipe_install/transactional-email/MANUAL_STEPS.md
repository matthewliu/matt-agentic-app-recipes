# transactional-email: manual install steps

The fixture copies the transactional-email overlay to a new Expo Universal app from the public Bootstrap pin. Then it applies `host.patch`.

| File | Edit |
| --- | --- |
| `app/config.py` | Define `EmailSettings` and read the `[email]` table. |
| `config/app.toml` | Set a sample sender address. |
| `config/render.toml` | Leave the hosted sender address empty. |
| `app/services/account_notices.py` | Add the guide's account notice example. |
| `.env.example` | Add an empty `RESEND_API_KEY=` entry. |
| `render.yaml` | Declare `RESEND_API_KEY` with `sync: false`. |

The account notice example has no route. Tests use a fake sender. When you enable a real sender, use a verified From address and pass the key in the server environment.

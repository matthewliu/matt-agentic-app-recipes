# Provider compatibility evidence

The OpenRouter and LithosAI adapters share a documented Chat Completions subset. This is a documentation and mock-transport verification, not a live-provider certification. Official pages were retrieved as public text on 2026-12-14. No browser, credentials, account endpoints or inference calls were used.

| Contract | Official evidence | Prototype behavior |
| --- | --- | --- |
| OpenRouter URL and request shape | [API overview](https://openrouter.ai/docs/api/reference/overview.md) specifies `POST /api/v1/chat/completions`, messages, model and `max_tokens` | Fixed `https://openrouter.ai/api/v1/chat/completions`; sends explicit model, text messages, `max_tokens`, `stream: true` |
| OpenRouter stream | [API overview](https://openrouter.ai/docs/api/reference/overview.md) describes `choices[].delta`, normalized finish reasons and terminal usage; [streaming](https://openrouter.ai/docs/api/reference/streaming.md) describes SSE and comment frames | Ignores comments; parses text deltas and requires a supported finish reason plus `[DONE]` |
| LithosAI URL and auth | [Introduction](https://docs.lithosai.com/index.md) identifies an OpenAI-compatible API at `https://api.lithosai.cloud/v1`; [authentication](https://docs.lithosai.com/authentication.md) requires a bearer key | Fixed `/chat/completions` URL and server-side Authorization header |
| LithosAI request fields | [Official OpenAPI](https://docs.lithosai.com/openapi.yaml), `CreateChatCompletionRequest`, includes `model`, `messages`, `max_tokens` and `stream` | Uses only these fields; no sampling overrides or provider extensions |
| LithosAI stream | [Chat completion docs](https://docs.lithosai.com/api-reference/chat/create-a-chat-completion.md) and OpenAPI describe SSE `delta.content`, nullable finish reasons, final empty `choices` usage and `[DONE]` | Accepts empty choices; ignores usage and reasoning fields; accepts `stop` and `length`, rejects other non-null finish reasons |

The mock tests assert each provider's host, bearer header and exact request JSON. They exercise comments, opening role deltas, text deltas, empty usage choices, finish markers, malformed or oversized streams, provider errors and unexpected tool output. The UI consumes the app's NDJSON protocol, so provider SSE differences stay on the server.

## Differences and open checks

LithosAI's final usage chunk has empty `choices`. OpenRouter's current overview describes a terminal usage choice with an empty delta and a repeated finish reason. Both forms are accepted, but usage is not used for billing reconciliation. LithosAI also documents `reasoning_content`; the adapter drops it and bounds total bytes received. Hidden reasoning can still affect latency, token usage and billing.

LithosAI documents model-specific sampling constraints despite broader OpenAPI bounds. Its schema exposes both `max_tokens` and `max_completion_tokens`. This prototype sends `max_tokens`, which both providers document. The selected model must still be checked for parameter support, context size, output accounting and finish behavior. No model ID from the docs is selected as a product default.

LithosAI keys share organization credits and rate limits. Its chat docs distinguish retryable failures and provider delay headers. This prototype makes one upstream attempt per accepted request, forwards no upstream error body, and performs no automatic retries. UI retry is a new request with a new quota reservation. It does not implement provider-specific retry delays or idempotency.

The prototype does not send OpenRouter-only routing/privacy fields to LithosAI. Model availability, pricing, actual cancellation, provider retention, content-policy behavior and a hard spending ceiling remain unverified. Enabling a live provider requires product decisions and a separately authorized validation pass. No external history storage, model tools, Responses API, multimodal content or agent integration is included.

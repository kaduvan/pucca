# Sarvam API contracts

Paste verified details from official Sarvam documentation into each section before implementing the integration. Include the source link and verification date.

## `saaras:v4`

- Official documentation and API URL — TODO
- HTTP method and authentication headers — TODO
- Request payload and required fields — TODO
- Audio and image limits (formats, size, duration, dimensions, or verified N/A) — TODO
- Success and error response shapes — TODO

## `sarvam-105b`

- Verified 28 Dec 2026 against the [Chat Completion V2 reference](https://docs.sarvam.ai/api-reference/chat/chat-completions-v2), [Sarvam-105B model guide](https://docs.sarvam.ai/api/token-factory/models/sarvam-105b), and [authentication reference](https://docs.sarvam.ai/api-reference/authentication).
- Endpoint — `POST https://api.sarvam.ai/v2/chat/completions`. Send `api-subscription-key` and `Content-Type: application/json`.
- Required request fields — `model: "sarvam-105b"` and `messages`, a nonempty array of chat messages with `role` and `content`. Pucca sends text-only system and user messages with `stream: false`, `temperature: 0.1`, an explicit `max_tokens` budget, and `reasoning_effort: "low"` for latency. Extraction requests include `response_format: { "type": "json_object" }`. [JSON mode guide](https://docs.sarvam.ai/api/token-factory/chat-completions#json-mode-with-json_object)
- Limits — 128K-token context for this model. Output token budgets include reasoning tokens. Audio and image limits are N/A for Pucca's text-only requests.
- Success — a `chat.completion` object with `id`, `created`, `model`, `choices`, and optional `usage`. Read the reply from `choices[0].message.content`. A choice also includes `index` and `finish_reason`. Reasoning, when returned, is separate from the visible reply.
- Errors — the reference documents HTTP 400, 401, 402, 403, 404, 413, 429, 502, and 503. The authentication guide documents an error body with `error.code`, `error.message`, and `error.request_id` for invalid keys. Pucca maps upstream failures by HTTP status without forwarding provider error bodies.

## `bulbul:v4-flash`

- Official documentation and API URL — TODO
- HTTP method and authentication headers — TODO
- Request payload and required fields — TODO
- Audio and image limits (formats, size, duration, dimensions, or verified N/A) — TODO
- Success and error response shapes — TODO

## `sarvam-vision-v1`

- Official documentation and API URL — TODO
- HTTP method and authentication headers — TODO
- Request payload and required fields — TODO
- Audio and image limits (formats, size, duration, dimensions, or verified N/A) — TODO
- Success and error response shapes — TODO

## `mayura:v1`

- Official documentation and API URL — TODO
- HTTP method and authentication headers — TODO
- Request payload and required fields — TODO
- Audio and image limits (formats, size, duration, dimensions, or verified N/A) — TODO
- Success and error response shapes — TODO

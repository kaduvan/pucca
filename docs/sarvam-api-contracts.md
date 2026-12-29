# Sarvam API contracts

Paste verified details from official Sarvam documentation into each section before implementing the integration. Include the source link and verification date.

## `saaras:v4`

- Verified 28 Dec 2026 against the [REST reference](https://docs.sarvam.ai/api-reference/speech-to-text/transcribe), [REST guide](https://docs.sarvam.ai/api/api-guides-tutorials/speech-to-text/rest-api), and [format list](https://docs.sarvam.ai/api/api-guides-tutorials/speech-to-text/overview#supported-audio-formats).
- Endpoint — `POST https://api.sarvam.ai/speech-to-text`, authenticated with `api-subscription-key`.
- Multipart fields — required `file` audio part, plus Pucca's `model=saaras:v4`, `mode=codemix`, and `language_code=unknown` for automatic detection. Pucca maps an optional `language_hint` to a supported `language_code`. Codemix writes Indic words in native script and English words in Latin script.
- Limits — Sarvam documents up to 30 seconds per synchronous request. Pucca limits files to 4 MB and stops the browser recorder at 29 seconds to leave a timing margin. Pucca accepts WebM, MP4/M4A, WAV, OGG, and MPEG/MP3 MIME types and their common aliases. Images are N/A.
- Success — `transcript`, nullable `language_code`, and `request_id`. Sarvam can return `language_probability` for automatic detection. Pucca exposes the transcript, nullable detected language, and elapsed milliseconds.
- Errors — Sarvam documents `error.message`, `error.code`, and `error.request_id`, with some invalid model requests using a `detail` field. Pucca maps failures to local codes and omits provider response bodies.

## `sarvam-105b`

- Verified 28 Dec 2026 against the [Chat Completion V2 reference](https://docs.sarvam.ai/api-reference/chat/chat-completions-v2), [Sarvam-105B model guide](https://docs.sarvam.ai/api/token-factory/models/sarvam-105b), and [authentication reference](https://docs.sarvam.ai/api-reference/authentication).
- Endpoint — `POST https://api.sarvam.ai/v2/chat/completions`. Send `api-subscription-key` and `Content-Type: application/json`.
- Required request fields — `model: "sarvam-105b"` and `messages`, a nonempty array of chat messages with `role` and `content`. Pucca sends text-only system and user messages with `stream: false`, `temperature: 0.1`, an explicit `max_tokens` budget, and `reasoning_effort: null` to disable thinking for latency. Extraction starts with strict `json_schema` structured outputs. Its repair attempt and the brief use `json_object` mode. [Structured outputs guide](https://docs.sarvam.ai/api/token-factory/chat-completions#structured-outputs-json)
- Limits — 128K-token context for this model. Output token budgets include reasoning tokens. Audio and image limits are N/A for Pucca's text-only requests.
- Success — a `chat.completion` object with `id`, `created`, `model`, `choices`, and optional `usage`. Read the reply from `choices[0].message.content`. A choice also includes `index` and `finish_reason`. Reasoning, when returned, is separate from the visible reply.
- Errors — the reference documents HTTP 400, 401, 402, 403, 404, 413, 429, 502, and 503. The authentication guide documents an error body with `error.code`, `error.message`, and `error.request_id` for invalid keys. Pucca maps upstream failures by HTTP status without forwarding provider error bodies.

## `bulbul:v4-flash`

- Verified on 28 Dec 2026 against the [Text to Speech REST reference](https://docs.sarvam.ai/api-reference/text-to-speech/convert), [REST guide](https://docs.sarvam.ai/api/api-guides-tutorials/text-to-speech/rest-api), and [language guide](https://docs.sarvam.ai/api/api-guides-tutorials/text-to-speech/how-to/set-the-language).
- Endpoint — `POST https://api.sarvam.ai/text-to-speech`. Send `api-subscription-key` and `Content-Type: application/json`.
- Required payload — `text` and `language_code`. The REST field is `language_code`. Pucca sets `model: "bulbul:v4-flash"`, `speaker: "shubh_enhi_ads"`, and `output_audio_codec: "mp3"`. English uses `en-IN`, Tamil and Tanglish use `ta-IN`, and Hinglish uses `hi-IN`. Sarvam supports code-mixing and recommends native script for Indic words.
- Limits — the REST input limit is 2,500 characters. Pucca trims normalized text to 2,400 characters. Audio and images are N/A as inputs.
- Success — JSON with `request_id` and `audios`, an array of base64 strings in the requested codec. Pucca decodes the first MP3 and serves it as `audio/mpeg`.
- Errors — Sarvam documents an `error` object with `message`, `code`, and `request_id`. Pucca returns its own error codes and omits upstream error bodies.

## `sarvam-vision-v1`

- Verified 28 Dec 2026 against the [Document AI Parse reference](https://docs.sarvam.ai/api-reference/doc-ai/job/parse), [limits](https://docs.sarvam.ai/doc-ai/api/document-intelligence/languages-formats-limits), and [Parse response guide](https://docs.sarvam.ai/doc-ai/parse/response-format).
- Submit with `POST https://api.sarvam.ai/doc-ai/v1/job/parse` and the `api-subscription-key` header. Send multipart `file`, `model=sarvam-vision-v1`, `output_format=json`, and a document `language` hint. Pucca uses `en-IN` for the sample and offers Sarvam's default `indic` for other notices.
- Vision Parse accepts PDF, PNG, JPEG, and flat ZIP archives of JPEG/PNG pages. Direct multipart submissions are capped at about 100 MiB in total upstream. Pucca uses a one-page image flow with a 15 MB original limit, 1,600-pixel longest side, and 4 MB prepared upload limit. For PDFs, upload a photo or screenshot of page 1.
- The submission returns `job_id`, `status`, and `run_id`. Poll `GET /doc-ai/v1/job/{job_id}/status` and then fetch `GET /doc-ai/v1/job/{job_id}/results` when complete or partially complete. Authenticate both requests with the same header.
- JSON results expose `documents[].pages[].blocks[]` with `text`, `layout_tag`, and `reading_order`. Pucca joins readable blocks in page and reading order. A failed or rejected job, empty result, or HTTP error returns a local error code without exposing the provider body.

## `mayura:v1`

- Verified 29 Dec 2026 against the [Translate Text reference](https://docs.sarvam.ai/api-reference/text/translate-text) and [Mayura model guide](https://docs.sarvam.ai/api/api-guides-tutorials/models/mayura).
- Send `POST https://api.sarvam.ai/translate` with `api-subscription-key` and `Content-Type: application/json`.
- Required JSON fields are `input`, `source_language_code`, and `target_language_code`. Pucca sets `model: "mayura:v1"` and `mode: "classic-colloquial"`. The other Mayura modes are `formal`, `modern-colloquial`, and `code-mixed`.
- The input limit is 1,000 characters. Language codes are `bn-IN`, `en-IN`, `gu-IN`, `hi-IN`, `kn-IN`, `ml-IN`, `mr-IN`, `od-IN`, `pa-IN`, `ta-IN`, and `te-IN`; `auto` is allowed for the source only. Audio and images are N/A.
- The JSON response includes `translated_text`, `source_language_code`, and `request_id`. Sarvam errors use an `error` object. Pucca surfaces its own errors and returns `UNSUPPORTED_LANG` for unsupported codes or reported language pairs.

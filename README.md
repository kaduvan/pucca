# Pucca

**Sonnaachu. Seidhaachu.**

Household tasks get procrastinated because of ambiguous ownership. Pucca aims to turn a spoken request into a reminder with a clear owner and a confirmed handoff.

Sarvam Hackathon · Primary track **Stop Procrastinating** · Fallback track **Open Initiative**

- [Live Demo](#) — link pending
- [Video](#) — link pending

## Local setup

1. Install Node.js 22 or newer and npm.
2. Run `npm ci`.
3. Copy `.env.example` to `.env.local`. The scaffold runs with the example values. Keep any API key in your local environment.
4. Run `npm run dev` and open [localhost:3000](http://localhost:3000).
5. Run `npm test` for tests, `npm run lint` for linting, and `npm run build` for a production build.

The `GET /api/health` route returns the app status and an ISO 8601 timestamp in Asia/Kolkata.

## Disclosures

- AI coding tools — Codex assisted with the scaffold, data model, routing, local persistence, three-screen UI, and tests. Update this disclosure with any additional tools and their roles before submission.
- Simulated or draft-only integrations — typed and preset sample dumps route locally. Microphone, notice upload, brief audio, and message drafts are placeholders. The [Sarvam API contract stub](docs/sarvam-api-contracts.md) awaits verification.

**Reminders only — no medical advice.**

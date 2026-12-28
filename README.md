# Pucca

**All in All Alagu Rajah**

Household tasks get procrastinated because of ambiguous ownership. Pucca aims to turn a spoken request into a reminder with a clear owner and a confirmed handoff.

Sarvam Hackathon · Primary track **Stop Procrastinating** · Fallback track **Open Initiative**

- [Live Demo](#) — link pending
- [Video](#) — link pending

## Local setup

1. Install Node.js 22 or newer and npm.
2. Run `npm ci`.
3. Copy `.env.example` to `.env.local` and set `SARVAM_API_KEY` to enable typed and voice routing and generated briefs. Keep the key in your local environment.
4. Run `npm run dev` and open [localhost:3000](http://localhost:3000).
5. Run `npm test` for tests, `npm run lint` for linting, and `npm run build` for a production build.

The `GET /api/health` route returns the app status and an ISO 8601 timestamp in Asia/Kolkata.

## Disclosures

- AI coding tools — Codex assisted with the scaffold, data model, routing, local persistence, UI, Sarvam integration, and tests. Update this disclosure with any additional tools and their roles before submission.
- Simulated or draft-only integrations — preset sample dumps route locally. Notice upload, audio playback, and message drafts are placeholders. The microphone sends short clips to `saaras:v4` for a transcript you can edit before routing. Typed and reviewed voice dumps and the brief endpoint use `sarvam-105b`. Briefs fall back to a local template when the provider is unavailable. See the [Sarvam API contracts](docs/sarvam-api-contracts.md).

**Reminders only — no medical advice.**

# Pucca — All in all Alagu Rajah

Every Indian home forces one person to be the 'All in all Alagu Rajah' — remembering the cook, maid advances, school fees, and Paati's medicine. Pucca takes that mental load off one person and turns 'I told you' into 'It's done.'

Household tasks get procrastinated because of ambiguous ownership. Everyone hears the request, and nobody knows who’s taking it.

Pucca assigns the work, asks the owner to confirm, and brings open or repeatedly deferred tasks into the Evening Brief.

Sarvam Hackathon · Primary track **Stop Procrastinating** · Fallback track **Open Initiative**

- [Open the live Pucca app](https://pucca.premkumar-85d.workers.dev/)
- [Watch the 60-second demo](https://pucca.premkumar-85d.workers.dev/demo/)

## 60-Second Judge Walkthrough

1. On **Today**, click **Play demo** to route the Tanglish sample. Setup is available after the first review. Choose **Try your own task** to continue, **All saved tasks** for the full board, or **Demo options** for the Hinglish sample.
2. On the plumber card, open **Task options → Reassign owner** and pick **Arun**. Use **History** in the same menu to see who made the change.
3. Click **New task or demo → Enter my own → Scan notice → Try Sample School Notice**. Edit the OCR if needed, then click **Review routed items**, select one item, and confirm.
4. Open **Evening brief and household tools**, simulate the 5:30 PM nudge, and mark the task done. Pick **தமிழ்** under **Profiles & language**, then select **Play Evening Brief** or **Copy Daily Family Summary**.
5. Open **Money**. Compare the ₹2,000 maid advance, ₹500 school fee due, and ₹2,500 plumber price cap from the sample. The cap is a spending limit and is excluded from Spent and Due.

## Five Sarvam products

| Product | Role in Pucca | Why it matters |
| --- | --- | --- |
| `saaras:v4` | Transcribes code-mixed microphone input and optionally recorded demo clips. | Family members can speak Tanglish or Hinglish naturally and correct the transcript before routing. |
| `sarvam-105b` | Splits dumps and OCR text into proposed actions, and writes the Evening Brief. | One unstructured request can become several reviewable tasks. Household rules and validation determine the final routing. |
| `bulbul:v4-flash` | Speaks routing replies, simulated reminders, and the Evening Brief. | Audio gives the household an audible close. Cards appear while speech is prepared. |
| `sarvam-vision-v1` | Reads school and society notice photos. | Editable OCR and item review let someone catch an incorrect date or amount before adding tasks. |
| `mayura:v1` | Translates briefs, inbox summaries, and editable stakeholder drafts. | Family members can review tasks in a language they prefer. |

Separate transliteration and language-detection calls were left out of the routing path to avoid additional round trips. Saaras handles code-mixed transcription, and translation runs when the chosen view needs it.

## Architecture

1. Typed text and sample transcripts go directly to extraction. Mic recordings go through Saaras. Notice photos are compressed in the browser and sent to Vision for editable OCR.
2. The server validates the input and the model’s proposed actions. Deterministic household rules resolve ownership and flag ambiguous actions for confirmation.
3. Today, My Inbox, and Money share browser-local state. Changes are recorded in an audit trail. Notice candidates enter the board after review.
4. Bulbul audio is requested after cards appear. Mayura translates on demand. The app labels cached sample results and fallback briefs.
5. If live extraction cannot interpret a typed or spoken request, Pucca can suggest draft tasks using household rules. Check owners and details before confirming. Draft payment amounts stay out of the ledger until entered.

### Adaptive Household Memory

- Pucca logs explicit confirmations and corrections in this browser. First-pass fit measures reviewed fields in the latest 200 feedback events.
- Corrections can change future routing for matching tasks. Explicit names and money or health confirmation checks still apply. Forget a rule or clear memory under **Rules**.
- Extraction sends up to eight sanitized preferences to Sarvam 105B as request context. The model is not fine-tuned, and no feedback log or amounts are sent as learning context.

## Honesty and safety disclosures

- OpenAI Codex assisted with scaffolding, implementation, tests, and documentation.
- Demo video narration is generated using Sarvam Bulbul v4 Flash.
- Nudges are simulated. External messages are editable drafts for copying. Pucca does not send WhatsApp messages, push notifications, or SMS, place calls, or make payments.
- Reminders only — no medical advice. Speech uses preset synthetic voices. Pucca does not clone voices.
- Samples call live Sarvam services by default and show a cached fallback badge if an eligible failure triggers canned results. The judge timing view is available at `/?debug=1`.

## Local setup and deployment

Mobile-first installable web app (works on phone browsers and Add to Home Screen; no native store app or offline sync in MVP).

1. Use Node.js 22 or newer and run `npm ci`.
2. Copy `.env.example` to `.env.local`, then set `SARVAM_API_KEY` there. Pucca is hosted on Cloudflare Workers. For deployment, add the key as a Worker secret and set `NEXT_PUBLIC_APP_URL` to the public HTTPS origin at build time so share cards resolve correctly.
3. Run `npm run dev` and open [localhost:3000](http://localhost:3000).
4. Run `npm test`, `npx tsc --noEmit`, `npm run lint`, and `npm run build` before publishing. Check `GET /api/health` after deployment for a status response with an IST timestamp.

See the [sample recording filenames](public/samples/README.md) and [Sarvam API contracts](docs/sarvam-api-contracts.md).

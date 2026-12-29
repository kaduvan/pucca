# Pucca submission pack

[Live Pucca app](https://pucca.premkumar-85d.workers.dev/)

[60-second demo video](https://pucca.premkumar-85d.workers.dev/demo/)

## GitHub Repo About

Pucca — All in all Alagu Rajah · From "I told you" to confirmed. Route household tasks by voice, confirm ownership, and close the loop.

Suggested repo topics — `sarvam-ai`, `indian-languages`, `tanglish`, `voice-ai`, `nextjs`, `hackathon`.

## Judge handoff

- Start with **Live Pucca app → Play demo**. The sample shows the product without account setup, a microphone, or a family profile.
- Show the result that matters for **Stop Procrastinating**. Reassign the plumber to Arun, enter a new plumber task, and point to the learned owner. Close a task from the simulated nudge to finish the loop.
- Rehearse in a private browser on mobile with sound muted. The board should tell the story on its own, and the video provides a separate walkthrough. Keep any cached-fallback label visible.

## Draft progress post

- We used five Sarvam products and kept translation and speech off the card-rendering path so the household sees assignments first.
- We let the model split a messy dump into proposed actions, then validate each action and apply configurable household rules. The cards explain the assignment and flag ambiguous requests.
- We separated paid advances, upcoming dues, spending caps, and udhaar. A plumber’s spending limit never inflates the Spent or Due totals.
- We select a browser-supported recording format and use matching upload filenames, including M4A for MP4 audio. The Bulbul reply loads in the background and offers a tap when autoplay is blocked.
- We compress notice photos on the device, show the OCR text for corrections, and let people select which tasks to add.

## Draft API ergonomics feedback

- **Saaras** — The browser may include codec parameters in the upload MIME type. Pucca normalizes the media type and preserves the matching filename extension. Add browser recording examples for this case. Reproduction clip and request ID: [pending].
- **Sarvam 105B** — The app handles incomplete or unusable output by validating the response and making a bounded repair attempt. Example response and request ID: [pending].
- **Bulbul and Mayura** — Pucca caches repeated requests in process and exposes cache status. Capture a cold request and a repeat request under the same conditions before quoting latency.
- **Vision** — The Parse flow returns a job ID, and Pucca polls for completion before reading the output. An end-to-end example showing job completion and output download would help integration. Sample job timings: [pending].

## 60-second demo video shot list

| Time | Show |
| --- | --- |
| 0–12 s | Click **Play Tanglish Dump** on Today. Show the transcript, labeled pipeline result, owner chips, and Bulbul reply. If a live microphone insert is available, show the Saaras transcript. |
| 12–21 s | Reassign the plumber to Arun. Capture the owner-change pill, load balance, and History entry. |
| 21–36 s | Scan the sample school notice, correct an OCR field if needed, then review, select, and add an item. |
| 36–50 s | Simulate the 5:30 PM nudge and tap **Mark Done**. Switch to Tamil and play the brief to show the Mayura-to-Bulbul handoff. |
| 50–60 s | Show the maid advance, fee due, and separate plumber cap on Money. End on the completed Judge Strip on Today. |

Keep the real result labels on screen. If narration is recorded separately, identify it as narration.

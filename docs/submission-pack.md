# Pucca submission pack

[Live Pucca app](https://pucca.premkumar-85d.workers.dev/)

[60-second demo video](https://pucca.premkumar-85d.workers.dev/demo/)

[Public GitHub repository](https://github.com/kaduvan/pucca)

## Final submission copy

**Project** Pucca · **Track** Stop Procrastinating

Household tasks get delayed when everyone hears the request and nobody owns it. Pucca turns a Tanglish or Hinglish voice note, typed request, or school notice into a board with a clear owner for each task. Family members can confirm a handoff or correct it, and Pucca remembers explicit corrections in this browser. The Evening Brief brings unfinished work back into view and gives the family a way to close the loop.

## GitHub Repo About

Pucca — All in all Alagu Rajah · From "I told you" to done. Route household tasks by voice, confirm ownership, and close the loop.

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

- **Saaras** — Browser recordings can include codec parameters in the upload MIME type. Pucca normalizes the type and preserves the filename extension. In a live check, an `audio/mp4` M4A clip produced a transcript containing “plumber” in 836 ms. A browser recording example with MIME and filename pairs would help.
- **Sarvam 105B** — A live typed request produced “Buy groceries” for Amma and “Book electrician” for Appa without invoking local suggestions. The route reported 1,306 ms. Pucca request ID `8ac1f20b-ec51-4bcd-9182-ebacd32552ef`. Examples of incomplete structured responses and repair requests would help.
- **Bulbul and Mayura** — Pucca’s in-process cache returned `MISS → HIT` on both repeated requests. One public-endpoint check took 2,253 → 239 ms for Bulbul and 970 → 299 ms for Mayura. These timings describe this run on Pucca and its cache.
- **Vision** — The live Parse flow extracted “Science project” from the bundled school notice in 2,951 ms, including Pucca’s polling. An example showing job creation, polling, and output download would help.

## 60-second demo video shot list

| Time | Show |
| --- | --- |
| 0–8 s | Open on the current Today screen and “Amma can’t remember everything.” |
| 8–21 s | Click **Play demo** and show the five routed cards, owners, and separate plumber spending cap. |
| 21–34 s | Show the editable Saaras transcript, reassign the plumber to Arun, and show the next plumber task using the learned rule. |
| 34–44 s | Show the school notice OCR and review, a carried task, and the maid’s net salary in Money. |
| 44–54 s | Show the simulated nudge, let Pucca’s Tamil brief play, and mark a task done. |
| 54–60 s | Close with “From ‘I told you’ to done.” |

Keep the real result labels on screen. If narration is recorded separately, identify it as narration.

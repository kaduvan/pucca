# Pucca sample clips

Record the two dumps using the exact transcripts in [lib/samples.ts](../../lib/samples.ts). Export them as MP3 files and drop them into this directory with these names.

- `tanglish-dump.mp3`
- `hinglish-dump.mp3`

Keep each recording under 30 seconds and 4 MB if you want to use the optional transcription toggle. The app uses the supplied transcript for live extraction when a recording is absent.

To add optional prerecorded Bulbul fallback replies, export the matching `spoken_reply` from the same sample definitions as WAV files.

- `tanglish-reply.wav`
- `hinglish-reply.wav`

The WAV files are used only for cached sample replies when live voice is unavailable. The live pipeline runs by default.

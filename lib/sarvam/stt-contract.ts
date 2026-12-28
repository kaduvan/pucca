export const maxAudioBytes = 4_000_000;
export const maxRecordingMs = 29_000;
export const minRecordingMs = 800;

const extensions: Record<string, string> = {
  "audio/webm": "webm", "video/webm": "webm",
  "audio/mp4": "m4a", "audio/m4a": "m4a", "audio/x-m4a": "m4a", "video/mp4": "mp4",
  "audio/wav": "wav", "audio/x-wav": "wav", "audio/wave": "wav",
  "audio/ogg": "ogg", "application/ogg": "ogg", "audio/mpeg": "mp3", "audio/mp3": "mp3",
};

export function audioExtension(mime: string): string | undefined {
  return extensions[mime.split(";", 1)[0].trim().toLowerCase()];
}

export type SttResult = { transcript: string; language_detected: string | null; stt_ms: number };

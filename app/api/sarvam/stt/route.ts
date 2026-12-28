import { z } from "zod";
import { audioExtension, maxAudioBytes, type SttResult } from "@/lib/sarvam/stt-contract";

export const maxDuration = 30;
export const runtime = "nodejs";

const languages = z.enum([
  "unknown", "hi-IN", "bn-IN", "kn-IN", "ml-IN", "mr-IN", "od-IN", "pa-IN", "ta-IN", "te-IN",
  "en-IN", "gu-IN", "as-IN", "ur-IN", "ne-IN", "kok-IN", "ks-IN", "sd-IN", "sa-IN", "sat-IN",
  "mni-IN", "brx-IN", "mai-IN", "doi-IN",
]);
const providerResponse = z.object({ transcript: z.string(), language_code: z.string().nullish() });
const providerError = z.object({ error: z.object({ message: z.string() }) });
const emptyMessage = "Didn't catch that clearly — try again or type below.";

function failure(code: "EMPTY_AUDIO" | "UNSUPPORTED_FORMAT" | "TOO_LARGE" | "TIMEOUT" | "UPSTREAM_ERROR", message: string, status: number) {
  return Response.json({ error: { code, message } }, { status });
}

export async function POST(request: Request) {
  if (Number(request.headers.get("content-length")) > maxAudioBytes + 32_768) {
    return failure("TOO_LARGE", "Record a shorter clip. Audio uploads are limited to 4 MB.", 413);
  }
  const form = await request.formData().catch(() => null);
  if (!form) return failure("UNSUPPORTED_FORMAT", "Send the audio as a multipart form.", 400);
  const audio = form.get("audio");
  if (!(audio instanceof File) || audio.size === 0) {
    return failure("EMPTY_AUDIO", "No audio was recorded. Try again or type below.", 400);
  }
  if (audio.size > maxAudioBytes) return failure("TOO_LARGE", "Record a shorter clip. Audio uploads are limited to 4 MB.", 413);
  const extension = audioExtension(audio.type);
  if (!extension) return failure("UNSUPPORTED_FORMAT", "This audio format is unsupported. Try WebM, M4A, WAV, OGG, or MP3.", 415);
  const hint = languages.safeParse(form.get("language_hint") ?? "unknown");
  if (!hint.success) return failure("UNSUPPORTED_FORMAT", "Use a supported Saaras language code or omit the hint.", 400);

  const key = process.env.SARVAM_API_KEY?.trim();
  if (!key) return failure("UPSTREAM_ERROR", "Voice transcription is unavailable. Set SARVAM_API_KEY on the server.", 500);

  const upstream = new FormData();
  const contentType = audio.type.split(";", 1)[0].trim().toLowerCase();
  upstream.set("file", audio.slice(0, audio.size, contentType), `recording.${extension}`);
  upstream.set("model", "saaras:v4");
  upstream.set("mode", "codemix");
  upstream.set("language_code", hint.data);
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 20_000);
  const started = performance.now();
  try {
    const response = await fetch("https://api.sarvam.ai/speech-to-text", {
      method: "POST", headers: { "api-subscription-key": key }, body: upstream,
      signal: AbortSignal.any([controller.signal, request.signal]), cache: "no-store",
    });
    const body: unknown = await response.json().catch(() => null);
    if (controller.signal.aborted) return failure("TIMEOUT", "Transcription took too long. Try again or type below.", 504);
    if (!response.ok) {
      const error = providerError.safeParse(body);
      const message = error.success ? error.data.error.message : "";
      if (response.status === 413 || (response.status === 400 && /duration exceeds/i.test(message))) {
        return failure("TOO_LARGE", "Saaras accepts clips up to 30 seconds. Try a shorter recording.", 413);
      }
      if (response.status === 400 && /invalid file type|failed to read the file/i.test(message)) {
        return failure("UNSUPPORTED_FORMAT", "Saaras could not read this recording. Try again or type below.", 415);
      }
      return failure("UPSTREAM_ERROR", "Saaras could not transcribe the clip. Try again or type below.", 502);
    }
    const result = providerResponse.safeParse(body);
    if (!result.success) return failure("UPSTREAM_ERROR", "Saaras sent an unexpected response. Try again or type below.", 502);
    if (!result.data.transcript.trim()) return failure("EMPTY_AUDIO", emptyMessage, 422);
    return Response.json({
      transcript: result.data.transcript, language_detected: result.data.language_code ?? null,
      stt_ms: Math.round(performance.now() - started),
    } satisfies SttResult);
  } catch {
    return controller.signal.aborted
      ? failure("TIMEOUT", "Transcription took too long. Try again or type below.", 504)
      : failure("UPSTREAM_ERROR", "Could not reach Saaras. Try again or type below.", 502);
  } finally {
    clearTimeout(timer);
  }
}

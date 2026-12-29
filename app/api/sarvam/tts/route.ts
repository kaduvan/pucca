import { readJson } from "@/lib/sarvam/request-body";
import { createHash } from "node:crypto";
import { z } from "zod";
import { briefLanguageSchema } from "@/lib/sarvam/contracts";
import { maxSpeechInput, normalizeSpeechText, speechLanguageCode } from "@/lib/sarvam/speech-text";

export const runtime = "nodejs";
export const maxDuration = 25;

const speaker = "shubh_enhi_ads";
const maxBytes = 12 * 1024 * 1024;
const maxEntries = 40;
const cache = new Map<string, Uint8Array<ArrayBuffer>>();
const pending = new Map<string, Promise<Uint8Array<ArrayBuffer>>>();
let bytesInCache = 0;

const requestSchema = z.strictObject({
  text: z.string().trim().min(1).max(maxSpeechInput),
  language: briefLanguageSchema,
});
const upstreamSchema = z.object({ audios: z.array(z.base64()).min(1) });

class TtsFailure extends Error {
  constructor(readonly code: "TIMEOUT" | "UPSTREAM_ERROR" | "RATE_LIMIT", readonly status: number) {
    super(code);
  }
}

function remember(key: string, audio: Uint8Array<ArrayBuffer>) {
  if (audio.byteLength > maxBytes) return;
  while (cache.size >= maxEntries || bytesInCache + audio.byteLength > maxBytes) {
    const oldest = cache.entries().next().value;
    if (!oldest) break;
    cache.delete(oldest[0]);
    bytesInCache -= oldest[1].byteLength;
  }
  cache.set(key, audio);
  bytesInCache += audio.byteLength;
}

async function synthesize(key: string, text: string, languageCode: string) {
  const signal = AbortSignal.timeout(15_000);
  try {
    const response = await fetch("https://api.sarvam.ai/text-to-speech", {
      method: "POST",
      headers: { "api-subscription-key": key, "Content-Type": "application/json" },
      redirect: "error",
      cache: "no-store", signal,
      body: JSON.stringify({
        text, model: "bulbul:v4-flash", speaker, language_code: languageCode, output_audio_codec: "mp3",
      }),
    });
    if (response.status === 429) throw new TtsFailure("RATE_LIMIT", 429);
    if (!response.ok) throw new TtsFailure("UPSTREAM_ERROR", 502);
    const parsed = upstreamSchema.parse(await response.json());
    const audio = Uint8Array.from(Buffer.from(parsed.audios[0], "base64"));
    if (!audio.byteLength) throw new TtsFailure("UPSTREAM_ERROR", 502);
    return audio;
  } catch (error) {
    if (signal.aborted) throw new TtsFailure("TIMEOUT", 504);
    if (error instanceof TtsFailure) throw error;
    throw new TtsFailure("UPSTREAM_ERROR", 502);
  }
}

function failure(code: string, message: string, status: number) {
  return Response.json({ error: { code, message } }, { status });
}

export async function POST(request: Request) {
  const start = performance.now();
  const body = await readJson(request, 32_768);
  if (body.error) return body.error;
  const input = requestSchema.safeParse(body.data);
  if (!input.success) return failure("INVALID_INPUT", "Enter text and choose a supported language.", 400);
  const { language, text } = input.data;
  const normalizedText = normalizeSpeechText(text, language);
  if (!normalizedText || !/[\p{L}\p{N}]/u.test(normalizedText)) {
    return failure("INVALID_INPUT", "Enter some words for Pucca to read.", 400);
  }
  const key = process.env.SARVAM_API_KEY?.trim();
  if (!key) return failure("UPSTREAM_ERROR", "Voice is unavailable because Sarvam is not configured.", 500);
  const hash = createHash("sha256").update(JSON.stringify({ normalizedText, language, speaker })).digest("hex");
  const cached = cache.get(hash);
  function audioResponse(audio: Uint8Array<ArrayBuffer>, hit: boolean) {
    return new Response(audio, {
      headers: {
        "Content-Type": "audio/mpeg", "Cache-Control": "private, no-store",
        "X-Cache": hit ? "HIT" : "MISS", "X-Latency-Ms": String(Math.round(performance.now() - start)),
      },
    });
  }

  if (cached) {
    cache.delete(hash);
    cache.set(hash, cached);
    return audioResponse(cached, true);
  }

  try {
    const existing = pending.get(hash);
    if (existing) return audioResponse(await existing, true);
    if (pending.size >= 16) throw new TtsFailure("RATE_LIMIT", 429);
    const work = synthesize(key, normalizedText, speechLanguageCode[language]).then((audio) => {
      remember(hash, audio);
      return audio;
    }).finally(() => pending.delete(hash));
    pending.set(hash, work);
    return audioResponse(await work, false);
  } catch (error) {
    if (error instanceof TtsFailure) {
      return failure(error.code, error.code === "TIMEOUT" ? "Voice timed out. Try again." : "Voice is unavailable. Try again.", error.status);
    }
    return failure("UPSTREAM_ERROR", "Voice is unavailable. Try again.", 502);
  }
}

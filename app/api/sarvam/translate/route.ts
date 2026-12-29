import { readJson } from "@/lib/sarvam/request-body";
import { createHash } from "node:crypto";
import { z } from "zod";
import { mayuraLanguages, mayuraLimit } from "@/lib/translation";

export const runtime = "nodejs";
export const maxDuration = 20;

const requestSchema = z.strictObject({
  text: z.string().trim().min(1).max(mayuraLimit),
  source_lang: z.string().min(1).max(24),
  target_lang: z.string().min(1).max(24),
});
const targetSchema = z.enum(mayuraLanguages);
const sourceSchema = z.union([targetSchema, z.literal("auto")]);
const resultSchema = z.object({ translated_text: z.string().trim().min(1) });
const errorSchema = z.object({ error: z.object({ message: z.string() }) });
const cache = new Map<string, string>();
const inFlight = new Map<string, Promise<string>>();
const mode = "classic-colloquial";

class TranslationError extends Error {
  constructor(readonly code: string, readonly status: number, message: string) {
    super(message);
  }
}

function failure(code: string, status: number, message: string) {
  return Response.json({ error: { code, message } }, { status });
}

function success(translated_text: string, hit: boolean) {
  return Response.json({ translated_text }, { headers: { "X-Cache": hit ? "HIT" : "MISS", "Cache-Control": "private, no-store" } });
}

async function translate(key: string, input: string, source_language_code: string, target_language_code: string) {
  const signal = AbortSignal.timeout(12_000);
  try {
    const response = await fetch("https://api.sarvam.ai/translate", {
      method: "POST", headers: { "api-subscription-key": key, "Content-Type": "application/json" },
      body: JSON.stringify({ input, source_language_code, target_language_code, model: "mayura:v1", mode }),
      signal, cache: "no-store", redirect: "error",
    });
    const body: unknown = await response.json().catch(() => undefined);
    signal.throwIfAborted();
    if (!response.ok) {
      const upstream = errorSchema.safeParse(body);
      if ([400, 422].includes(response.status) && upstream.success && /language|pair/i.test(upstream.data.error.message)) {
        throw new TranslationError("UNSUPPORTED_LANG", 422, "This language pair is unavailable.");
      }
      throw new TranslationError("UPSTREAM_ERROR", 502, "Mayura could not translate this text.");
    }
    return resultSchema.parse(body).translated_text;
  } catch (error) {
    if (signal.aborted) throw new TranslationError("TIMEOUT", 504, "Translation took too long.");
    if (error instanceof TranslationError) throw error;
    throw new TranslationError("UPSTREAM_ERROR", 502, "Mayura could not translate this text.");
  }
}

export async function POST(request: Request) {
  const body = await readJson(request, 8_192);
  if (body.error) return body.error;
  const parsed = requestSchema.safeParse(body.data);
  if (!parsed.success) return failure("INVALID_INPUT", 400, "Provide 1–1,000 characters and both language codes.");
  const { text, source_lang, target_lang } = parsed.data;
  if (!sourceSchema.safeParse(source_lang).success || !targetSchema.safeParse(target_lang).success) {
    return failure("UNSUPPORTED_LANG", 422, "This language pair is unavailable.");
  }
  if (source_lang === target_lang) return success(text, false);
  const key = process.env.SARVAM_API_KEY?.trim();
  if (!key) return failure("UPSTREAM_ERROR", 500, "Translation is unavailable. Configure SARVAM_API_KEY on the server.");
  const hash = createHash("sha256").update(JSON.stringify([text, source_lang, target_lang, mode])).digest("hex");
  const previous = cache.get(hash);
  if (previous !== undefined) {
    cache.delete(hash);
    cache.set(hash, previous);
    return success(previous, true);
  }
  try {
    const pending = inFlight.get(hash);
    if (pending) return success(await pending, true);
    if (inFlight.size >= 24) return failure("RATE_LIMIT", 429, "Translation is busy. Try again.");
    const work = translate(key, text, source_lang, target_lang).then((translated) => {
      if (cache.size >= 128) {
        const oldest = cache.keys().next().value;
        if (oldest !== undefined) cache.delete(oldest);
      }
      cache.set(hash, translated);
      return translated;
    }).finally(() => inFlight.delete(hash));
    inFlight.set(hash, work);
    return success(await work, false);
  } catch (error) {
    if (error instanceof TranslationError) return failure(error.code, error.status, error.message);
    return failure("UPSTREAM_ERROR", 502, "Translation is unavailable.");
  }
}

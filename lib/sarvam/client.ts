import { z } from "zod";
import type { ApiErrorCode } from "./contracts";

const endpoint = "https://api.sarvam.ai/v2/chat/completions";
const envelope = z.object({
  choices: z.array(z.object({
    message: z.object({ content: z.string().nullable() }),
    finish_reason: z.string().nullable().optional(),
  })).min(1),
});

export class SarvamError extends Error {
  constructor(public readonly code: ApiErrorCode, public readonly status: number, message: string) {
    super(message);
  }
}

export function requireSarvamKey(): string {
  const key = process.env.SARVAM_API_KEY?.trim();
  if (!key) throw new SarvamError("API_ERROR", 500, "Sarvam is not configured. Set SARVAM_API_KEY on the server.");
  return key;
}

export type ChatMessage = { role: "system" | "user"; content: string };

export async function completeChat(
  key: string,
  messages: ChatMessage[],
  options: { signal: AbortSignal; maxTokens: number; schema?: { name: string; schema: object } },
): Promise<string> {
  let response: Response;
  let body: string;
  try {
    options.signal.throwIfAborted();
    response = await fetch(endpoint, {
      method: "POST",
      headers: { "api-subscription-key": key, "Content-Type": "application/json" },
      cache: "no-store",
      redirect: "error",
      signal: options.signal,
      body: JSON.stringify({
        model: "sarvam-105b",
        messages,
        reasoning_effort: null,
        temperature: 0.1,
        max_tokens: options.maxTokens,
        stream: false,
        response_format: options.schema
          ? { type: "json_schema", json_schema: { ...options.schema, strict: true } }
          : { type: "json_object" },
      }),
    });
    if (response.status === 429) throw new SarvamError("RATE_LIMIT", 429, "Sarvam is busy. Try again in a moment.");
    if (!response.ok) throw new SarvamError("API_ERROR", 502, "Sarvam could not complete the request.");
    body = await response.text();
  } catch (error) {
    if (options.signal.aborted) throw new SarvamError("TIMEOUT", 504, "Sarvam took too long to reply. Try again.");
    if (error instanceof SarvamError) throw error;
    throw new SarvamError("API_ERROR", 502, "Could not reach Sarvam. Try again.");
  }

  try {
    const parsed = envelope.parse(JSON.parse(body));
    const choice = parsed.choices[0];
    if (choice.finish_reason !== "length" && choice.message.content?.trim()) return choice.message.content;
  } catch {
    // A non-JSON or unexpected response envelope is handled by the extraction repair attempt.
  }
  throw new SarvamError("BAD_MODEL_JSON", 502, "Sarvam returned an incomplete or unexpected response.");
}

export function errorResponse(error: unknown) {
  const failure = error instanceof SarvamError ? error :
    new SarvamError("API_ERROR", 500, "Pucca could not complete the request.");
  return Response.json({ error: { code: failure.code, message: failure.message } }, { status: failure.status });
}

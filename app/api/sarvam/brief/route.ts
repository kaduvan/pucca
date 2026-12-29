import { readJson } from "@/lib/sarvam/request-body";
import { completeChat, errorResponse, requireSarvamKey, SarvamError } from "@/lib/sarvam/client";
import { briefInputSchema } from "@/lib/sarvam/contracts";
import { briefMessages, fallbackBrief } from "@/lib/sarvam/prompts";
import { z } from "zod";

export const runtime = "nodejs";
export const maxDuration = 25;

export async function POST(request: Request) {
  const body = await readJson(request, 4_000_000);
  if (body.error) return body.error;
  const input = briefInputSchema.safeParse(body.data);
  if (!input.success) return errorResponse(new SarvamError("INVALID_INPUT", 400, "Provide all four brief groups and a valid language."));

  try {
    const response = await completeChat(requireSarvamKey(), briefMessages(input.data), {
      signal: AbortSignal.timeout(15_000),
      maxTokens: 800,
    });
    const { spoken_reply } = z.strictObject({ spoken_reply: z.string().trim().min(1) }).parse(JSON.parse(response));
    const text = spoken_reply.replace(/₹\s*([\d,.]+)/g, "$1 rupees").replace(/\s+/g, " ");
    if (text.length > 650 || /[`*_#\p{Extended_Pictographic}]/u.test(text)) throw new Error("Expected a short, plain text brief.");
    return Response.json({ spoken_reply: text, source: "sarvam" });
  } catch {
    return Response.json({ spoken_reply: fallbackBrief(input.data), source: "fallback" });
  }
}

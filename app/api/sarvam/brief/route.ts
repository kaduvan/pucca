import { completeChat, errorResponse, requireSarvamKey, SarvamError } from "@/lib/sarvam/client";
import { briefInputSchema } from "@/lib/sarvam/contracts";
import { briefMessages, fallbackBrief } from "@/lib/sarvam/prompts";

export const runtime = "nodejs";

export async function POST(request: Request) {
  const input = briefInputSchema.safeParse(await request.json().catch(() => undefined));
  if (!input.success) return errorResponse(new SarvamError("INVALID_INPUT", 400, "Provide all four brief groups and a valid language."));

  try {
    const response = await completeChat(requireSarvamKey(), briefMessages(input.data), {
      signal: AbortSignal.timeout(15_000),
      maxTokens: 800,
    });
    const text = response.trim().replace(/₹\s*([\d,.]+)/g, "$1 rupees").replace(/\s+/g, " ");
    if (text.length > 650 || /[`*_#\p{Extended_Pictographic}]/u.test(text)) throw new Error("Expected a short, plain text brief.");
    return Response.json({ spoken_reply: text, source: "sarvam" });
  } catch {
    return Response.json({ spoken_reply: fallbackBrief(input.data), source: "fallback" });
  }
}

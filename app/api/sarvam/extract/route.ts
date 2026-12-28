import { errorResponse, SarvamError } from "@/lib/sarvam/client";
import { extractInputSchema } from "@/lib/sarvam/contracts";
import { extractOnce } from "@/lib/sarvam/extract";

export const runtime = "nodejs";

export async function POST(request: Request) {
  const input = extractInputSchema.safeParse(await request.json().catch(() => undefined));
  if (!input.success) return errorResponse(new SarvamError(
    "INVALID_INPUT", 400, "Enter 1–1,500 characters and provide a valid profile and board snapshot.",
  ));

  try {
    return Response.json(await extractOnce(input.data));
  } catch (error) {
    return errorResponse(error);
  }
}

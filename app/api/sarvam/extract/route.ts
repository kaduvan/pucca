import { readJson } from "@/lib/sarvam/request-body";
import { errorResponse, SarvamError } from "@/lib/sarvam/client";
import { extractInputSchema } from "@/lib/sarvam/contracts";
import { extractOnce } from "@/lib/sarvam/extract";

export const runtime = "nodejs";
export const maxDuration = 25;

export async function POST(request: Request) {
  const body = await readJson(request, 1_200_000);
  if (body.error) return body.error;
  const input = extractInputSchema.safeParse(body.data);
  if (!input.success) return errorResponse(new SarvamError(
    "INVALID_INPUT", 400, "Provide a valid profile and board snapshot. Use up to 1,500 characters for dumps or 8,000 for notices.",
  ));

  try {
    return Response.json(await extractOnce(input.data));
  } catch (error) {
    return errorResponse(error);
  }
}

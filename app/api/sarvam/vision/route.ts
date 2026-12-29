import { setTimeout as delay } from "node:timers/promises";
import { z } from "zod";
import { readMultipart } from "@/lib/sarvam/request-body";
import { noticeUploadLimit, pdfNoticeMessage, type VisionResult } from "@/lib/notice-contract";

export const maxDuration = 45;
export const runtime = "nodejs";

const api = "https://api.sarvam.ai/doc-ai/v1/job";
const jobSchema = z.object({ job_id: z.string().min(1).max(200), status: z.string() });
const statusSchema = z.object({ status: z.string() });
const resultsSchema = z.object({
  documents: z.array(z.object({
    pages: z.array(z.object({
      page_num: z.number(),
      blocks: z.array(z.object({
        text: z.string().nullish(),
        reading_order: z.number().nullish(),
      })),
    })),
  })),
});

class VisionFailure extends Error {
  constructor(readonly code: string, readonly status: number, message: string) {
    super(message);
  }
}

function failure(code: string, status: number, message: string) {
  return Response.json({ error: { code, message } }, { status });
}

function decodedText(text: string) {
  if (!/<table\b/i.test(text)) return text.trim();
  return text.replace(/<\/tr\s*>/gi, "\n").replace(/<\/(?:td|th)\s*>/gi, " | ")
    .replace(/<br\s*\/?\s*>/gi, "\n").replace(/<[^>]*>/g, "")
    .replace(/&nbsp;/g, " ").replace(/&amp;/g, "&").replace(/ \|\s*(?=\n|$)/g, "").trim();
}

async function isImage(file: File) {
  const bytes = new Uint8Array(await file.slice(0, 8).arrayBuffer());
  if (file.type === "image/jpeg") return bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff;
  if (file.type === "image/png") return [137, 80, 78, 71, 13, 10, 26, 10].every((byte, index) => byte === bytes[index]);
  return false;
}

export async function POST(request: Request) {
  const body = await readMultipart(request, noticeUploadLimit, {
    code: "EMPTY_IMAGE", message: "Choose a notice image.",
  });
  if (body.error) return body.error;
  const form = body.data;
  const image = form.get("image");
  if (!(image instanceof File) || !image.size) return failure("EMPTY_IMAGE", 400, "Choose a notice image.");
  if (image.size > noticeUploadLimit) return failure("TOO_LARGE", 413, "Prepared notices are limited to 4 MB.");
  if (image.type === "application/pdf") return failure("UNSUPPORTED_FORMAT", 415, pdfNoticeMessage);
  if (!await isImage(image)) return failure("UNSUPPORTED_FORMAT", 415, "Upload a valid JPEG or PNG notice.");
  const language = z.enum(["indic", "en-IN"]).safeParse(form.get("language") ?? "indic");
  if (!language.success) return failure("INVALID_INPUT", 400, "Choose a supported notice language.");

  const key = process.env.SARVAM_API_KEY?.trim();
  if (!key) return failure("UPSTREAM_ERROR", 500, "Vision is unavailable. Set SARVAM_API_KEY on the server.");
  const headers = { "api-subscription-key": key };
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 30_000);
  const signal = AbortSignal.any([controller.signal, request.signal]);
  const start = performance.now();

  async function call(path: string, body?: FormData): Promise<unknown> {
    const response = await fetch(`${api}/${path}`, {
      method: body ? "POST" : "GET", body, headers,
      cache: "no-store", redirect: "error", signal,
    });
    if (response.status === 429) throw new VisionFailure("RATE_LIMIT", 429, "Vision is busy. Try again shortly.");
    if (!response.ok) throw new VisionFailure("UPSTREAM_ERROR", 502, "Sarvam Vision could not process the notice.");
    return response.json();
  }

  try {
    const upstream = new FormData();
    upstream.append("file", image, image.type === "image/png" ? "notice.png" : "notice.jpg");
    upstream.set("model", "sarvam-vision-v1");
    upstream.set("language", language.data);
    upstream.set("output_format", "json");
    const job = jobSchema.parse(await call("parse", upstream));
    const id = encodeURIComponent(job.job_id);
    let status = job.status;
    while (status !== "completed" && status !== "partially_completed") {
      if (status === "failed" || status === "rejected") throw new VisionFailure("UPSTREAM_ERROR", 502, "Sarvam Vision could not read the notice.");
      await delay(1800, undefined, { signal });
      status = statusSchema.parse(await call(`${id}/status`)).status;
    }
    const results = resultsSchema.parse(await call(`${id}/results`));
    const extracted_text = results.documents.flatMap((doc) =>
      doc.pages.sort((left, right) => left.page_num - right.page_num).map((page) =>
        page.blocks.sort((left, right) => (left.reading_order ?? 0) - (right.reading_order ?? 0))
          .map((block) => decodedText(block.text ?? "")).filter(Boolean).join("\n"),
      ),
    ).filter(Boolean).join("\n\n").trim();
    if (!extracted_text) return failure("EMPTY_TEXT", 422, "No readable text was found. Try a clearer photo.");
    return Response.json({ extracted_text, vision_ms: Math.round(performance.now() - start) } satisfies VisionResult);
  } catch (error) {
    if (controller.signal.aborted) return failure("TIMEOUT", 504, "Scanning took too long. Try a clearer or cropped image.");
    if (error instanceof VisionFailure) return failure(error.code, error.status, error.message);
    return failure("UPSTREAM_ERROR", 502, "Vision could not return readable results. Try again.");
  } finally {
    clearTimeout(timer);
  }
}

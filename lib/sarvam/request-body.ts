type InvalidBody = { code: string; message: string };

async function readBody<T>(
  request: Request,
  limit: number,
  parse: (body: ArrayBuffer) => T | Promise<T>,
  invalid: InvalidBody,
): Promise<{ data: T; error?: never } | { error: Response; data?: never }> {
  const fail = (status: number, error: InvalidBody) => ({ error: Response.json({ error }, { status }) });
  const tooLarge = () => fail(413, { code: "TOO_LARGE", message: "The request body exceeds the upload limit." });
  if (Number(request.headers.get("content-length")) > limit) return tooLarge();
  if (!request.body) return fail(400, invalid);

  const signal = AbortSignal.any([request.signal, AbortSignal.timeout(5_000)]);
  const reader = request.body.getReader();
  const cancel = () => { void reader.cancel().catch(() => undefined); };
  signal.addEventListener("abort", cancel, { once: true });
  try {
    const chunks: Uint8Array[] = [];
    let size = 0;
    while (true) {
      signal.throwIfAborted();
      const { done, value } = await reader.read();
      signal.throwIfAborted();
      if (done) break;
      size += value.byteLength;
      if (size > limit) {
        cancel();
        return tooLarge();
      }
      chunks.push(value);
    }
    const buffer = new ArrayBuffer(size);
    const bytes = new Uint8Array(buffer);
    let offset = 0;
    for (const chunk of chunks) {
      bytes.set(chunk, offset);
      offset += chunk.byteLength;
    }
    return { data: await parse(buffer) };
  } catch {
    if (signal.aborted) {
      cancel();
      return fail(408, { code: "TIMEOUT", message: "The request upload timed out." });
    }
    return fail(400, invalid);
  } finally {
    signal.removeEventListener("abort", cancel);
    reader.releaseLock();
  }
}

export function readJson(request: Request, limit: number) {
  return readBody<unknown>(request, limit, (body) => JSON.parse(new TextDecoder().decode(body)), {
    code: "INVALID_INPUT", message: "Send a valid JSON body.",
  });
}

export function readMultipart(request: Request, fileLimit: number, invalid: InvalidBody) {
  const contentType = request.headers.get("content-type") ?? "";
  return readBody(request, fileLimit + 32_768, (body) => {
    if (!/^multipart\/form-data\s*;/i.test(contentType)) throw new Error("Expected multipart form.");
    return new Response(body, { headers: { "Content-Type": contentType } }).formData();
  }, invalid);
}

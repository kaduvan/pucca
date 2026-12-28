import assert from "node:assert/strict";
import test from "node:test";
import { POST } from "../app/api/sarvam/stt/route";
import { maxAudioBytes } from "../lib/sarvam/stt-contract";

function upload(audio?: File, hint?: string) {
  const form = new FormData();
  if (audio) form.set("audio", audio);
  if (hint) form.set("language_hint", hint);
  return new Request("http://localhost/api/sarvam/stt", { method: "POST", body: form });
}

test("STT rejects missing, empty, unsupported, and oversized audio before calling Saaras", async () => {
  const cases = [
    [undefined, 400, "EMPTY_AUDIO"],
    [new File([], "empty.webm", { type: "audio/webm" }), 400, "EMPTY_AUDIO"],
    [new File(["text"], "text.txt", { type: "text/plain" }), 415, "UNSUPPORTED_FORMAT"],
    [new File([new Uint8Array(maxAudioBytes + 1)], "large.wav", { type: "audio/wav" }), 413, "TOO_LARGE"],
  ] as const;
  for (const [file, status, code] of cases) {
    const response = await POST(upload(file));
    assert.equal(response.status, status);
    assert.equal((await response.json()).error.code, code);
  }
});

test("STT forwards Safari MP4 as M4A in codemix mode and handles empty speech and upstream errors", async (t) => {
  const previous = process.env.SARVAM_API_KEY;
  process.env.SARVAM_API_KEY = "test-key";
  t.after(() => {
    if (previous === undefined) delete process.env.SARVAM_API_KEY;
    else process.env.SARVAM_API_KEY = previous;
  });

  let result = { transcript: "Medicine order பண்ணியாச்சு", language_code: "ta-IN" };
  let upstreamStatus = 200;
  const mock = t.mock.method(globalThis, "fetch", async (url: string, init: RequestInit) => {
    assert.equal(url, "https://api.sarvam.ai/speech-to-text");
    assert.equal(new Headers(init.headers).get("api-subscription-key"), "test-key");
    const body = init.body as FormData;
    assert.equal(body.get("model"), "saaras:v4");
    assert.equal(body.get("mode"), "codemix");
    assert.equal(body.get("language_code"), "ta-IN");
    assert.equal((body.get("file") as File).name, "recording.m4a");
    assert.equal((body.get("file") as File).type, "audio/mp4");
    return Response.json(result, { status: upstreamStatus });
  });
  const audio = new File(["fixture"], "mic.mp4", { type: "audio/mp4" });
  const response = await POST(upload(audio, "ta-IN"));
  const data = await response.json();
  assert.equal(response.status, 200);
  assert.equal(data.transcript, result.transcript);
  assert.equal(data.language_detected, "ta-IN");
  assert.ok(data.stt_ms >= 0);

  result = { ...result, transcript: "  " };
  assert.equal((await (await POST(upload(audio, "ta-IN"))).json()).error.code, "EMPTY_AUDIO");

  upstreamStatus = 403;
  const failed = await POST(upload(audio, "ta-IN"));
  assert.equal(failed.status, 502);
  assert.equal((await failed.json()).error.code, "UPSTREAM_ERROR");
  assert.equal(mock.mock.callCount(), 3);
});

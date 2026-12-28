import assert from "node:assert/strict";
import test from "node:test";
import { POST } from "../app/api/sarvam/tts/route";
import { normalizeSpeechText } from "../lib/sarvam/speech-text";

function request(text: string, language = "english") {
  return new Request("http://localhost/api/sarvam/tts", {
    method: "POST", body: JSON.stringify({ text, language }),
  });
}

test("speech normalization removes formatting, speaks rupees and dates, and trims at a sentence", () => {
  const text = normalizeSpeechText("# **Bill** 🧾\nPay ₹2,500 by 2026-12-29. [Read more](https://example.com)", "english");
  assert.equal(text, "Bill Pay 2,500 rupees by 29 December 2026. Read more");
  assert.equal(normalizeSpeechText("Pay 2500.", "hinglish"), "Pay 2,500 रुपये.");
  assert.equal(normalizeSpeechText("2500", "tamil"), "2,500 ரூபாய்");
  assert.equal(normalizeSpeechText("There are 3 items due tomorrow.", "english"), "There are 3 items due tomorrow.");
  assert.equal(normalizeSpeechText("One short sentence. " + "Long ".repeat(600), "english"), "One short sentence.");
});

test("TTS uses Bulbul, coalesces in-flight work, and caches by normalized text and language", async (t) => {
  const oldKey = process.env.SARVAM_API_KEY;
  process.env.SARVAM_API_KEY = "tts-test-key";
  t.after(() => {
    if (oldKey === undefined) delete process.env.SARVAM_API_KEY;
    else process.env.SARVAM_API_KEY = oldKey;
  });
  const text = "Pay ₹2,500 for the test fixture.";
  const mp3 = Buffer.from([0x49, 0x44, 0x33, 0x01]);
  const mock = t.mock.method(globalThis, "fetch", async (url: string, init: RequestInit) => {
    assert.equal(url, "https://api.sarvam.ai/text-to-speech");
    assert.equal(new Headers(init.headers).get("api-subscription-key"), "tts-test-key");
    assert.ok(init.signal);
    const body = JSON.parse(String(init.body));
    assert.equal(body.model, "bulbul:v4-flash");
    assert.equal(body.speaker, "shubh_enhi_ads");
    assert.equal(body.output_audio_codec, "mp3");
    assert.ok(["en-IN", "ta-IN"].includes(body.language_code));
    return Response.json({ audios: [mp3.toString("base64")] });
  });

  const [first, second] = await Promise.all([POST(request(text)), POST(request(text))]);
  assert.deepEqual([first.headers.get("x-cache"), second.headers.get("x-cache")].sort(), ["HIT", "MISS"]);
  assert.equal(first.headers.get("content-type"), "audio/mpeg");
  assert.match(first.headers.get("x-latency-ms") ?? "", /^\d+$/);
  assert.deepEqual(Buffer.from(await first.arrayBuffer()), mp3);
  assert.equal((await POST(request(`**${text}**`))).headers.get("x-cache"), "HIT");
  assert.equal((await POST(request(text, "tamil"))).headers.get("x-cache"), "MISS");
  assert.equal((await POST(request("🎯"))).status, 400);
  assert.equal(mock.mock.callCount(), 2);
});

test("TTS failures are structured and can be retried", async (t) => {
  const oldKey = process.env.SARVAM_API_KEY;
  process.env.SARVAM_API_KEY = "tts-test-key";
  t.after(() => {
    if (oldKey === undefined) delete process.env.SARVAM_API_KEY;
    else process.env.SARVAM_API_KEY = oldKey;
  });
  let rateLimited = true;
  t.mock.method(globalThis, "fetch", async () => rateLimited ? new Response(null, { status: 429 }) :
    Response.json({ audios: ["SUQzAQ=="] }));
  const failed = await POST(request("Please retry this voice fixture."));
  assert.equal(failed.status, 429);
  assert.equal((await failed.json()).error.code, "RATE_LIMIT");
  rateLimited = false;
  const retried = await POST(request("Please retry this voice fixture."));
  assert.equal(retried.headers.get("x-cache"), "MISS");
});

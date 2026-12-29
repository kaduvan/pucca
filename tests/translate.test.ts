import assert from "node:assert/strict";
import test from "node:test";
import { POST } from "../app/api/sarvam/translate/route";
import { briefTranslationTarget } from "../lib/translation";

const request = (text: string, source_lang = "en-IN", target_lang = "ta-IN") =>
  new Request("http://localhost/api/sarvam/translate", { method: "POST", body: JSON.stringify({ text, source_lang, target_lang }) });

test("Paati takes Tamil precedence and other Hinglish briefs use Hindi", () => {
  assert.equal(briefTranslationTarget("paati", "English"), "ta-IN");
  assert.equal(briefTranslationTarget(undefined, "தமிழ்"), "ta-IN");
  assert.equal(briefTranslationTarget("arun", "Hinglish"), "hi-IN");
  assert.equal(briefTranslationTarget("arun", "English"), undefined);
});

test("translate validates length and rejects unsupported languages", async () => {
  assert.equal((await POST(request("x".repeat(1001)))).status, 400);
  const unsupported = await POST(request("Hello.", "en-IN", "fr-FR"));
  assert.equal(unsupported.status, 422);
  assert.equal((await unsupported.json()).error.code, "UNSUPPORTED_LANG");
  assert.deepEqual(await (await POST(request("Hello.", "en-IN", "en-IN"))).json(), { translated_text: "Hello." });
});

test("Mayura sends verified fields and caches duplicate translations", async (t) => {
  const original = process.env.SARVAM_API_KEY;
  process.env.SARVAM_API_KEY = "translation-fixture-key";
  t.after(() => {
    if (original === undefined) delete process.env.SARVAM_API_KEY;
    else process.env.SARVAM_API_KEY = original;
  });
  const mocked = t.mock.method(globalThis, "fetch", async (url: string, init: RequestInit) => {
    assert.equal(url, "https://api.sarvam.ai/translate");
    assert.equal(new Headers(init.headers).get("api-subscription-key"), "translation-fixture-key");
    assert.deepEqual(JSON.parse(String(init.body)), {
      input: "Please confirm the plumber visit.", source_language_code: "en-IN",
      target_language_code: "ta-IN", model: "mayura:v1", mode: "classic-colloquial",
    });
    return Response.json({ translated_text: "பிளம்பரின் வருகையை உறுதி செய்யுங்கள்." });
  });
  const [first, second] = await Promise.all([POST(request("Please confirm the plumber visit.")), POST(request("Please confirm the plumber visit."))]);
  assert.deepEqual([first.headers.get("x-cache"), second.headers.get("x-cache")].sort(), ["HIT", "MISS"]);
  assert.equal(mocked.mock.callCount(), 1);
});

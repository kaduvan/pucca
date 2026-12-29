import assert from "node:assert/strict";
import test from "node:test";
import { readJson, readMultipart } from "../lib/sarvam/request-body";

test("JSON reader rejects an oversized body even without Content-Length", async () => {
  const request = new Request("http://localhost", { method: "POST", body: JSON.stringify({ text: "x".repeat(50) }) });
  assert.equal(request.headers.has("content-length"), false);
  const { error } = await readJson(request, 32);
  assert.equal(error?.status, 413);
  assert.equal((await error?.json()).error.code, "TOO_LARGE");
});

test("JSON reader returns a structured error for malformed input", async () => {
  const { error } = await readJson(new Request("http://localhost", { method: "POST", body: "{" }), 32);
  assert.equal(error?.status, 400);
  assert.equal((await error?.json()).error.code, "INVALID_INPUT");
});

test("multipart reader preserves uploaded file bytes and metadata", async () => {
  const form = new FormData();
  form.set("audio", new File(["sample"], "sample.m4a", { type: "audio/mp4" }));
  const { data } = await readMultipart(new Request("http://localhost", { method: "POST", body: form }), 32, {
    code: "UNSUPPORTED_FORMAT", message: "Send the audio as a multipart form.",
  });
  const audio = data?.get("audio");
  assert.ok(audio instanceof File);
  assert.equal(audio.name, "sample.m4a");
  assert.equal(audio.type, "audio/mp4");
  assert.equal(await audio.text(), "sample");
});

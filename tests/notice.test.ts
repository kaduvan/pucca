import assert from "node:assert/strict";
import test from "node:test";
import { POST } from "../app/api/sarvam/vision/route";
import { extractInputSchema } from "../lib/sarvam/contracts";
import { noticeImageSize, validateNoticeImage } from "../lib/image-prep";
import { noticeOriginalLimit, noticeUploadLimit } from "../lib/notice-contract";
import { noticeWeekdayDue } from "../lib/notice-date";

const pngHeader = Uint8Array.from([137, 80, 78, 71, 13, 10, 26, 10]);

function upload(image: File) {
  const form = new FormData();
  form.set("image", image);
  return new Request("http://localhost/api/sarvam/vision", { method: "POST", body: form });
}

test("notice prep preserves aspect ratio and rejects unsupported and huge originals", () => {
  assert.deepEqual(noticeImageSize(3024, 4032), { width: 1200, height: 1600 });
  assert.deepEqual(noticeImageSize(900, 600), { width: 900, height: 600 });
  assert.throws(() => validateNoticeImage({ name: "notice.pdf", type: "application/pdf", size: 200 }), /screenshot of page 1/);
  assert.throws(() => validateNoticeImage({ name: "notice.heic", type: "image/heic", size: 200 }), /JPEG, PNG, or WebP/);
  assert.throws(() => validateNoticeImage({ name: "notice.jpg", type: "image/jpeg", size: noticeOriginalLimit + 1 }), /over 15 MB/);
});

test("Vision rejects an invalid image signature and oversize prepared upload", async () => {
  const fake = await POST(upload(new File(["plaintext"], "fake.png", { type: "image/png" })));
  assert.equal(fake.status, 415);
  const oversized = await POST(upload(new File([new Uint8Array(noticeUploadLimit + 1)], "large.png", { type: "image/png" })));
  assert.equal(oversized.status, 413);
});

test("Vision submits the documented Parse job and renders blocks in reading order", async (t) => {
  const oldKey = process.env.SARVAM_API_KEY;
  process.env.SARVAM_API_KEY = "vision-test-key";
  t.after(() => {
    if (oldKey === undefined) delete process.env.SARVAM_API_KEY;
    else process.env.SARVAM_API_KEY = oldKey;
  });
  const calls: string[] = [];
  t.mock.method(globalThis, "fetch", async (url: string, init: RequestInit) => {
    calls.push(url);
    assert.equal(new Headers(init.headers).get("api-subscription-key"), "vision-test-key");
    assert.ok(init.signal);
    if (url.endsWith("/parse")) {
      assert.equal(init.method, "POST");
      const body = init.body as FormData;
      assert.equal((body.get("file") as File).name, "notice.png");
      assert.equal(body.get("model"), "sarvam-vision-v1");
      assert.equal(body.get("output_format"), "json");
      return Response.json({ job_id: "parse-test", status: "pending" }, { status: 201 });
    }
    assert.equal(init.method, "GET");
    if (url.endsWith("/status")) return Response.json({ status: "completed" });
    return Response.json({ documents: [{ pages: [{
      page_num: 1, blocks: [
        { reading_order: 2, text: "<table><tr><td>Fees</td><td>₹500</td></tr></table>" },
        { reading_order: 1, text: "School circular" },
      ],
    }] }] });
  });
  const response = await POST(upload(new File([pngHeader], "school.png", { type: "image/png" })));
  assert.equal(response.status, 200);
  const data = await response.json();
  assert.equal(data.extracted_text, "School circular\nFees | ₹500");
  assert.ok(data.vision_ms >= 0);
  assert.deepEqual(calls.map((url) => new URL(url).pathname), [
    "/doc-ai/v1/job/parse", "/doc-ai/v1/job/parse-test/status", "/doc-ai/v1/job/parse-test/results",
  ]);
});

test("notice extraction has a larger text allowance without changing the household dump limit", () => {
  const input = {
    text: "a".repeat(1600), source: "notice", active_profile_id: null,
    active_items: [], brief_language: "english", request_id: crypto.randomUUID(),
  };
  assert.equal(extractInputSchema.safeParse(input).success, true);
  assert.equal(extractInputSchema.safeParse({ ...input, source: "text" }).success, false);
  assert.equal(extractInputSchema.safeParse({ ...input, text: "a".repeat(8001) }).success, false);
});

test("undated printed weekdays and meeting times stay anchored to the IST calendar", () => {
  const now = "2026-12-28T20:00:00+05:30";
  assert.equal(noticeWeekdayDue("Attend the PTM on Saturday at 10 AM.", now), "2027-01-02T10:00:00+05:30");
  assert.equal(noticeWeekdayDue("Pay ₹500 by Friday.", now), "2027-01-01T18:00:00+05:30");
  assert.equal(noticeWeekdayDue("Attend the PTM on Saturday, 9 January, at 10 AM.", now), undefined);
});

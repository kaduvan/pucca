import assert from "node:assert/strict";
import test from "node:test";
import { computeMoneySummary } from "../lib/money";
import { buildSampleFallback, sampleDeadline, samples } from "../lib/samples";
import { sampleFallbackAllowed } from "../lib/sample-audio";
import { createDemoStore } from "../lib/store";
import { demoStateSchema } from "../lib/types";

test("both cached samples route five cards with fresh IST dates and separate caps", () => {
  const store = createDemoStore();
  const nowIst = "2027-04-01T20:00:00Z"; // Friday in Asia/Kolkata.
  for (const sample of Object.values(samples)) {
    const cached = buildSampleFallback(sample, store.getSnapshot(), nowIst, crypto.randomUUID());
    assert.deepEqual(cached.items.map(({ item }) => [item.owner_id, item.due_at]), [
      ["amma", "2027-04-03T08:00:00+05:30"],
      ["appa", undefined],
      ["appa", "2027-04-02T18:00:00+05:30"],
      ["paati", "2027-04-02T18:00:00+05:30"],
      ["appa", "2027-04-02T18:00:00+05:30"],
    ]);
    store.applyExtraction(cached.result, "Household", undefined, store.getSnapshot().items);
    const data = demoStateSchema.parse(store.getSnapshot());
    assert.equal(data.items.length, 5);
    assert.equal(data.eventLog.length, 10);
    assert.equal(data.moneyEntries.find((entry) => entry.type === "price_cap")?.amount, 2500);
    assert.deepEqual(computeMoneySummary(data.items, data.moneyEntries), { totalPaid: 2000, totalDue: 500 });
    assert.ok(cached.evening_brief);
  }
});

test("fresh sample replacement never erases a board changed while the sample ran", () => {
  const store = createDemoStore();
  const baseline = store.getSnapshot().items;
  const { result } = buildSampleFallback(samples.tanglish_demo, store.getSnapshot(), "2027-04-02T01:30:00+05:30", crypto.randomUUID());
  store.createItem({ title: "Buy groceries", source: "text" });
  assert.throws(() => store.applyExtraction(result, "Household", undefined, baseline), /board changed/);
  assert.equal(store.getSnapshot().items[0].title, "Buy groceries");
});

test("sample fallback is restricted to timeout, rate limit, and server failures", () => {
  for (const status of [408, 429, 500, 502, 503, 504]) assert.equal(sampleFallbackAllowed(status), true);
  for (const status of [200, 400, 401, 403, 404, 422]) assert.equal(sampleFallbackAllowed(status), false);
});

test("recorded sample deadlines recognize Tamil and Hindi script", () => {
  const nowIst = "2027-04-02T01:30:00+05:30";
  assert.equal(sampleDeadline("Cook நாளைக்கு வர மாட்டாங்க", nowIst), "2027-04-03T08:00:00+05:30");
  assert.equal(sampleDeadline("Dadi की दवा आज खत्म होगी", nowIst), "2027-04-02T18:00:00+05:30");
  assert.equal(sampleDeadline("School fees शुक्रवार को देना है", nowIst), "2027-04-02T18:00:00+05:30");
  assert.equal(sampleDeadline("Maid advance already paid", nowIst), undefined);
});

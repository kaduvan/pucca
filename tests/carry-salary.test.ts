import assert from "node:assert/strict";
import test from "node:test";
import { computeMoneySummary, computeSalaryNet } from "../lib/money";
import { routeItemUpdate } from "../lib/routing";
import { extractionSchema, snapshotItem } from "../lib/sarvam/contracts";
import { fallbackBrief } from "../lib/sarvam/prompts";
import { createDemoStore } from "../lib/store";
import type { MoneyEntry } from "../lib/types";

test("carry increments and uses the next IST day while preserving the prior IST time", () => {
  const store = createDemoStore();
  const item = store.createItem({ title: "School fees", source: "text", amount: 500, due_at: "2026-12-25T12:30:00Z" });
  store.setItemStatus(item.id, "overdue");
  const now = new Date("2026-12-28T19:00:00Z");
  store.carryItemToTomorrow(item.id, "Appa", now);
  store.carryItemToTomorrow(item.id, "Appa", now);
  const moved = store.getSnapshot().items[0];
  assert.equal(moved.due_at, "2026-12-30T18:00:00.000+05:30");
  assert.equal(moved.last_carried_at, "2026-12-29T00:30:00.000+05:30");
  assert.equal(moved.status, "confirmed");
  assert.equal(moved.carry_count, 2);
  const event = store.getSnapshot().eventLog.at(-1);
  assert.equal(event?.action, "carried_forward");
  assert.equal(event?.actor, "Appa");
});

test("extracted carry flag updates the same card once and preserves its confirmation gate", () => {
  const store = createDemoStore();
  const item = store.createItem({ title: "School fees", source: "text", amount: 500, confidence: 0.62 });
  const state = store.getSnapshot();
  const request_id = crypto.randomUUID();
  const parsed = extractionSchema.parse({
    intent: "actions", spoken_reply: "Moved to tomorrow.", clarify_question: null,
    actions: [{ type: "update_item", target_item_id: item.id, carry_forward: true, note: "Deferred by request" }],
  });
  const action = parsed.actions[0];
  assert.equal(action.type, "update_item");
  if (action.type !== "update_item") throw new Error("Expected update");
  const validated = routeItemUpdate(action, snapshotItem(item, state.moneyEntries), state.profiles);
  const request = { ...parsed, actions: [validated], request_id, metadata: { extract_ms: 20 } };
  store.applyExtraction(request, "Appa");
  store.applyExtraction(request, "Appa");
  const [moved] = store.getSnapshot().items;
  assert.equal(moved.status, "needs_confirmation");
  assert.equal(moved.carry_count, 1);
  assert.match(moved.due_at ?? "", /T10:00:00\+05:30$/);
  assert.equal(store.getSnapshot().eventLog.filter((event) => event.action === "carried_forward").length, 1);
  const brief = fallbackBrief({ brief_language: "english", done: [], pending: [], unconfirmed: [], tomorrow: [],
    carried: [snapshotItem(moved, state.moneyEntries)] });
  assert.match(brief, /School fees has been carried once/);
});

test("salary net matches the normalized person and ignores caps, dues and settled advances", () => {
  const entry = (id: string, type: MoneyEntry["type"], amount: number, person_name = "Maid"): MoneyEntry =>
    ({ id, type, amount, person_name, item_id: "task" });
  const salary = entry("s", "salary", 6000, " MAID ");
  const advance = entry("a", "advance", 2000, "maid");
  const otherAdvance = entry("a2", "advance", 1000);
  const excluded = [
    entry("c", "price_cap", 2500), entry("d", "due", 500),
    entry("x", "advance", 1000, "Cook"), entry("paid", "settled", 1000),
    { ...entry("settled-a", "advance", 2000), settled_at: "2026-12-25T12:00:00+05:30" },
  ];
  assert.deepEqual(computeSalaryNet([salary, advance, ...excluded], " maid "), { salary: 6000, advances: 2000, netPayable: 4000, overpaid: 0 });
  assert.equal(computeSalaryNet([salary, advance, otherAdvance], "Maid").netPayable, 3000);
  assert.equal(computeSalaryNet([salary, entry("equal", "advance", 6000)], "Maid").netPayable, 0);
  assert.deepEqual(computeSalaryNet([salary, entry("over", "advance", 6500)], "Maid"),
    { salary: 6000, advances: 6500, netPayable: 0, overpaid: 500 });
  const store = createDemoStore();
  const cap = store.createItem({ title: "Plumber price cap", amount: 2500, money_type: "price_cap", source: "sample" });
  assert.deepEqual(computeMoneySummary([cap], store.getSnapshot().moneyEntries), { totalPaid: 0, totalDue: 0 });
});

test("a simulated reminder is recorded with an honest audit note", () => {
  const store = createDemoStore();
  const item = store.createItem({ title: "Call the plumber", source: "text" });
  store.setItemStatus(item.id, "reminded", "Appa", "Simulated demo reminder");
  assert.equal(store.getSnapshot().items[0].status, "reminded");
  assert.equal(store.getSnapshot().eventLog.at(-1)?.details, "Simulated demo reminder");
});

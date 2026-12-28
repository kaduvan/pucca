import assert from "node:assert/strict";
import test from "node:test";
import { computeMoneySummary } from "../lib/money";
import { canProfileViewItem } from "../lib/routing";
import { createDemoStore } from "../lib/store";
import { timestampSchema } from "../lib/types";

test("settling a due or udhaar records the note, IST timestamp, and original type", () => {
  const store = createDemoStore();
  const due = store.createItem({ title: "Plumber payment", source: "text", amount: 500 }, "Appa");
  const credit = store.createItem({ title: "Grocery udhaar", category: "money_bills", source: "text", amount: 200, money_type: "udhaar" }, "Appa");
  const cap = store.createItem({ title: "Plumber visit limit", source: "text", amount: 2500, money_type: "price_cap" }, "Appa");

  assert.throws(() => store.settleMoneyEntry(`${cap.id}:money`, "Appa"), /outstanding/);
  store.settleMoneyEntry(`${due.id}:money`, "Appa", "   Settled against salary   ");
  store.settleMoneyEntry(`${credit.id}:money`, "Appa", "Paid in cash");
  assert.throws(() => store.settleMoneyEntry(`${due.id}:money`, "Appa"), /outstanding/);
  const state = store.getSnapshot();
  const paid = state.moneyEntries.filter((entry) => entry.type === "settled");
  const events = state.eventLog.filter((event) => event.action === "settle");
  assert.deepEqual(paid.map((entry) => entry.settled_from), ["due", "udhaar"]);
  assert.deepEqual(paid.map((entry) => entry.settlement_note), ["Settled against salary", "Paid in cash"]);
  assert.deepEqual(paid.map((entry) => entry.settled_at), events.map((event) => event.at));
  assert.ok(events.every((event) => event.actor === "Appa" && event.at.endsWith("+05:30")));
  assert.match(events[0].details ?? "", /Settled against salary/);
  assert.deepEqual(computeMoneySummary(state.items, state.moneyEntries), { totalPaid: 700, totalDue: 0 });
});

test("reassignment grants a private item to Arun, and undo restores the original visibility", () => {
  const store = createDemoStore();
  const before = store.createItem({ title: "Plumber balance payment", source: "text", amount: 500 }, "Appa");
  const [amma, appa, arun, paati] = store.getSnapshot().profiles;
  assert.equal(before.visibility, "money_admin");
  assert.equal(canProfileViewItem(arun, before), false);
  store.reassignItem(before.id, arun.id, "Appa");
  const after = store.getSnapshot().items[0];
  const action = store.getSnapshot().eventLog.at(-1)!;
  assert.equal(canProfileViewItem(arun, after), true);
  assert.equal(canProfileViewItem(appa, after), true);
  assert.equal(canProfileViewItem(amma, after), false);
  assert.equal(canProfileViewItem(paati, after), false);
  store.undoItemChange(before, after, "owner_id", "Appa", action.id);
  const restored = store.getSnapshot().items[0];
  assert.equal(canProfileViewItem(arun, restored), false);
  assert.equal(canProfileViewItem(appa, restored), true);
  const medicine = store.createItem({ title: "Prescription refill", source: "text", visibility: "assigned_only" }, "Appa");
  assert.equal(canProfileViewItem(paati, medicine), true);
  assert.equal(canProfileViewItem(arun, medicine), false);
});

test("stale undo cannot replace a newer reassignment with the same resulting owner", () => {
  const store = createDemoStore();
  const item = store.createItem({ title: "Plumber balance payment", amount: 500, source: "text" }, "Appa");
  store.reassignItem(item.id, "arun", "Appa");
  const first = store.getSnapshot().items[0];
  const action = store.getSnapshot().eventLog.at(-1)!;
  store.reassignItem(item.id, "appa", "Arun");
  store.reassignItem(item.id, "arun", "Appa");
  assert.throws(() => store.undoItemChange(item, first, "owner_id", "Appa", action.id), /has changed/);
  assert.equal(store.getSnapshot().items[0].owner_id, "arun");
});

test("money and due edits validate atomically and keep caps out of totals", () => {
  const store = createDemoStore();
  const cap = store.createItem({ title: "Plumber price cap", source: "text", money_type: "price_cap", amount: 2500 }, "Appa");
  const entryId = `${cap.id}:money`;
  const before = store.getSnapshot();
  assert.throws(() => store.editMoneyEntry(entryId, { amount: "3k", due: "2027-02-29T10:15" }, "Appa"), /valid due date/);
  assert.throws(() => store.editMoneyEntry(entryId, { amount: "NaN", due: "2027-01-02T10:15" }, "Appa"), /valid amount/);
  assert.equal(store.getSnapshot(), before);
  store.editMoneyEntry(entryId, { amount: "3k", due: "2027-01-02T10:15" }, "Appa");
  const edited = store.getSnapshot();
  assert.equal(edited.items[0].due_at, "2027-01-02T10:15:00+05:30");
  assert.equal(edited.moneyEntries[0].amount, 3000);
  assert.deepEqual(edited.eventLog.slice(-2).map(({ action }) => action), ["adjust", "reschedule"]);
  assert.deepEqual(computeMoneySummary(edited.items, edited.moneyEntries), { totalPaid: 0, totalDue: 0 });
});

test("manual confirmation, reminder, completion, cancellation, and undo have full audit details", () => {
  const store = createDemoStore();
  const before = store.createItem({ title: "Paati medicine refill", confidence: 0.4, source: "voice" }, "Paati");
  store.confirmItem(before.id, "Paati");
  store.setItemStatus(before.id, "reminded", "Paati");
  const reminded = store.getSnapshot().items[0];
  store.setItemStatus(before.id, "done", "Paati");
  const completed = store.getSnapshot().items[0];
  store.undoItemChange(reminded, completed, "status", "Paati", store.getSnapshot().eventLog.at(-1)?.id);
  store.setItemStatus(before.id, "cancelled", "Paati");
  const { eventLog, items } = store.getSnapshot();
  assert.deepEqual(eventLog.map(({ action }) => action), ["create", "route", "confirm", "remind", "done", "undo", "cancel"]);
  assert.equal(items[0].status, "cancelled");
  for (const event of eventLog) {
    assert.ok(event.actor?.trim());
    assert.ok(event.details?.trim());
    assert.ok(event.at.endsWith("+05:30") && timestampSchema.safeParse(event.at).success);
  }
});

test("a missing raw cap can be recorded and confirmed without becoming a due amount", () => {
  const seed = createDemoStore();
  const item = seed.createItem({ title: "Plumber spending cap", category: "money_bills", source: "text", money_type: "price_cap" }, "Appa");
  const legacy = { ...seed.getSnapshot(), items: [{ ...item, money_type_hint: undefined }] };
  const store = createDemoStore({
    getItem: () => JSON.stringify({ version: 1, state: legacy }),
    setItem: () => {},
  });
  assert.throws(() => store.confirmItem(item.id, "Appa"), /Update the amount/);
  store.recordMissingAmount(item.id, "2,500", "Appa");
  store.confirmItem(item.id, "Appa");
  const { items, moneyEntries } = store.getSnapshot();
  assert.equal(items[0].status, "confirmed");
  assert.equal(moneyEntries[0].type, "price_cap");
  assert.deepEqual(computeMoneySummary(items, moneyEntries), { totalPaid: 0, totalDue: 0 });
});

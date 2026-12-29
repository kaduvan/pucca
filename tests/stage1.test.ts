import assert from "node:assert/strict";
import test from "node:test";
import { computeMoneySummary } from "../lib/money";
import { canProfileViewItem, MEDICINE_SAFETY_NOTE, parseIndianAmount, routeCandidate, type Candidate } from "../lib/routing";
import { createEmptyDemoState, createPrefilledDemoState } from "../lib/seed";
import { createDemoStore, DEMO_STORAGE_KEY } from "../lib/store";
import { formatIstShort, getNowIst, isOverdue, resolveRelativeDay } from "../lib/time";
import { demoStateSchema } from "../lib/types";

const nowIst = "2026-12-28T23:30:00+05:30";
const { household, profiles } = createEmptyDemoState();

function route(input: Omit<Candidate, "source">) {
  return routeCandidate({ source: "text", ...input }, profiles, { id: "test", householdId: household.id, nowIst });
}

test("the five sample items route to the seeded responsibility owners", () => {
  const state = demoStateSchema.parse(createPrefilledDemoState(nowIst));
  assert.deepEqual(state.items.map(({ id, owner_id }) => [id, owner_id]), [
    ["groceries", "amma"],
    ["electricity-bill", "appa"],
    ["school-circular", "arun"],
    ["medicine-refill", "paati"],
    ["plumber-cap", "appa"],
  ]);
  assert.ok(state.items.every((item) => item.status === "confirmed"));
  assert.equal(state.eventLog.length, 10);
});

test("an explicit owner beats the category and can view their private money item", () => {
  const { item } = route({
    title: "Plumber money Appa kitta illa, Arun kitta podu",
    owner_hint: "appa",
    category: "money_bills",
    money_type: "due",
    amount: "₹500",
    confidence: 0.9,
  });
  assert.equal(item.owner_id, "arun");
  assert.equal(item.visibility, "money_admin");
  assert.deepEqual(profiles.filter((profile) => canProfileViewItem(profile, item)).map(({ id }) => id), ["appa", "arun"]);
  const shared = route({ title: "Pay bill", amount: 500, visibility: "household" }).item;
  assert.ok(profiles.every((profile) => canProfileViewItem(profile, shared)));
});

test("medicine and payments require confirmation below the confidence threshold", () => {
  const medicine = route({ title: "Medicine refill", confidence: 0.71, visibility: "assigned_only" }).item;
  const payment = route({ title: "Pay fee", confidence: 0.71, amount: "500 rupees" }).item;
  for (const item of [medicine, payment]) {
    assert.equal(item.status, "needs_confirmation");
    assert.match(item.needs_confirmation_reason ?? "", /confidence/i);
  }
  assert.equal(medicine.safety_note, MEDICINE_SAFETY_NOTE);
  assert.deepEqual(profiles.filter((profile) => canProfileViewItem(profile, medicine)).map(({ id }) => id), ["appa", "paati"]);
  assert.equal(route({ title: "Pay fee", confidence: 0.72, amount: 500 }).item.status, "confirmed");
});

test("missing and ambiguous owners are flagged for sensitive items", () => {
  const missing = route({ title: "Medicine refill", owner_hint: "unknown" }).item;
  const ambiguous = route({ title: "Pay bill Amma or Arun", confidence: 0.95, amount: 500 }).item;
  const negated = route({ title: "Pay bill, Appa kitta illa", amount: 500 }).item;
  assert.match(missing.needs_confirmation_reason ?? "", /owner is missing/i);
  assert.match(ambiguous.needs_confirmation_reason ?? "", /owner is ambiguous/i);
  assert.match(negated.needs_confirmation_reason ?? "", /owner is missing/i);
});

test("service ownership can be assigned through household rules", () => {
  const result = routeCandidate({ title: "Call the electrician", source: "voice" }, profiles, {
    id: "service", householdId: household.id, nowIst, ownership_rules: { ...household.ownership_rules, services: "arun" },
  });
  assert.equal(result.item.owner_id, "arun");
});

test("Indian amounts are validated without coercing invalid or missing values to zero", () => {
  for (const [input, expected] of [["2,500", 2500], ["2.5k", 2500], ["₹500", 500], ["500 rupees", 500], ["1,00,00,000", 10_000_000]] as const) {
    assert.equal(parseIndianAmount(input), expected);
  }
  for (const invalid of ["", "  ", "-500", -1, NaN, Infinity, "1,00,00,001", "12,34", undefined, null]) {
    assert.equal(parseIndianAmount(invalid), undefined);
  }
  assert.equal(parseIndianAmount(0), 0);
  assert.equal(route({ title: "Pay bill" }).moneyEntry, undefined);
  const invalid = route({ title: "Pay bill", amount: -500 });
  assert.equal(invalid.moneyEntry, undefined);
  assert.match(invalid.item.needs_confirmation_reason ?? "", /amount is invalid/i);
});

test("a ₹2,500 spending cap is excluded from both money totals", () => {
  const { items, moneyEntries } = createPrefilledDemoState(nowIst);
  const cap = moneyEntries.find((entry) => entry.type === "price_cap");
  assert.equal(cap?.amount, 2500);
  assert.deepEqual(computeMoneySummary(items, moneyEntries), { totalPaid: 0, totalDue: 500 });
  const paid = { id: "advance", item_id: "electricity-bill", amount: 100, type: "advance" } as const;
  assert.deepEqual(computeMoneySummary(items, [...moneyEntries, paid]), { totalPaid: 100, totalDue: 500 });
  const capFromText = route({ title: "Plumber spending cap", amount: 2500, category: "money_bills", money_type: "due" });
  assert.equal(capFromText.moneyEntry?.type, "price_cap");
});

test("IST relative dates cross midnight independently of the server time zone", () => {
  assert.equal(getNowIst(new Date("2026-12-28T18:00:00Z")), "2026-12-28T23:30:00.000+05:30");
  assert.equal(resolveRelativeDay("today", "2026-12-28T18:00:00Z"), "2026-12-28");
  assert.equal(resolveRelativeDay("today", "2026-12-28T18:30:00Z"), "2026-12-29");
  assert.equal(resolveRelativeDay("tomorrow", nowIst), "2026-12-29");
  assert.equal(resolveRelativeDay("friday", nowIst), "2027-01-01");
  assert.equal(resolveRelativeDay("friday", "2027-01-01T08:30:00+05:30"), "2027-01-01");
  assert.equal(formatIstShort(nowIst), formatIstShort("2026-12-28T18:00:00Z"));
  assert.throws(() => resolveRelativeDay("today", "2026-12-28T18:00:00"));
});

test("only active items with elapsed due times are overdue", () => {
  const due_at = "2026-12-28T17:59:59Z";
  assert.equal(isOverdue({ status: "confirmed", due_at }, nowIst), true);
  assert.equal(isOverdue({ status: "done", due_at }, nowIst), false);
  assert.equal(isOverdue({ status: "cancelled", due_at }, nowIst), false);
  assert.equal(isOverdue({ status: "confirmed", due_at: nowIst }, nowIst), false);
  assert.equal(isOverdue({ status: "confirmed" }, nowIst), false);
});

function makeStorage(initial: string) {
  let raw = initial;
  return {
    getItem(key: string) { assert.equal(key, DEMO_STORAGE_KEY); return raw; },
    setItem(key: string, content: string) { assert.equal(key, DEMO_STORAGE_KEY); raw = content; },
  };
}

test("corrupted localStorage opens an empty board and reset writes a clean snapshot", () => {
  for (const raw of ["{bad json", '{"version":1,"state":{"items":null}}']) {
    const storage = makeStorage(raw);
    const store = createDemoStore(storage);
    assert.deepEqual(store.getSnapshot(), createEmptyDemoState());
    store.resetDemo();
    assert.deepEqual(JSON.parse(storage.getItem(DEMO_STORAGE_KEY)), { version: 1, state: createEmptyDemoState() });
  }
});

test("version zero data migrates and writes without losing seeded items", () => {
  const { eventLog, ...legacy } = createPrefilledDemoState(nowIst);
  assert.ok(eventLog.length);
  const storage = makeStorage(JSON.stringify({ version: 0, state: legacy }));
  const store = createDemoStore(storage);
  const persistedLegacy: unknown = JSON.parse(JSON.stringify({ ...legacy, eventLog: [] }));
  assert.deepEqual(store.getSnapshot(), persistedLegacy);
  assert.equal(JSON.parse(storage.getItem(DEMO_STORAGE_KEY)).version, 1);
});

test("create, route, confirm, reassign, status, and settle persist an audit trail", () => {
  const storage = makeStorage("");
  const store = createDemoStore(storage);
  const candidate = { title: "Pay bill", source: "text", confidence: 0.5, amount: 500, money_type: "bill" } as const;
  const item = store.createItem(candidate);
  assert.equal(item.status, "needs_confirmation");
  assert.throws(() => store.settleMoneyEntry(`${item.id}:money`));
  assert.throws(() => store.setItemStatus(item.id, "reminded"));
  store.routeItem(item.id, candidate);
  store.reassignItem(item.id, "arun");
  store.confirmItem(item.id);
  store.setItemStatus(item.id, "done");
  store.settleMoneyEntry(`${item.id}:money`);
  const saved = createDemoStore(storage).getSnapshot();
  assert.deepEqual(saved.eventLog.map((event) => event.action), [
    "create", "route", "route", "reassign", "confirm", "done", "settle",
  ]);
  assert.equal(saved.items[0].owner_id, "arun");
  assert.deepEqual(computeMoneySummary(saved.items, saved.moneyEntries), { totalPaid: 500, totalDue: 0 });
});

test("the demo remains usable when storage reads and writes throw", () => {
  const store = createDemoStore({
    getItem() { throw new DOMException("Storage access denied", "SecurityError"); },
    setItem() { throw new DOMException("Storage is full", "QuotaExceededError"); },
  });
  const item = store.createItem({ title: "Get groceries", source: "text" }, "Amma");
  store.setItemStatus(item.id, "done", "Amma");
  assert.equal(store.getSnapshot().items[0].status, "done");
  store.resetDemo();
  assert.deepEqual(store.getSnapshot().items, []);
});

test("demo undo restores the previous status and records the selected actor", () => {
  const store = createDemoStore();
  const before = store.createItem({ title: "Get groceries", source: "text" }, "Amma");
  store.setItemStatus(before.id, "done", "Amma");
  const [after] = store.getSnapshot().items;
  store.undoItemChange(before, after, "status", "Amma");
  assert.equal(store.getSnapshot().items[0].status, before.status);
  assert.equal(store.getSnapshot().eventLog.at(-1)?.action, "undo");
  assert.equal(store.getSnapshot().eventLog.at(-1)?.actor, "Amma");
});

test("adjusting a price cap records the change without adding to money totals", () => {
  const store = createDemoStore();
  const item = store.createItem({ title: "Plumber visit", source: "sample", money_type: "price_cap", amount: 2500 });
  const entryId = `${item.id}:money`;
  assert.throws(() => store.adjustMoneyEntry(entryId, "-500", "Appa"));
  store.adjustMoneyEntry(entryId, "3k", "Appa");
  const { items, moneyEntries, eventLog } = store.getSnapshot();
  assert.equal(moneyEntries[0].type, "price_cap");
  assert.equal(moneyEntries[0].amount, 3000);
  assert.equal(eventLog.at(-1)?.action, "adjust");
  assert.deepEqual(computeMoneySummary(items, moneyEntries), { totalPaid: 0, totalDue: 0 });
});

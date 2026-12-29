import assert from "node:assert/strict";
import test from "node:test";
import { canProfileViewItem } from "../lib/routing";
import { createDemoStore } from "../lib/store";
import { defaultOwnershipRules } from "../lib/types";
import { extractInputSchema } from "../lib/sarvam/contracts";

test("edited rules apply to new captures and re-routes, while money remains visible to its new owner", () => {
  const store = createDemoStore();
  const old = store.createItem({ title: "Buy groceries", source: "text" });
  store.updateOwnershipRules({ food: "appa", money: "amma" }, "Household");
  assert.equal(store.getSnapshot().items[0].owner_id, "amma");
  const food = store.createItem({ title: "Cook breakfast", source: "text" });
  const money = store.createItem({ title: "Pay electricity bill", source: "text", amount: 500 });
  assert.deepEqual([food.owner_id, food.route_reason], ["appa", "Rule: food -> Appa"]);
  assert.deepEqual([money.owner_id, money.route_reason], ["amma", "Rule: money -> Amma"]);
  assert.equal(money.visibility, "money_admin");
  assert.equal(canProfileViewItem(store.getSnapshot().profiles[0], money), true);
  assert.equal(canProfileViewItem(store.getSnapshot().profiles[2], money), false);
  const routed = store.routeItem(old.id, { title: old.title, source: old.source });
  assert.equal(routed.owner_id, "appa");
  const entry = store.getSnapshot().eventLog.find((event) => event.action === "rules");
  assert.equal(entry?.actor, "Household");
  assert.match(entry?.details ?? "", /food: Amma → Appa, money: Appa → Amma/);
});

test("explicit owners beat custom rules and sensitive items explain the confirmation gate", () => {
  const store = createDemoStore();
  store.updateOwnershipRules({ money: "amma", health: "arun" });
  const explicit = store.createItem({ title: "Arun, pay the bill", amount: 500, source: "voice" });
  assert.deepEqual([explicit.owner_id, explicit.route_reason], ["arun", 'Override: "Arun" mentioned']);
  const medicine = store.createItem({ title: "Medicine refill", source: "voice", confidence: 0.62 });
  assert.equal(medicine.route_reason, "Rule: health -> Arun | Confirm: low confidence (0.62)");
  const ambiguous = store.createItem({ title: "Amma or Arun pay the bill", source: "text", amount: 500 });
  assert.match(ambiguous.route_reason ?? "", /Confirm: ambiguous money\/health owner/);
});

test("missing and malformed rules migrate to defaults without dropping saved items", () => {
  const seed = createDemoStore();
  const item = seed.createItem({ title: "Get groceries", source: "text" });
  const saved = seed.getSnapshot();
  for (const invalid of [undefined, { ...defaultOwnershipRules, money: "stranger" }]) {
    let raw = JSON.stringify({ version: 1, state: { ...saved, household: { ...saved.household, ownership_rules: invalid } } });
    const reloaded = createDemoStore({ getItem: () => raw, setItem: (_key, json) => { raw = json; } }).getSnapshot();
    assert.deepEqual(reloaded.household.ownership_rules, defaultOwnershipRules);
    assert.equal(reloaded.items[0].id, item.id);
    assert.deepEqual(JSON.parse(raw).state.household.ownership_rules, defaultOwnershipRules);
  }
});

test("extract rejects unknown ownership rule values", () => {
  const input = { text: "Pay bill", active_profile_id: null, active_items: [], brief_language: "english", request_id: crypto.randomUUID() };
  assert.equal(extractInputSchema.safeParse({ ...input, ownership_rules: { ...defaultOwnershipRules, money: "not-in-household" } }).success, false);
  assert.equal(extractInputSchema.safeParse({ ...input, ownership_rules: { ...defaultOwnershipRules, money: "amma" } }).success, true);
});

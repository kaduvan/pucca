import assert from "node:assert/strict";
import test from "node:test";
import { formatFamilySummary, summaryScope } from "../lib/family-summary";
import { createEmptyDemoState } from "../lib/seed";
import type { EventLog, Item } from "../lib/types";

const at = "2027-01-02T18:30:00Z";
const base: Item = {
  id: "one", household_id: "home", title: "Cook dinner", category: "food_home", owner_id: "amma",
  status: "confirmed", visibility: "household", source: "text", created_at: at,
};

test("a family export excludes all restricted items, including done and carried items", () => {
  const active = { ...base, carry_count: 2 };
  const today = { ...base, id: "done", title: "Buy milk", status: "done" } as const;
  const yesterday = { ...today, id: "old", title: "Old completion" };
  const secret = { ...active, id: "secret", title: "Private salary", visibility: "money_admin" } as const;
  const assigned = { ...today, id: "assigned", title: "Private medicine", visibility: "assigned_only" } as const;
  const events: EventLog[] = [
    { id: "a", item_id: today.id, action: "done", at },
    { id: "b", item_id: yesterday.id, action: "done", at: "2027-01-02T18:29:59Z" },
    { id: "c", item_id: assigned.id, action: "done", at },
  ];
  const scope = summaryScope([active, today, yesterday, secret, assigned], events, at);
  const text = formatFamilySummary(scope, createEmptyDemoState().profiles, undefined, new Map(), false);
  assert.match(text, /Amma\n- Cook dinner/);
  assert.match(text, /Done today\n- Buy milk/);
  assert.match(text, /Carried forward\n- Cook dinner · 2×/);
  assert.match(text, /Sent from Pucca — confirm\/reply in your family group\.$/);
  assert.doesNotMatch(text, /Private salary|Private medicine|Old completion/);
});

test("family export keeps sections and original wording if title translation fails", () => {
  const first = { ...base, title: "Prepare\n dinner" };
  const second = { ...base, id: "two", title: "Buy milk", owner_id: "appa" };
  const text = formatFamilySummary(summaryScope([first, second], [], at), createEmptyDemoState().profiles,
    "ta-IN", new Map([["Buy milk", "பால் வாங்கவும்"]]), true);
  assert.match(text, /Amma\n- Prepare dinner/);
  assert.match(text, /Appa\n- பால் வாங்கவும்/);
  assert.match(text, /Some translations were unavailable/);
});

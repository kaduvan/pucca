"use client";

import { useSyncExternalStore } from "react";
import { resetJudgeProgress } from "./judge-steps";
import { z } from "zod";
import { canProfileViewItem, routeCandidate, type Candidate } from "./routing";
import { parseManualAmount, parseManualDue, settlementNoteSchema } from "./manual-edits";
import { snapshotItem, type ExtractResult } from "./sarvam/contracts";
import { createEmptyDemoState } from "./seed";
import { formatIstShort, getNowIst, tomorrowDueIst } from "./time";
import { demoStateSchema, ownershipRulesSchema, statusSchema, type DemoState, type EventLog, type Item, type OwnershipRules } from "./types";

export const DEMO_STORAGE_KEY = "pucca.demo";
const SCHEMA_VERSION = 1;

type DemoStorage = Pick<Storage, "getItem" | "setItem">;

const persistedStateSchema = z.object({
  version: z.literal(SCHEMA_VERSION),
  state: demoStateSchema,
});
const legacyStateSchema = z.object({
  version: z.literal(0),
  state: demoStateSchema.omit({ eventLog: true }).extend({ eventLog: demoStateSchema.shape.eventLog.optional() }),
});

function readState(storage?: DemoStorage): DemoState {
  try {
    const raw = storage?.getItem(DEMO_STORAGE_KEY);
    if (raw) {
      const data: unknown = JSON.parse(raw);
      const current = persistedStateSchema.safeParse(data);
      if (current.success) {
        const original = data as { state: { household: { ownership_rules?: unknown } } };
        if (!ownershipRulesSchema.safeParse(original.state.household.ownership_rules).success) {
          writeState(storage, current.data.state);
        }
        return current.data.state;
      }

      const legacy = legacyStateSchema.safeParse(data);
      if (legacy.success) {
        const state = { ...legacy.data.state, eventLog: legacy.data.state.eventLog ?? [] };
        writeState(storage, state);
        return state;
      }
    }
  } catch {
    // Corrupt or inaccessible browser storage falls back to a fresh demo.
  }
  return createEmptyDemoState();
}

function writeState(storage: DemoStorage | undefined, state: DemoState): void {
  try {
    storage?.setItem(DEMO_STORAGE_KEY, JSON.stringify({ version: SCHEMA_VERSION, state }));
  } catch {
    // The in-memory session still works when storage is unavailable or full.
  }
}

export function appendItemEvent(
  state: DemoState,
  event: Omit<EventLog, "id">,
): DemoState {
  const notes: Record<EventLog["action"], string> = {
    create: "Captured item.", route: "Routed item.", confirm: "Confirmed item.", reassign: "Changed owner.",
    status: "Changed status.", remind: "Recorded a reminder.", done: "Marked done.", cancel: "Cancelled item.",
    settle: "Settled payment.", adjust: "Updated amount.", undo: "Reverted the previous change.", reschedule: "Changed due date.",
    rules: "Updated household ownership rules.",
    carried_forward: "Moved to tomorrow.",
  };
  const logged = {
    ...event, id: crypto.randomUUID(), actor: event.actor?.trim() || "Pucca",
    details: event.details?.trim() || notes[event.action],
  };
  return { ...state, eventLog: [...state.eventLog, logged] };
}

function statusAction(status: Item["status"]): EventLog["action"] {
  if (status === "confirmed") return "confirm";
  if (status === "done") return "done";
  if (status === "cancelled") return "cancel";
  if (status === "reminded") return "remind";
  return "status";
}

function dueNote(before?: string, after?: string) {
  const previous = before ? `${formatIstShort(before)} IST` : "None";
  return after ? `Due date changed from ${previous} to ${formatIstShort(after)} IST.` : `Cleared due date (${previous}).`;
}

function carryPatch(item: Item, at: string): Item {
  if (item.status === "done" || item.status === "cancelled") throw new Error("Only open items can be carried forward.");
  return {
    ...item, due_at: tomorrowDueIst(item.due_at, at), carry_count: (item.carry_count ?? 0) + 1,
    last_carried_at: at,
    status: item.status === "overdue" ? (item.needs_confirmation_reason ? "needs_confirmation" : "confirmed") : item.status,
  };
}

function routeExplanation(item: Item, reason?: string, status = item.status, confirmation = item.needs_confirmation_reason) {
  const previous = item.route_reason?.split(" | Confirm: ");
  const base = reason ?? previous?.[0];
  const gate = status === "needs_confirmation" ? previous?.[1] ?? confirmation : undefined;
  return gate ? `${base ?? "Review ownership"} | Confirm: ${gate}` : base;
}

export function createDemoStore(storage?: DemoStorage) {
  let state = readState(storage);
  const listeners = new Set<() => void>();

  function commit(next: DemoState) {
    state = next;
    writeState(storage, state);
    listeners.forEach((listener) => listener());
  }

  function requireItem(itemId: string) {
    const item = state.items.find((entry) => entry.id === itemId);
    if (!item) throw new Error("Item does not exist.");
    return item;
  }

  function requireMoney(entryId: string) {
    const entry = state.moneyEntries.find((money) => money.id === entryId);
    if (!entry) throw new Error("Money entry does not exist.");
    return entry;
  }

  function editMoneyEntry(entryId: string, changes: { amount?: string; due?: string }, actor?: string) {
    const entry = requireMoney(entryId);
    const item = requireItem(entry.item_id);
    if (item.status === "cancelled") throw new Error("Cancelled entries cannot be edited.");
    const amount = changes.amount === undefined ? entry.amount : parseManualAmount(changes.amount);
    const due = changes.due === undefined ? item.due_at : parseManualDue(changes.due);
    const at = getNowIst();
    let next = state;
    if (amount !== entry.amount) {
      next = appendItemEvent({
        ...next, moneyEntries: next.moneyEntries.map((money) => money.id === entry.id ? { ...money, amount } : money),
      }, { item_id: item.id, action: "adjust", at, actor, details: `₹${entry.amount} → ₹${amount}` });
    }
    if (due !== item.due_at) {
      next = appendItemEvent({
        ...next, items: next.items.map((current) => current.id === item.id ? { ...current, due_at: due } : current),
      }, { item_id: item.id, action: "reschedule", at, actor, details: dueNote(item.due_at, due) });
    }
    if (next !== state) commit(next);
  }

  function replaceItem(item: Item, action: EventLog["action"], details?: string, actor?: string) {
    commit(appendItemEvent({
      ...state,
      items: state.items.map((entry) => entry.id === item.id ? item : entry),
    }, { item_id: item.id, action, at: getNowIst(), details, actor }));
  }

  function confirmItem(itemId: string, actor?: string) {
    const item = requireItem(itemId);
    if (item.status === "cancelled" || item.status === "done") {
      throw new Error("Only active items can be confirmed.");
    }
    if (item.status === "confirmed" && !item.needs_confirmation_reason) return;
    const sensitive = item.category === "money_bills" || item.category === "school_health" || Boolean(item.safety_note);
    if (sensitive && !item.owner_id) throw new Error("Assign an owner before confirming this item.");
    if (/Amount is (?:invalid|missing)/.test(item.needs_confirmation_reason ?? "")) {
      throw new Error("Update the amount before confirming this item.");
    }
    replaceItem({ ...item, status: "confirmed", needs_confirmation_reason: undefined,
      route_reason: routeExplanation(item, undefined, "confirmed") }, "confirm", undefined, actor);
  }

  return {
    getSnapshot: () => state,
    subscribe(listener: () => void) {
      listeners.add(listener);
      return () => { listeners.delete(listener); };
    },
    resetDemo() {
      commit(createEmptyDemoState());
      resetJudgeProgress();
    },
    updateOwnershipRules(partial: Partial<OwnershipRules>, actor?: string) {
      const submitted = ownershipRulesSchema.partial().parse(partial);
      const current = state.household.ownership_rules;
      const next = { ...current, ...submitted };
      const changes = (Object.keys(current) as (keyof OwnershipRules)[]).filter((rule) => current[rule] !== next[rule]);
      if (!changes.length) return;
      const name = (id: string) => state.profiles.find((profile) =>
        profile.id === id && profile.household_id === state.household.id)?.name.split("/")[0].trim();
      if (changes.some((rule) => !name(next[rule]))) throw new Error("Choose an owner from this household.");
      const details = changes.map((rule) => `${rule}: ${name(current[rule]) ?? current[rule]} → ${name(next[rule])}`).join(", ");
      commit(appendItemEvent({ ...state, household: { ...state.household, ownership_rules: next } },
        { item_id: state.household.id, action: "rules", actor, at: getNowIst(), details }));
    },
    applyExtraction(result: ExtractResult, actor: string, activeProfileId?: string, replaceItems?: readonly Item[]) {
      if (state.eventLog.some((event) => event.request_id === result.request_id)) return [];
      if (replaceItems && state.items !== replaceItems) throw new Error("The board changed during the sample. Run it again to replace the latest board.");
      if (replaceItems && (!result.actions.length || result.actions.some((action) => action.type !== "create_item"))) {
        throw new Error("The sample did not return a fresh set of cards.");
      }
      let next = replaceItems ? { ...state, items: [], moneyEntries: [],
        eventLog: state.eventLog.filter((entry) => entry.action === "rules") } : state;
      const affected: string[] = [];
      const at = getNowIst();
      const activeProfile = state.profiles.find((profile) => profile.id === activeProfileId);
      const event = (item_id: string, action: EventLog["action"], details?: string) => {
        next = appendItemEvent(next, { item_id, action, details, at, actor, request_id: result.request_id });
      };

      for (const action of result.actions) {
        if (action.type === "create_item") {
          if (next.items.some((item) => item.id === action.item.id)) continue;
          next = {
            ...next,
            items: [...next.items, action.item],
            moneyEntries: action.moneyEntry ? [...next.moneyEntries, action.moneyEntry] : next.moneyEntries,
          };
          event(action.item.id, "create");
          event(action.item.id, "route", action.item.owner_id);
          affected.push(action.item.id);
          continue;
        }

        const id = action.target.id;
        const current = next.items.find((item) => item.id === id);
        if (!current || (activeProfile && !canProfileViewItem(activeProfile, current)) ||
          JSON.stringify(snapshotItem(current, next.moneyEntries)) !== JSON.stringify(action.target)) {
          throw new Error("An item changed while Pucca was routing. Submit again to use the latest board.");
        }
        if (!Object.keys(action.patch).length && !action.money && !action.carry_forward) continue;
        const patched: Item = { ...current, ...action.patch };
        const updated = action.carry_forward ? carryPatch(patched, at) : patched;
        if (action.patch.status && action.patch.status !== "needs_confirmation") updated.needs_confirmation_reason = undefined;
        if (action.patch.owner_id || action.patch.status) {
          updated.route_reason = routeExplanation(current, action.patch.route_reason, updated.status, updated.needs_confirmation_reason);
        }
        next = { ...next, items: next.items.map((item) => item.id === id ? updated : item) };
        if (action.patch.owner_id) event(id, "reassign", `${action.patch.owner_id}: ${action.note}`);
        if (action.patch.status) event(id, statusAction(action.patch.status), action.note);
        if (action.patch.due_at) event(id, "reschedule", action.note);
        if (action.carry_forward) event(id, "carried_forward", `${action.note} ${dueNote(current.due_at, updated.due_at)}`);
        if (action.money) {
          const entry = next.moneyEntries.find((money) => money.item_id === id);
          const updatedEntry = { ...entry, ...action.money, id: entry?.id ?? `${id}:money`, item_id: id,
            person_name: entry?.person_name ?? current.related_person_name };
          next = {
            ...next,
            moneyEntries: entry
              ? next.moneyEntries.map((money) => money.id === entry.id ? updatedEntry : money)
              : [...next.moneyEntries, updatedEntry],
          };
          event(id, "adjust", action.note);
        }
        affected.push(id);
      }
      if (next !== state) commit(next);
      return affected;
    },
    createItem(candidate: Candidate, actor?: string): Item {
      const id = crypto.randomUUID();
      const nowIst = getNowIst();
      const { item, moneyEntry } = routeCandidate(candidate, state.profiles, {
        id, householdId: state.household.id, nowIst, ownership_rules: state.household.ownership_rules,
      });
      const created = appendItemEvent({
        ...state,
        items: [...state.items, item],
        moneyEntries: moneyEntry ? [...state.moneyEntries, moneyEntry] : state.moneyEntries,
      }, { item_id: id, action: "create", at: nowIst, actor });
      commit(appendItemEvent(created, {
        item_id: id, action: "route", at: nowIst, details: item.owner_id,
      }));
      return item;
    },
    routeItem(itemId: string, candidate: Candidate, actor?: string): Item {
      const previous = requireItem(itemId);
      if (previous.status === "done" || previous.status === "cancelled" ||
        state.moneyEntries.some((entry) => entry.item_id === itemId && entry.type === "settled")) {
        throw new Error("Closed items cannot be routed again.");
      }
      const nowIst = getNowIst();
      const { item, moneyEntry } = routeCandidate(candidate, state.profiles, {
        id: itemId, householdId: previous.household_id, nowIst, ownership_rules: state.household.ownership_rules,
      });
      const updated = { ...item, created_at: previous.created_at };
      const otherEntries = state.moneyEntries.filter((entry) => entry.item_id !== itemId);
      commit(appendItemEvent({
        ...state,
        items: state.items.map((entry) => entry.id === itemId ? updated : entry),
        moneyEntries: moneyEntry ? [...otherEntries, moneyEntry] : otherEntries,
      }, { item_id: itemId, action: "route", at: nowIst, details: updated.owner_id, actor }));
      return updated;
    },
    confirmItem,
    reassignItem(itemId: string, ownerId: string, actor?: string) {
      const item = requireItem(itemId);
      const owner = state.profiles.find((profile) => profile.id === ownerId && profile.household_id === item.household_id);
      if (!owner) throw new Error("The new owner must belong to the item's household.");
      if (owner.id === item.owner_id) return;
      const previous = state.profiles.find((profile) => profile.id === item.owner_id);
      replaceItem({ ...item, owner_id: owner.id, route_reason: routeExplanation(item, `Manual reassignment to ${owner.name.split("/")[0].trim()}`) }, "reassign",
        `Owner changed from ${previous?.name.split("/")[0].trim() ?? "unassigned"} to ${owner.name.split("/")[0].trim()}.`, actor);
    },
    carryItemToTomorrow(itemId: string, actor: string, now = new Date()) {
      const before = requireItem(itemId);
      const at = getNowIst(now);
      const updated = carryPatch(before, at);
      commit(appendItemEvent({ ...state, items: state.items.map((item) => item.id === itemId ? updated : item) },
        { item_id: itemId, action: "carried_forward", at, actor, details: dueNote(before.due_at, updated.due_at) }));
    },
    setItemStatus(itemId: string, status: Item["status"], actor?: string, note?: string) {
      statusSchema.parse(status);
      if (status === "confirmed") {
        confirmItem(itemId, actor);
        return;
      }
      const item = requireItem(itemId);
      if (item.status === status) return;
      if ((status === "reminded" || status === "done") &&
        (item.status === "needs_confirmation" || item.needs_confirmation_reason)) {
        throw new Error("Confirm this item before reminding or completing it.");
      }
      replaceItem({ ...item, status, route_reason: routeExplanation(item, undefined, status) }, statusAction(status),
        note ?? `Status changed from ${item.status.replaceAll("_", " ")} to ${status.replaceAll("_", " ")}.`, actor);
    },
    editDueDate(itemId: string, input: string, actor?: string) {
      const item = requireItem(itemId);
      if (item.status === "cancelled" || item.status === "done") throw new Error("Only active items can be rescheduled.");
      const due_at = parseManualDue(input);
      if (due_at !== item.due_at) {
        replaceItem({ ...item, due_at }, "reschedule", dueNote(item.due_at, due_at), actor);
      }
    },
    recordMissingAmount(itemId: string, input: string, actor?: string) {
      const item = requireItem(itemId);
      const reason = item.needs_confirmation_reason ?? "";
      const type = item.money_type_hint ?? routeCandidate({
        title: item.title, details: item.details, raw_span: item.raw_span, category: item.category, source: item.source,
      }, state.profiles, { id: item.id, householdId: item.household_id, nowIst: item.created_at,
        ownership_rules: state.household.ownership_rules }).item.money_type_hint;
      if (item.status !== "needs_confirmation" || !type || !/Amount is (?:invalid|missing)/.test(reason) ||
        state.moneyEntries.some((money) => money.item_id === item.id)) throw new Error("This item has no missing amount to record.");
      const amount = parseManualAmount(input);
      const updated = { ...item, money_type_hint: undefined,
        needs_confirmation_reason: reason.replace(/Amount is (?:invalid|missing)(?:\. )?/g, "").trim() || "Review the updated amount." };
      commit(appendItemEvent({
        ...state,
        items: state.items.map((current) => current.id === item.id ? updated : current),
        moneyEntries: [...state.moneyEntries, { id: `${item.id}:money`, item_id: item.id, type, amount }],
      }, { item_id: item.id, action: "adjust", at: getNowIst(), actor, details: `Recorded ₹${amount} for ${type.replaceAll("_", " ")}.` }));
    },
    undoItemChange(before: Item, after: Item, field: "status" | "owner_id", actor?: string, expectedEventId?: string) {
      const current = requireItem(before.id);
      const last = state.eventLog.findLast((event) => event.item_id === before.id);
      if (current[field] !== after[field] || (expectedEventId && last?.id !== expectedEventId)) {
        throw new Error("This item has changed since that action.");
      }
      replaceItem({ ...current, [field]: before[field], route_reason: before.route_reason }, "undo",
        field === "status" ? `Restored status to ${before.status.replaceAll("_", " ")}.` : "Restored the previous owner.", actor);
    },
    settleMoneyEntry(entryId: string, actor?: string, note = "") {
      const entry = requireMoney(entryId);
      if (entry.type === "advance" || entry.type === "price_cap" || entry.type === "settled") {
        throw new Error("Only outstanding entries can be settled.");
      }
      const item = requireItem(entry.item_id);
      if (item.status === "cancelled" || item.status === "needs_confirmation") {
        throw new Error("Confirm this item before settling its payment.");
      }
      const validated = settlementNoteSchema.safeParse(note);
      if (!validated.success) throw new Error("Keep the settlement note to 240 characters.");
      const at = getNowIst();
      const settlement_note = validated.data || "Payment settled.";
      const settled_from = entry.type;
      commit(appendItemEvent({
        ...state,
        moneyEntries: state.moneyEntries.map((money) => money.id === entryId
          ? { ...money, type: "settled", settled_at: at, settlement_note, settled_from } : money),
      }, { item_id: entry.item_id, action: "settle", at, details: `₹${entry.amount} settled. ${settlement_note}`, actor }));
    },
    editMoneyEntry,
    adjustMoneyEntry(entryId: string, input: string, actor?: string) {
      editMoneyEntry(entryId, { amount: input }, actor);
    },
  };
}

const serverStore = createDemoStore();
let browserStore: ReturnType<typeof createDemoStore> | undefined;

function getStore() {
  if (typeof window === "undefined") return serverStore;
  if (!browserStore) {
    let storage: Storage | undefined;
    try {
      storage = window.localStorage;
    } catch {
      // Browser policy can disable access to localStorage itself.
    }
    browserStore = createDemoStore(storage);
  }
  return browserStore;
}

export function useDemoStore() {
  const store = getStore();
  const state = useSyncExternalStore(store.subscribe, store.getSnapshot, serverStore.getSnapshot);
  return { ...store, state };
}

const serverReady = () => false;
const browserReady = () => true;
const subscribeReady = () => () => {};

export function useDemoHydrated() {
  return useSyncExternalStore(subscribeReady, browserReady, serverReady);
}

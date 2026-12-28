"use client";

import { useSyncExternalStore } from "react";
import { z } from "zod";
import { routeCandidate, type Candidate } from "./routing";
import { createEmptyDemoState } from "./seed";
import { getNowIst } from "./time";
import { demoStateSchema, statusSchema, type DemoState, type EventLog, type Item } from "./types";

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
      if (current.success) return current.data.state;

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
  return { ...state, eventLog: [...state.eventLog, { ...event, id: crypto.randomUUID() }] };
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

  function replaceItem(item: Item, action: EventLog["action"], details?: string) {
    commit(appendItemEvent({
      ...state,
      items: state.items.map((entry) => entry.id === item.id ? item : entry),
    }, { item_id: item.id, action, at: getNowIst(), details }));
  }

  function confirmItem(itemId: string) {
    const item = requireItem(itemId);
    if (item.status === "cancelled" || item.status === "done") {
      throw new Error("Only active items can be confirmed.");
    }
    const sensitive = item.category === "money_bills" || item.category === "school_health" || Boolean(item.safety_note);
    if (sensitive && !item.owner_id) throw new Error("Assign an owner before confirming this item.");
    if (/Amount is (?:invalid|missing)/.test(item.needs_confirmation_reason ?? "")) {
      throw new Error("Update the amount before confirming this item.");
    }
    replaceItem({ ...item, status: "confirmed", needs_confirmation_reason: undefined }, "confirm");
  }

  return {
    getSnapshot: () => state,
    subscribe(listener: () => void) {
      listeners.add(listener);
      return () => { listeners.delete(listener); };
    },
    resetDemo() {
      commit(createEmptyDemoState());
    },
    createItem(candidate: Candidate): Item {
      const id = crypto.randomUUID();
      const nowIst = getNowIst();
      const { item, moneyEntry } = routeCandidate(candidate, state.profiles, {
        id, householdId: state.household.id, nowIst,
      });
      const created = appendItemEvent({
        ...state,
        items: [...state.items, item],
        moneyEntries: moneyEntry ? [...state.moneyEntries, moneyEntry] : state.moneyEntries,
      }, { item_id: id, action: "create", at: nowIst });
      commit(appendItemEvent(created, {
        item_id: id, action: "route", at: nowIst, details: item.owner_id,
      }));
      return item;
    },
    routeItem(itemId: string, candidate: Candidate): Item {
      const previous = requireItem(itemId);
      if (previous.status === "done" || previous.status === "cancelled" ||
        state.moneyEntries.some((entry) => entry.item_id === itemId && entry.type === "settled")) {
        throw new Error("Closed items cannot be routed again.");
      }
      const nowIst = getNowIst();
      const { item, moneyEntry } = routeCandidate(candidate, state.profiles, {
        id: itemId, householdId: previous.household_id, nowIst,
      });
      const updated = { ...item, created_at: previous.created_at };
      const otherEntries = state.moneyEntries.filter((entry) => entry.item_id !== itemId);
      commit(appendItemEvent({
        ...state,
        items: state.items.map((entry) => entry.id === itemId ? updated : entry),
        moneyEntries: moneyEntry ? [...otherEntries, moneyEntry] : otherEntries,
      }, { item_id: itemId, action: "route", at: nowIst, details: updated.owner_id }));
      return updated;
    },
    confirmItem,
    reassignItem(itemId: string, ownerId: string) {
      const item = requireItem(itemId);
      const owner = state.profiles.find((profile) => profile.id === ownerId && profile.household_id === item.household_id);
      if (!owner) throw new Error("The new owner must belong to the item's household.");
      replaceItem({ ...item, owner_id: owner.id }, "reassign", owner.id);
    },
    setItemStatus(itemId: string, status: Item["status"]) {
      statusSchema.parse(status);
      if (status === "confirmed") {
        confirmItem(itemId);
        return;
      }
      const item = requireItem(itemId);
      if ((status === "reminded" || status === "done") &&
        (item.status === "needs_confirmation" || item.needs_confirmation_reason)) {
        throw new Error("Confirm this item before reminding or completing it.");
      }
      replaceItem({ ...item, status }, "status", status);
    },
    settleMoneyEntry(entryId: string) {
      const entry = state.moneyEntries.find((entry) => entry.id === entryId);
      if (!entry) throw new Error("Money entry does not exist.");
      if (entry.type === "advance" || entry.type === "price_cap" || entry.type === "settled") {
        throw new Error("Only outstanding entries can be settled.");
      }
      const item = requireItem(entry.item_id);
      if (item.status === "cancelled" || item.status === "needs_confirmation") {
        throw new Error("Confirm this item before settling its payment.");
      }
      commit(appendItemEvent({
        ...state,
        moneyEntries: state.moneyEntries.map((money) => money.id === entryId ? { ...money, type: "settled" } : money),
      }, { item_id: entry.item_id, action: "settle", at: getNowIst(), details: entryId }));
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

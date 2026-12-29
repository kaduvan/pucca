import assert from "node:assert/strict";
import test, { type TestContext } from "node:test";
import { POST as extract } from "../app/api/sarvam/extract/route";
import { POST as brief } from "../app/api/sarvam/brief/route";
import { computeMoneySummary } from "../lib/money";
import { snapshotItem, type ExtractInput, type ExtractResult } from "../lib/sarvam/contracts";
import { medicalReminderOnly } from "../lib/sarvam/prompts";
import { createDemoStore } from "../lib/store";

function setKey(t: TestContext, key?: string) {
  const previous = process.env.SARVAM_API_KEY;
  if (key === undefined) delete process.env.SARVAM_API_KEY;
  else process.env.SARVAM_API_KEY = key;
  t.after(() => {
    if (previous === undefined) delete process.env.SARVAM_API_KEY;
    else process.env.SARVAM_API_KEY = previous;
  });
}

function request(body: unknown) {
  return new Request("http://localhost/api/sarvam", { method: "POST", body: JSON.stringify(body) });
}

function input(text: string, store = createDemoStore()): ExtractInput {
  const { items, moneyEntries } = store.getSnapshot();
  return {
    text, active_profile_id: "appa", brief_language: "tanglish", request_id: crypto.randomUUID(),
    active_items: items.map((item) => snapshotItem(item, moneyEntries)),
  };
}

function create(raw_span: string, clean_text: string, category: string, rest = {}) {
  return {
    type: "create_item", raw_span, clean_text, category, suggested_owner_profile_id: null,
    explicit_name_mentioned: null, related_person_name: null, amount: null, money_type: null,
    due_iso: null, remind_iso: null, confidence: 0.96, needs_confirmation_reason: null, ...rest,
  };
}

function actions(...values: object[]) {
  return { intent: "actions", actions: values, spoken_reply: "Sonna velaigal route panniten.", clarify_question: null };
}

function provider(value: object | string) {
  return Response.json({ choices: [{ finish_reason: "stop", message: {
    content: typeof value === "string" ? value : JSON.stringify(value),
  } }] });
}

test("validates input and returns a clean 500 when the server has no key", async (t) => {
  setKey(t);
  const fetch = t.mock.method(globalThis, "fetch", () => { throw new Error("Unexpected provider call"); });
  const tooLong = await extract(request(input("x".repeat(1501))));
  assert.equal(tooLong.status, 400);
  assert.equal((await tooLong.json()).error.code, "INVALID_INPUT");
  const result = await extract(request({ ...input("Pay for groceries"), source: "notice" }));
  assert.equal(result.status, 500);
  assert.equal((await result.json()).error.code, "API_ERROR");
  assert.equal(fetch.mock.callCount(), 0);
});

test("the live Hinglish sample preserves the stated school fee when the model omits the amount", async (t) => {
  setKey(t, "test-key");
  const fee = "School fees Friday ko 500 rupees dena hai";
  const spans = ["Cook kal nahi aayegi", "Maid ko 2,000 advance de diya", fee,
    "Dadi ki dawai aaj khatam ho jayegi", "Plumber shaam 6 baje aayega, 2,500 se zyada mat dena"];
  t.mock.method(globalThis, "fetch", async () => provider(actions(
    ...spans.map((span) => create(span, span, "school_health")),
  )));
  const store = createDemoStore();
  const payload = { ...input(spans.join(". "), store), source: "sample", active_items: [] };
  const response = await extract(request(payload));
  assert.equal(response.status, 200);
  const result: ExtractResult = await response.json();
  store.applyExtraction(result, "Appa", "appa");
  assert.ok(store.getSnapshot().moneyEntries.some((entry) => entry.type === "due" && entry.amount === 500));
});

test("Tanglish dump routes a mixed batch, applies it once, and keeps the cap out of totals", async (t) => {
  setKey(t, "test-key");
  const store = createDemoStore();
  const medicine = store.createItem({ title: "Paati medicine refill", source: "sample", confidence: 0.6 });
  const food = "Amma, breakfast-ku groceries vangidu";
  const advance = "Appa, cook advance 2,000 kuduthuten";
  const cap = "Plumber-ku 2,500-ku mela kudukaadha";
  const payload = input(`${food}. ${advance}. ${cap}. Medicine order panniyaachu`, store);
  const mock = t.mock.method(globalThis, "fetch", async (url: string, init: RequestInit) => {
    assert.equal(url, "https://api.sarvam.ai/v2/chat/completions");
    assert.equal(init.method, "POST");
    assert.equal(new Headers(init.headers).get("api-subscription-key"), "test-key");
    assert.equal(new Headers(init.headers).get("Content-Type"), "application/json");
    assert.ok(init.signal);
    const body = JSON.parse(String(init.body));
    assert.equal(body.model, "sarvam-105b");
    assert.equal(body.reasoning_effort, null);
    assert.equal(body.response_format.type, "json_schema");
    assert.equal(body.response_format.json_schema.strict, true);
    assert.match(body.messages.at(-1).content, /current_ist_iso|day_of_week/);
    return provider("Model response:\n```json\n" + JSON.stringify(actions(
      create(food, "Buy groceries for breakfast", "food_home"),
      create(advance, "Cook advance", "money_bills", { amount: 2000, money_type: "advance" }),
      create(cap, "Plumber spending cap", "people_services", { amount: 2500, money_type: "due" }),
      { type: "update_item", target_item_id: medicine.id, new_status: "done", note: "Medicine ordered" },
    )) + "\n```");
  });

  const [first, replay] = await Promise.all([extract(request(payload)), extract(request(payload))]);
  assert.equal(first.status, 200);
  const result: ExtractResult = await first.json();
  assert.deepEqual(await replay.json(), result);
  assert.equal(mock.mock.callCount(), 1);
  assert.equal((await extract(request({ ...payload, text: "Changed text" }))).status, 409);
  assert.equal(result.request_id, payload.request_id);
  assert.ok(result.metadata.extract_ms >= 0);
  assert.equal(store.applyExtraction(result, "Appa", "appa").length, 4);
  assert.deepEqual(store.applyExtraction(result, "Appa", "appa"), []);
  const state = store.getSnapshot();
  assert.equal(state.items.length, 4);
  assert.equal(state.items.find((item) => item.id === medicine.id)?.status, "done");
  assert.deepEqual(state.items.slice(1).map((item) => item.owner_id), ["amma", "appa", "appa"]);
  assert.ok(state.eventLog.filter((event) => event.request_id === payload.request_id).every((event) => event.actor === "Appa"));
  assert.deepEqual(computeMoneySummary(state.items, state.moneyEntries), { totalPaid: 2000, totalDue: 0 });
});

test("explicit plumber reassignment updates the existing card and preserves the amount", async (t) => {
  setKey(t, "test-key");
  const store = createDemoStore();
  const item = store.createItem({ title: "Plumber balance payment", source: "sample", category: "money_bills", amount: 500 });
  t.mock.method(globalThis, "fetch", async () => provider(actions({
    type: "update_item", target_item_id: item.id, new_owner_profile_id: "appa", note: "Speaker requested a different owner",
  })));
  const response = await extract(request(input("Plumber money Appa kitta illa, Arun kitta podu", store)));
  assert.equal(response.status, 200);
  store.applyExtraction(await response.json(), "Appa", "appa");
  const state = store.getSnapshot();
  assert.equal(state.items.length, 1);
  assert.equal(state.items[0].owner_id, "arun");
  assert.equal(state.moneyEntries[0].amount, 500);
});

test("standalone medicine completion changes the existing item and rejects a stale update", async (t) => {
  setKey(t, "test-key");
  const store = createDemoStore();
  const item = store.createItem({ title: "Medicine order", source: "sample" });
  t.mock.method(globalThis, "fetch", async () => provider(actions({
    type: "update_item", target_item_id: item.id, new_status: "done", note: "Medicine ordered",
  })));
  const response = await extract(request(input("Medicine order panniyaachu", store)));
  const result = await response.json();
  assert.equal(response.status, 200);
  store.reassignItem(item.id, "arun");
  assert.throws(() => store.applyExtraction(result, "Appa", "appa"), /changed/);
  store.reassignItem(item.id, "paati");
  store.applyExtraction(result, "Appa", "appa");
  assert.equal(store.getSnapshot().items[0].status, "done");
});

test("gibberish clarifies, and a dosage question returns no actions without calling Sarvam", async (t) => {
  setKey(t, "test-key");
  const mock = t.mock.method(globalThis, "fetch", async () => provider({
    intent: "clarify", actions: [], spoken_reply: "Puriyala.", clarify_question: "Enna task add pannanum?",
  }));
  const ambiguous = await extract(request(input("jhgfd zzz 7wqxx")));
  assert.equal((await ambiguous.json()).intent, "clarify");
  const medical = await extract(request(input("What dose of paracetamol for Paati?")));
  const result = await medical.json();
  assert.equal(result.intent, "out_of_scope");
  assert.equal(result.spoken_reply, medicalReminderOnly);
  assert.deepEqual(result.actions, []);
  assert.equal(mock.mock.callCount(), 1);
});

test("repairs bad JSON once and asks about an unclear edit without mutating an old task", async (t) => {
  setKey(t, "test-key");
  let calls = 0;
  t.mock.method(globalThis, "fetch", async (_url: string, init: RequestInit) => {
    calls++;
    if (calls === 1) return provider("not JSON");
    assert.match(String(init.body), /failed validation/);
    return provider(actions({ type: "update_item", target_item_id: "unknown-item", new_owner_profile_id: "stranger", note: "Move it" }));
  });
  const result = await extract(request(input("Reassign the electricity bill")));
  assert.equal(result.status, 200);
  const reply: ExtractResult = await result.json();
  assert.equal(reply.intent, "clarify");
  assert.equal(reply.metadata.mode, "suggested");
  assert.deepEqual(reply.actions, []);
  assert.equal(calls, 2);
});

test("maps rate limits and timeouts, and falls back to an Evening Brief template", async (t) => {
  setKey(t, "test-key");
  const mock = t.mock.method(globalThis, "fetch", async () => new Response(null, { status: 429 }));
  const limited = await extract(request({ ...input("Pay the bill"), source: "notice" }));
  assert.equal(limited.status, 429);
  assert.equal((await limited.json()).error.code, "RATE_LIMIT");
  const timeout = AbortSignal.timeout.bind(AbortSignal);
  t.mock.method(AbortSignal, "timeout", (ms: number) => ms === 15_000 ? AbortSignal.abort() : timeout(ms));
  const timedOut = await extract(request({ ...input("Pay the electricity bill"), source: "notice" }));
  assert.equal(timedOut.status, 504);
  assert.equal((await timedOut.json()).error.code, "TIMEOUT");
  const fallback = await brief(request({ brief_language: "english", done: [], pending: [], unconfirmed: [], tomorrow: [] }));
  assert.equal(fallback.status, 200);
  assert.deepEqual(await fallback.json(), {
    spoken_reply: "Today you finished 0 tasks and have 0 pending. There are 0 to confirm and 0 due tomorrow.",
    source: "fallback",
  });
  assert.equal(mock.mock.callCount(), 1);
});

test("an unusable model reply suggests reviewable tasks using defaults without setup", async (t) => {
  setKey(t, "test-key");
  const mock = t.mock.method(globalThis, "fetch", async () => provider("not valid actions"));
  const response = await extract(request(input("Buy groceries tomorrow. Call the plumber.")));
  assert.equal(response.status, 200);
  const reply: ExtractResult = await response.json();
  assert.equal(reply.metadata.mode, "suggested");
  assert.deepEqual(reply.actions.map((action) => action.type === "create_item" && [action.item.owner_id, action.item.status]), [
    ["amma", "needs_confirmation"], ["appa", "needs_confirmation"],
  ]);
  assert.equal(mock.mock.callCount(), 2);
});

test("offline suggestions keep amounts out of the ledger and do not guess medical instructions", async (t) => {
  setKey(t);
  const response = await extract(request(input("Pay school fees ₹500. Give Paati two tablets.")));
  assert.equal(response.status, 200);
  const reply: ExtractResult = await response.json();
  assert.equal(reply.metadata.mode, "suggested");
  assert.equal(reply.actions.length, 1);
  const [action] = reply.actions;
  assert.equal(action.type, "create_item");
  if (action.type === "create_item") {
    assert.match(action.item.title, /₹500/);
    assert.equal(action.item.visibility, "money_admin");
    assert.equal(action.item.status, "needs_confirmation");
    assert.equal(action.moneyEntry, undefined);
  }
});

test("the brief endpoint returns speech-friendly model text", async (t) => {
  setKey(t, "test-key");
  t.mock.method(globalThis, "fetch", async () => provider({ spoken_reply: "You finished your school task. The ₹500 bill is due tomorrow." }));
  const response = await brief(request({ brief_language: "english", done: [], pending: [], unconfirmed: [], tomorrow: [] }));
  assert.deepEqual(await response.json(), {
    spoken_reply: "You finished your school task. The 500 rupees bill is due tomorrow.",
    source: "sarvam",
  });
});

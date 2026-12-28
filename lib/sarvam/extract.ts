import { z, ZodError } from "zod";
import { createEmptyDemoState } from "../seed";
import { routeCandidate, routeItemUpdate } from "../routing";
import { getNowIst } from "../time";
import { completeChat, requireSarvamKey, SarvamError } from "./client";
import { extractionSchema, type ExtractInput, type ExtractResult } from "./contracts";
import { extractionMessages, medicalReminderOnly, repairInstruction } from "./prompts";

const { household, profiles } = createEmptyDemoState();
const outputSchema = z.toJSONSchema(extractionSchema);
delete outputSchema.$schema;
const badModel = () => new SarvamError("BAD_MODEL_JSON", 502, "Sarvam could not produce valid household actions. Try rephrasing.");

function normalize(text: string) {
  return text.normalize("NFKC").trim().toLowerCase().replace(/\s+/g, " ");
}

function isMedicalAdvice(text: string) {
  return /\b(?:what|which|how (?:much|many)|recommend|suggest|should|can i|is it safe)\b.{0,100}\b(?:dosage|dose|tablets?|paracetamol|symptoms?|diagnosis)\b/i.test(text) ||
    /\b(?:diagnose|prescribe|kya dose|kitni (?:dawai|goli)|enna dose|evlo dose)\b/i.test(text);
}

function extractObject(content: string): unknown {
  const start = content.indexOf("{");
  if (start < 0 || content.length > 32_000) throw badModel();
  let depth = 0;
  let inString = false;
  let escaped = false;
  for (let index = start; index < content.length; index++) {
    const char = content[index];
    if (escaped) {
      escaped = false;
    } else if (inString && char === "\\") {
      escaped = true;
    } else if (char === '"') {
      inString = !inString;
    } else if (!inString) {
      if (char === "{") depth++;
      if (char === "}" && --depth === 0) return JSON.parse(content.slice(start, index + 1));
    }
  }
  throw badModel();
}

function validateExtraction(content: string, input: ExtractInput, nowIst: string) {
  const result = extractionSchema.parse(extractObject(content));
  const updateCount = result.actions.filter((action) => action.type === "update_item").length;
  const updates = new Set<string>();
  const createKeys = new Set<string>();
  const actions: ExtractResult["actions"] = result.actions.map((action, index) => {
    if (action.type === "update_item") {
      const target = input.active_items.find((item) => item.id === action.target_item_id);
      if (!target || updates.has(target.id)) throw badModel();
      updates.add(target.id);
      return routeItemUpdate(action, target, profiles, updateCount === 1 ? input.text : undefined);
    }

    const span = normalize(action.raw_span);
    if (!normalize(input.text).includes(span) ||
      /\bkitta illa\b.*\bkitta podu\b|\b(?:panniyaachu|panniyachu|mark .+ done|reassign)\b/i.test(span)) throw badModel();

    const key = [action.category, normalize(action.clean_text), action.due_iso].join("|");
    if (createKeys.has(key) || input.active_items.some((item) => item.status !== "cancelled" &&
      item.category === action.category && normalize(item.clean_text) === normalize(action.clean_text) &&
      (!action.due_iso || action.due_iso === item.due_at))) throw badModel();
    createKeys.add(key);

    return { type: "create_item", ...routeCandidate({
      title: action.clean_text,
      raw_span: action.raw_span,
      category: action.category,
      source: input.source ?? "text",
      confidence: action.confidence,
      amount: action.amount ?? undefined,
      money_type: action.money_type ?? undefined,
      due_at: action.due_iso ?? undefined,
      remind_at: action.remind_iso ?? undefined,
      related_person_name: action.related_person_name?.trim() || undefined,
      needs_confirmation_reason: action.needs_confirmation_reason?.trim() || undefined,
    }, profiles, {
      id: `${input.request_id}:${index}`, householdId: household.id, nowIst,
    }) };
  });
  return { ...result, actions };
}

export async function extractHouseholdActions(input: ExtractInput): Promise<ExtractResult> {
  const key = requireSarvamKey();
  const start = performance.now();
  if (isMedicalAdvice(input.text)) return {
    intent: "out_of_scope", actions: [], spoken_reply: medicalReminderOnly, clarify_question: null,
    request_id: input.request_id, metadata: { extract_ms: Math.round(performance.now() - start) },
  };

  const nowIst = getNowIst();
  const messages = extractionMessages(input, profiles, nowIst);
  const signal = AbortSignal.timeout(15_000);
  let repair = repairInstruction;

  for (const attempt of [0, 1]) {
    try {
      const content = await completeChat(key, attempt ? [messages[0], repair, ...messages.slice(1)] : messages,
        { signal, maxTokens: 1500, schema: attempt ? undefined : { name: "household_actions", schema: outputSchema } });
      const result = validateExtraction(content, input, nowIst);
      // The model describes proposed actions. Pucca is the source of truth for successful writes.
      return { ...result, request_id: input.request_id, metadata: { extract_ms: Math.round(performance.now() - start) } };
    } catch (error) {
      if (error instanceof SarvamError && error.code !== "BAD_MODEL_JSON") throw error;
      if (attempt === 1) throw badModel();
      if (error instanceof ZodError) {
        const hints = error.issues.slice(0, 6).map((issue) => issue.path.join(".")).join(", ");
        repair = { ...repairInstruction, content: `${repairInstruction.content} Check these invalid or missing output fields: ${hints}.` };
      }
    }
  }
  throw badModel();
}

const idempotencyWindowMs = 5 * 60_000;
const maxCachedRequests = 128;
const requests = new Map<string, { input: string; result: Promise<ExtractResult>; expires: number }>();

export function extractOnce(input: ExtractInput): Promise<ExtractResult> {
  const now = Date.now();
  for (const [id, request] of requests) {
    if (request.expires <= now) requests.delete(id);
  }

  const fingerprint = JSON.stringify(input);
  const previous = requests.get(input.request_id);
  if (previous) {
    if (previous.input !== fingerprint) throw new SarvamError("INVALID_INPUT", 409, "This request ID already belongs to another dump.");
    return previous.result;
  }
  if (requests.size >= maxCachedRequests) throw new SarvamError("RATE_LIMIT", 429, "Too many recent requests. Try again shortly.");

  const result = extractHouseholdActions(input);
  const entry = { input: fingerprint, result, expires: now + idempotencyWindowMs };
  requests.set(input.request_id, entry);
  void result.catch(() => { if (requests.get(input.request_id) === entry) requests.delete(input.request_id); });
  return result;
}

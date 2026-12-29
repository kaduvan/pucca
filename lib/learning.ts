import { getNowIst } from "./time";
import {
  categorySchema, learnedPreferenceSchema, moneyTypeSchema, patternKeySchema, profileIdSchema,
  type DemoState, type FeedbackEvent, type FeedbackField, type Item, type LearnedPreference,
  type LearnedRule, type ProfileId,
} from "./types";

const keywords = [
  ["school fees", /\bschool fees?\b/], ["electricity bill", /\b(?:electricity|electric|power) bills?\b/],
  ["plumber", /\bplumbers?\b/], ["maid", /\bmaids?\b/], ["cook", /\bcook\b/],
  ["pharmacy", /\bpharmac(?:y|ies)\b/], ["medicine", /\b(?:medicines?|dawai|dawa|dava|tablets?)\b/],
  ["groceries", /\bgrocer(?:y|ies)\b/], ["breakfast", /\bbreakfast\b/], ["repair", /\brepairs?\b/],
  ["udhaar", /\budhaar\b/], ["advance", /\badvances?\b/], ["school", /\bschool\b/],
] as const;
const genericNames = new Set(["thing", "things", "task", "item", "call", "today", "tomorrow", "unknown", "none", "someone", "person", "family", "some", "something"]);

function normalize(text: string) {
  return text.normalize("NFKC").toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();
}

export function extractPatternKey(item: Pick<Item, "title" | "raw_span" | "related_person_name">): string | null {
  const name = normalize(item.related_person_name ?? "");
  if (patternKeySchema.safeParse(name).success && name.split(" ").some((word) => /[a-z]/.test(word) && !genericNames.has(word)) &&
    !profileIdSchema.safeParse(name).success) return name;
  const text = normalize([item.raw_span, item.title].filter(Boolean).join(" "));
  return keywords.find(([, match]) => match.test(text))?.[0] ?? null;
}

export function feedbackActor(state: DemoState, actor?: string): ProfileId {
  const name = actor?.trim().toLowerCase();
  const profile = state.profiles.find(({ id, name: label }) => id === name || label.split("/")[0].trim().toLowerCase() === name);
  const id = profileIdSchema.safeParse(profile?.id ?? state.profiles.find(({ role }) => role === "admin")?.id);
  return id.success ? id.data : "appa";
}

function summarize(events: FeedbackEvent[], older?: LearnedRule["older_feedback"]) {
  const corrections = events.filter((event) => event.signal === "corrected" && event.field !== "amount");
  const latest = (field: FeedbackField) => corrections.findLast((event) => event.field === field)?.final_value;
  const owner = profileIdSchema.safeParse(latest("owner"));
  const category = categorySchema.safeParse(latest("category"));
  const moneyType = moneyTypeSchema.exclude(["settled"]).safeParse(latest("money_type"));
  return {
    preferred_owner: owner.data ?? older?.preferred_owner,
    preferred_category: category.data ?? older?.preferred_category,
    preferred_money_type: moneyType.data ?? older?.preferred_money_type,
    accept_count: (older?.accept_count ?? 0) + events.filter((event) => event.signal === "accepted").length,
    correction_count: (older?.correction_count ?? 0) + corrections.length,
    updated_at: events.at(-1)?.timestamp ?? older?.updated_at,
  };
}

function rebuildRules(rules: readonly LearnedRule[], feedback: readonly FeedbackEvent[], dropped: FeedbackEvent[] = []) {
  return rules.flatMap((rule): LearnedRule[] => {
    const belongs = (event: FeedbackEvent) => event.rule_id === rule.id && !event.reverted;
    const archived = summarize(dropped.filter(belongs), rule.older_feedback);
    const older_feedback = archived.updated_at ? { ...archived, updated_at: archived.updated_at } : undefined;
    const summary = summarize(feedback.filter(belongs), older_feedback);
    if (!summary.correction_count || !summary.updated_at) return [];
    return [{ ...rule, ...summary, older_feedback, updated_at: summary.updated_at }];
  }).sort((a, b) => Date.parse(b.updated_at) - Date.parse(a.updated_at)).slice(0, 30);
}

function appendFeedback(state: DemoState, item: Item, events: FeedbackEvent[], rules = state.learned_rules): DemoState {
  if (!events.length) return state;
  const entries = [...state.feedback_log, ...events];
  const feedback_log = entries.slice(-200);
  const dropped = entries.slice(0, -200);
  const reviewed = [...new Set([...(state.items.find(({ id }) => id === item.id)?.feedback_reviewed ?? []),
    ...events.map(({ field }) => field)])];
  return {
    ...state, feedback_log, learned_rules: rebuildRules(rules, feedback_log, dropped),
    items: state.items.map((entry) => entry.id === item.id ? { ...entry, feedback_reviewed: reviewed } : entry),
  };
}

export function recordAcceptance(state: DemoState, item: Item, actor: ProfileId, timestamp = getNowIst()): DemoState {
  const pattern_key = extractPatternKey(item) ?? "";
  const rule_id = state.learned_rules.find((rule) => rule.pattern_key === pattern_key)?.id;
  const money = state.moneyEntries.find((entry) => entry.item_id === item.id);
  const values = {
    owner: item.owner_id, category: item.category,
    money_type: money?.settled_from ?? money?.type ?? item.money_type_hint, amount: money?.amount,
  } satisfies Record<FeedbackField, string | number | undefined>;
  const events: FeedbackEvent[] = [];
  for (const field of Object.keys(values) as FeedbackField[]) {
    const value = values[field];
    if (value === undefined || item.feedback_reviewed?.includes(field) ||
      state.feedback_log.some((event) => event.item_id === item.id && event.field === field && !event.reverted)) continue;
    events.push({
      id: crypto.randomUUID(), item_id: item.id, signal: "accepted", field, pattern_key,
      predicted_value: String(value), final_value: String(value), actor, timestamp, rule_id,
    });
  }
  return appendFeedback(state, item, events);
}

export function recordCorrection(
  state: DemoState, item: Item, field: FeedbackField, oldValue: string | number | undefined,
  newValue: string | number, actor: ProfileId, timestamp = getNowIst(),
): DemoState {
  if (oldValue === newValue) return state;
  const pattern_key = extractPatternKey(item) ?? "";
  const existing = state.learned_rules.find((rule) => rule.pattern_key === pattern_key);
  const makesRule = pattern_key && field !== "amount";
  const rule_id = makesRule ? existing?.id ?? crypto.randomUUID() : undefined;
  const rules = makesRule && rule_id && !existing ? [{
    id: rule_id, pattern_key, accept_count: 0, correction_count: 0, source: "correction" as const, updated_at: timestamp,
  }, ...state.learned_rules] : state.learned_rules;
  return appendFeedback(state, item, [{
    id: crypto.randomUUID(), item_id: item.id, signal: "corrected", field, pattern_key,
    predicted_value: oldValue === undefined ? "" : String(oldValue), final_value: String(newValue),
    actor, timestamp, rule_id,
  }], rules);
}

export function revertFeedbackForAction(state: DemoState, feedbackIds: readonly string[]): DemoState {
  if (!feedbackIds.length) return state;
  const reverted = state.feedback_log.filter(({ id }) => feedbackIds.includes(id));
  const feedback_log = state.feedback_log.map((event) => feedbackIds.includes(event.id) ? { ...event, reverted: true } : event);
  const items = state.items.map((item) => {
    if (!reverted.some((event) => event.item_id === item.id)) return item;
    const feedback_reviewed = item.feedback_reviewed?.filter((field) =>
      !reverted.some((event) => event.item_id === item.id && event.field === field) ||
      feedback_log.some((event) => event.item_id === item.id && event.field === field && !event.reverted));
    return { ...item, feedback_reviewed };
  });
  return { ...state, items, feedback_log, learned_rules: rebuildRules(state.learned_rules, feedback_log) };
}

export function forgetLearnedRule(state: DemoState, ruleId: string, actor = "Household", at = getNowIst()): DemoState {
  const rule = state.learned_rules.find(({ id }) => id === ruleId);
  if (!rule) return state;
  return {
    ...state,
    learned_rules: state.learned_rules.filter(({ id }) => id !== ruleId),
    eventLog: [...state.eventLog, {
      id: crypto.randomUUID(), item_id: state.household.id, action: "rules", actor, at, details: "Forgot learned pattern: " + rule.pattern_key,
    }],
  };
}

export function computeAccuracyStats(feedbackLog: readonly FeedbackEvent[]) {
  const fields = new Map<string, FeedbackEvent["signal"]>();
  for (const event of feedbackLog) {
    if (event.reverted) continue;
    const key = JSON.stringify([event.item_id, event.field]);
    if (fields.get(key) !== "corrected") fields.set(key, event.signal);
  }
  const accepted = [...fields.values()].filter((signal) => signal === "accepted").length;
  const total = fields.size;
  return { total, accepted, corrected: total - accepted, firstPassRatePct: total ? Math.round(100 * accepted / total) : null };
}

export function selectTopLearnedContext(learnedRules: readonly LearnedRule[], limit = 8): LearnedPreference[] {
  return [...learnedRules].sort((a, b) =>
    b.correction_count + b.accept_count - a.correction_count - a.accept_count ||
    Date.parse(b.updated_at) - Date.parse(a.updated_at))
    .flatMap(({ pattern_key, preferred_owner, preferred_category, preferred_money_type }) => {
      const parsed = learnedPreferenceSchema.safeParse({ pattern_key, preferred_owner, preferred_category, preferred_money_type });
      return parsed.success && (preferred_owner || preferred_category || preferred_money_type) ? [parsed.data] : [];
    }).slice(0, Math.max(0, Math.min(8, limit)));
}

export function selectLearnedContextForText(learnedRules: readonly LearnedRule[], text: string): LearnedPreference[] {
  const normalized = normalize(text);
  const keywordKeys = new Set<string>(keywords.filter(([, match]) => match.test(normalized)).map(([key]) => key));
  const relevant = learnedRules.filter(({ pattern_key }) =>
    keywordKeys.has(pattern_key) || ` ${normalized} `.includes(` ${pattern_key} `));
  const preferred = selectTopLearnedContext(relevant);
  return [...preferred, ...selectTopLearnedContext(learnedRules.filter((rule) => !relevant.includes(rule)), 8 - preferred.length)];
}

import { z } from "zod";
import { extractPatternKey } from "./learning";
import type { ActiveItem, ModelUpdate, ValidatedUpdate } from "./sarvam/contracts";
import {
  amountSchema, categorySchema, confidenceSchema, defaultOwnershipRules, moneyTypeSchema, sourceSchema,
  timestampSchema, visibilitySchema,
  type Item, type LearnedPreference, type MoneyEntry, type OwnershipRules, type Profile,
  profileIdSchema,
} from "./types";

export const MEDICINE_SAFETY_NOTE = "Reminder/refill only — no medical advice";

export const candidateSchema = z.object({
  title: z.string().trim().min(1),
  details: z.string().trim().min(1).optional(),
  category: categorySchema.optional(),
  source: sourceSchema,
  confidence: confidenceSchema.optional(),
  owner_hint: z.string().trim().min(1).optional(),
  suggested_owner_profile_id: profileIdSchema.optional(),
  due_at: timestampSchema.optional(),
  remind_at: timestampSchema.optional(),
  raw_span: z.string().trim().min(1).optional(),
  related_person_name: z.string().trim().min(1).optional(),
  needs_confirmation_reason: z.string().trim().min(1).optional(),
  amount: z.unknown().optional(),
  money_type: moneyTypeSchema.exclude(["settled"]).optional(),
  visibility: visibilitySchema.optional(),
});
export type Candidate = z.input<typeof candidateSchema>;

type Category = Item["category"];
type Domain = keyof OwnershipRules;

const domains = [
  { domain: "health", category: "school_health", pattern: /\b(?:medicines?|dawai|dawa|dava|doctors?|refills?|tablets?|prescriptions?|pharmac(?:y|ies))\b/ },
  { domain: "school", category: "school_health", pattern: /\b(?:school|exams?|homework|circulars?|projects?|uniforms?|ptm|parent teacher|documents?)\b/ },
  { domain: "money", category: "money_bills", pattern: /\b(?:money|bills?|fees?|salar(?:y|ies)|advances?|udhaar|payments?|pay)\b/ },
  { domain: "food", category: "food_home", pattern: /\b(?:food|grocer(?:y|ies)|cook|kitchen|breakfast)\b/ },
  { domain: "services", category: "people_services", pattern: /\b(?:maids?|drivers?|plumbers?|electricians?|societ(?:y|ies)|repairs?)\b/ },
] satisfies { domain: Domain; category: Category; pattern: RegExp }[];

const privateMoneyTypes = new Set<MoneyEntry["type"]>(["advance", "salary", "bill", "due", "udhaar"]);

const moneyTypeKeywords = [
  ["advance", /\badvances?\b/],
  ["salary", /\bsalar(?:y|ies)\b/],
  ["udhaar", /\budhaar\b/],
  ["bill", /\bbills?\b/],
] as const;

export function parseIndianAmount(value: unknown): number | undefined {
  if (typeof value === "number") {
    return amountSchema.safeParse(value).success ? value : undefined;
  }
  if (typeof value !== "string") return undefined;

  const amount = value.trim().replace(/^(?:₹|rs\.?\s*|inr\s*)\s*/i, "")
    .replace(/\s*(?:rupees?|inr)$/i, "").trim();
  const match = /^(\d+|\d{1,3}(?:,\d{3})+|\d{1,2}(?:,\d{2})*,\d{3})(\.\d+)?\s*(k)?$/i.exec(amount);
  if (!match) return undefined;

  const parsed = Number(match[1].replaceAll(",", "") + (match[2] ?? "")) * (match[3] ? 1000 : 1);
  return amountSchema.safeParse(parsed).success ? parsed : undefined;
}

function normalize(text: string): string {
  return text.normalize("NFKC").toLowerCase().replace(/[^\p{L}\p{N}]+/gu, " ").trim();
}

function aliases(profile: Profile): string[] {
  const regionalNames: Record<string, string[]> = {
    amma: ["அம்மா", "अम्मा"], appa: ["அப்பா", "अप्पा"],
    arun: ["அருண்", "अरुण"], paati: ["பாட்டி", "पाटी", "dadi", "दादी"],
  };
  return [profile.id, ...profile.name.split("/"), ...(regionalNames[profile.id] ?? [])].map(normalize).filter(Boolean);
}

function mentionsProfile(text: string, profile: Profile): boolean {
  let positiveText = ` ${normalize(text)} `;
  for (const name of aliases(profile)) {
    const pattern = name.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    positiveText = positiveText.replace(
      new RegExp(`\\b(?:(?:not|without|avoid) ${pattern}|${pattern} (?:kitta )?(?:illa|illai|vendam|vendaam))\\b`, "gu"),
      " ",
    );
  }
  return aliases(profile).some((name) => positiveText.includes(` ${name} `));
}

function ownerName(profile: Profile) {
  return profile.name.split("/")[0].trim();
}

function resolveOwner(
  profiles: readonly Profile[], text: string, domain: Domain | undefined, rules: OwnershipRules,
  learned?: LearnedPreference, hint?: string, suggestion?: string,
): { owner?: Profile; reason: string; ambiguous?: boolean } {
  const mentioned = profiles.filter((profile) => mentionsProfile(text, profile));
  if (mentioned.length === 1) return { owner: mentioned[0], reason: `Override: "${ownerName(mentioned[0])}" mentioned` };
  if (mentioned.length > 1) return { reason: "Override: multiple owners mentioned", ambiguous: true };

  const normalizedText = ` ${normalize(text)} `;
  // A name that only appeared in a negated phrase cannot win via a fallback.
  const eligible = profiles.filter((profile) =>
    !aliases(profile).some((name) => normalizedText.includes(` ${name} `)),
  );
  if (hint) {
    const matches = eligible.filter((profile) => aliases(profile).includes(normalize(hint)));
    return matches.length === 1 ? { owner: matches[0], reason: `Override: "${ownerName(matches[0])}" specified` } :
      { reason: "Override: no matching owner", ambiguous: matches.length > 1 };
  }
  const memoryOwner = eligible.find((profile) => profile.id === learned?.preferred_owner);
  if (memoryOwner && learned) return { owner: memoryOwner, reason: `Learned: ${learned.pattern_key} → ${ownerName(memoryOwner)} (from your correction)` };
  const owner = eligible.find((profile) => domain && profile.id === rules[domain]);
  if (owner) return { owner, reason: `Rule: ${domain} -> ${ownerName(owner)}` };
  const suggested = eligible.find((profile) => profile.id === suggestion);
  if (suggested) return { owner: suggested, reason: `Suggested: ${ownerName(suggested)}` };
  return { reason: domain ? `Rule: ${domain} has no available owner` : "Rule: no matching ownership category" };
}

export function routeCandidate(
  input: Candidate,
  profiles: readonly Profile[],
  context: { id: string; householdId: string; nowIst: string; ownership_rules?: OwnershipRules; learned_rules?: readonly LearnedPreference[]; fallback_category?: Category },
): { item: Item; moneyEntry?: MoneyEntry } {
  const candidate = candidateSchema.parse(input);
  timestampSchema.parse(context.nowIst);
  const text = [candidate.raw_span, candidate.title, candidate.details].filter(Boolean).join(" ");
  const normalized = normalize(text);
  const matched = domains.filter((rule) => rule.pattern.test(normalized));
  const originalCategory = candidate.category ?? matched[0]?.category ?? context.fallback_category;
  const pattern = extractPatternKey(candidate);
  const learned = context.learned_rules?.find((entry) => entry.pattern_key === pattern);
  const category = learned?.preferred_category ?? originalCategory;
  if (!category) throw new Error("Item category is missing and could not be inferred.");

  const rule = matched.find((entry) => entry.category === category) ??
    (category === "school_health" ? undefined : domains.find((entry) => entry.category === category));
  const isMedical = matched.some((entry) => entry.domain === "health");
  const { owner, reason, ambiguous } = resolveOwner(
    profiles.filter((profile) => profile.household_id === context.householdId),
    candidate.raw_span ?? text, rule?.domain, context.ownership_rules ?? defaultOwnershipRules,
    learned, candidate.owner_hint, candidate.suggested_owner_profile_id,
  );
  const amount = parseIndianAmount(candidate.amount);
  const hasSpendingCap = /\b(?:price cap|spending (?:cap|limit|ceiling)|budget cap|mela kudukaadha|se zyada mat dena)\b/.test(normalized);
  const inferredMoneyType = moneyTypeKeywords.find(([, pattern]) => pattern.test(normalized))?.[0];
  const preferredType = amount !== undefined && !hasSpendingCap && !inferredMoneyType && candidate.money_type !== "price_cap"
    ? learned?.preferred_money_type : undefined;
  const moneyType = hasSpendingCap ? "price_cap" : preferredType ?? candidate.money_type ??
    (category === "money_bills" || originalCategory === "money_bills" ? inferredMoneyType ?? "due" : undefined);
  const sensitive = category === "money_bills" || category === "school_health" ||
    originalCategory === "money_bills" || originalCategory === "school_health" || isMedical ||
    Boolean(moneyType) || matched.some(({ domain }) => domain === "school" || domain === "money");
  const routeReason = learned && !reason.startsWith("Learned:") &&
    (category !== originalCategory || (preferredType && preferredType !== candidate.money_type))
    ? `${reason} · Learned: ${learned.pattern_key} (classification)` : reason;

  const reasons: string[] = [];
  const explanation: string[] = [];
  if (sensitive && candidate.confidence !== undefined && candidate.confidence < 0.72) {
    reasons.push("Confidence is below 0.72");
    explanation.push(`low confidence (${candidate.confidence.toFixed(2)})`);
  }
  if (sensitive && !owner) {
    reasons.push(ambiguous ? "Owner is ambiguous" : "Owner is missing");
    explanation.push(ambiguous ? "ambiguous money/health owner" : "missing money/health owner");
  }
  if (candidate.amount !== undefined && amount === undefined) reasons.push("Amount is invalid");
  if (moneyType && candidate.amount === undefined) reasons.push("Amount is missing");
  if (candidate.needs_confirmation_reason) reasons.push(candidate.needs_confirmation_reason);
  const confirmation = [...explanation, ...reasons.slice(explanation.length)].join("; ");

  let visibility: Item["visibility"] = candidate.visibility ?? "household";
  if ((category === "money_bills" || originalCategory === "money_bills") &&
    [moneyType, candidate.money_type].some((type) => type !== undefined && privateMoneyTypes.has(type))) {
    visibility = candidate.visibility ?? "money_admin";
  }
  if (isMedical && visibility === "money_admin") visibility = "assigned_only";

  const item: Item = {
    id: context.id,
    household_id: context.householdId,
    title: candidate.title,
    details: candidate.details,
    source: candidate.source,
    category,
    status: reasons.length ? "needs_confirmation" : "confirmed",
    owner_id: owner?.id,
    due_at: candidate.due_at,
    remind_at: candidate.remind_at,
    raw_span: candidate.raw_span,
    related_person_name: candidate.related_person_name,
    visibility,
    confidence: candidate.confidence,
    needs_confirmation_reason: reasons.length ? reasons.join(". ") : undefined,
    route_reason: confirmation ? `${routeReason} | Confirm: ${confirmation}` : routeReason,
    money_type_hint: amount === undefined ? moneyType : undefined,
    safety_note: isMedical ? MEDICINE_SAFETY_NOTE : undefined,
    created_at: context.nowIst,
  };
  const person_name = candidate.related_person_name || (/\bmaid\b|कामवाली|வேலைக்கார/i.test(normalized) ? "Maid" : undefined);
  const moneyEntry = amount === undefined || !moneyType
    ? undefined
    : { id: `${item.id}:money`, item_id: item.id, type: moneyType, amount, person_name };
  return { item, moneyEntry };
}

export function routeItemUpdate(
  action: ModelUpdate, target: ActiveItem, profiles: readonly Profile[], text = "",
): ValidatedUpdate {
  if (action.target_item_id !== target.id) throw new Error("Update target does not match.");
  const patch: ValidatedUpdate["patch"] = {};
  let money: ValidatedUpdate["money"];
  const explicitTransfer = /\bkitta illa\b.*\bkitta podu\b/i.test(text)
    ? profiles.filter((profile) => mentionsProfile(text, profile))
    : [];
  const newOwner = explicitTransfer.length === 1 && action.new_owner_profile_id
    ? explicitTransfer[0].id
    : action.new_owner_profile_id;
  const ownerId = newOwner ?? target.owner_profile_id;
  if (ownerId && !profiles.some((profile) => profile.id === ownerId)) throw new Error("Unknown owner.");
  if (newOwner && newOwner !== target.owner_profile_id) {
    patch.owner_id = newOwner;
    const profile = profiles.find((entry) => entry.id === newOwner);
    if (profile) patch.route_reason = mentionsProfile(text, profile)
      ? `Override: "${ownerName(profile)}" mentioned` : `Reassigned to ${ownerName(profile)}`;
  }
  if (action.new_due_iso && action.new_due_iso !== target.due_at) {
    patch.due_at = timestampSchema.parse(action.new_due_iso);
  }
  if (action.new_category && action.new_category !== target.category) patch.category = action.new_category;
  const category = patch.category ?? target.category;
  if (action.new_amount !== undefined || action.new_money_type) {
    if (action.new_money_type && target.money_type === "settled") throw new Error("Settled payments can’t change type.");
    const amount = parseIndianAmount(action.new_amount ?? target.amount);
    const type = action.new_money_type ?? target.money_type ?? (category === "money_bills" ? "due" : undefined);
    if (amount === undefined || !type) throw new Error("Update has no valid amount or money type.");
    if (amount !== target.amount || type !== target.money_type) money = { amount, type };
  }
  if (action.new_status && action.new_status !== target.status) {
    const sensitive = category === "money_bills" || category === "school_health" ||
      target.category === "money_bills" || target.category === "school_health";
    if (action.new_status === "confirmed" && sensitive && !ownerId) throw new Error("Confirmation requires an owner.");
    if (action.new_status === "confirmed" && target.category === "money_bills" &&
      (money?.amount ?? target.amount) === null) throw new Error("Payment confirmation requires an amount.");
    patch.status = action.new_status;
    patch.needs_confirmation_reason = action.new_status === "needs_confirmation" ? action.note : undefined;
  }
  if ((target.status === "done" || target.status === "cancelled") && (Object.keys(patch).length || money || action.carry_forward)) {
    throw new Error("This item is already closed.");
  }
  return { type: "update_item", target, patch, money, note: action.note, carry_forward: action.carry_forward };
}

export function canProfileViewItem(profile: Profile, item: Item): boolean {
  if (profile.household_id !== item.household_id) return false;
  if (item.owner_id === profile.id || item.visibility === "household") return true;
  if (item.visibility === "money_admin") return profile.role === "admin";

  return item.visibility === "assigned_only" && item.safety_note === MEDICINE_SAFETY_NOTE &&
    (profile.role === "admin" || profile.responsibilities.some((responsibility) =>
      /^(?:health|medicines?|doctors?|caregiver)$/.test(normalize(responsibility)),
    ));
}

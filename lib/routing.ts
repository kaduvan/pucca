import { z } from "zod";
import {
  amountSchema, categorySchema, confidenceSchema, moneyTypeSchema, sourceSchema,
  timestampSchema, visibilitySchema,
  type Item, type MoneyEntry, type Profile,
} from "./types";

export const MEDICINE_SAFETY_NOTE = "Reminder/refill only — no medical advice";

export const candidateSchema = z.object({
  title: z.string().trim().min(1),
  details: z.string().trim().min(1).optional(),
  category: categorySchema.optional(),
  source: sourceSchema,
  confidence: confidenceSchema.optional(),
  owner_hint: z.string().trim().min(1).optional(),
  due_at: timestampSchema.optional(),
  amount: z.unknown().optional(),
  money_type: moneyTypeSchema.exclude(["settled"]).optional(),
  visibility: visibilitySchema.optional(),
});
export type Candidate = z.input<typeof candidateSchema>;

type Category = Item["category"];
type Domain = "food" | "money" | "school" | "health" | "service";

const domains = [
  { domain: "health", category: "school_health", pattern: /\b(?:medicines?|doctors?|refills?|tablets?|prescriptions?|pharmac(?:y|ies))\b/,
    responsibility: /^(?:health|medicines?|doctors?|prescriptions?)$/ },
  { domain: "school", category: "school_health", pattern: /\b(?:school|exams?|homework|circulars?)\b/,
    responsibility: /^(?:school|exams?|homework)$/ },
  { domain: "money", category: "money_bills", pattern: /\b(?:money|bills?|fees?|salar(?:y|ies)|advances?|udhaar|payments?|pay)\b/,
    responsibility: /^(?:money|bills?|fees?|salar(?:y|ies)|advances?|udhaar)$/ },
  { domain: "food", category: "food_home", pattern: /\b(?:food|grocer(?:y|ies)|cook|kitchen|breakfast)\b/,
    responsibility: /^(?:food|grocer(?:y|ies)|cook|kitchen|breakfast)$/ },
  { domain: "service", category: "people_services", pattern: /\b(?:maids?|drivers?|plumbers?|electricians?|societ(?:y|ies)|repairs?)\b/,
    responsibility: /^(?:services?|people_services|maids?|drivers?|plumbers?|electricians?|societ(?:y|ies))$/ },
] satisfies { domain: Domain; category: Category; pattern: RegExp; responsibility: RegExp }[];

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
  return [profile.id, ...profile.name.split("/")].map(normalize).filter(Boolean);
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

function resolveOwner(profiles: readonly Profile[], text: string, domain: Domain | undefined, hint?: string) {
  const mentioned = profiles.filter((profile) => mentionsProfile(text, profile));
  if (mentioned.length) return mentioned;

  const normalizedText = ` ${normalize(text)} `;
  // A name that only appeared in a negated phrase cannot win via a fallback.
  const eligible = profiles.filter((profile) =>
    !aliases(profile).some((name) => normalizedText.includes(` ${name} `)),
  );
  if (hint) {
    return eligible.filter((profile) => aliases(profile).includes(normalize(hint)));
  }

  const rule = domains.find((entry) => entry.domain === domain);
  if (!rule) return [];
  const matching = eligible.filter((profile) =>
    profile.responsibilities.some((responsibility) => rule.responsibility.test(normalize(responsibility))),
  );
  if (domain !== "service" || matching.length) return matching;

  const repairOwners = eligible.filter((profile) =>
    profile.responsibilities.some((responsibility) => /^repairs?$/.test(normalize(responsibility))),
  );
  return repairOwners.length ? repairOwners : eligible.filter((profile) => profile.id === "appa");
}

export function routeCandidate(
  input: Candidate,
  profiles: readonly Profile[],
  context: { id: string; householdId: string; nowIst: string },
): { item: Item; moneyEntry?: MoneyEntry } {
  const candidate = candidateSchema.parse(input);
  timestampSchema.parse(context.nowIst);
  const text = [candidate.title, candidate.details].filter(Boolean).join(" ");
  const normalized = normalize(text);
  const matched = domains.filter((rule) => rule.pattern.test(normalized));
  const category = candidate.category ?? matched[0]?.category;
  if (!category) throw new Error("Item category is missing and could not be inferred.");

  const rule = matched.find((entry) => entry.category === category) ??
    (category === "school_health" ? undefined : domains.find((entry) => entry.category === category));
  const isMedical = matched.some((entry) => entry.domain === "health");
  const owners = resolveOwner(
    profiles.filter((profile) => profile.household_id === context.householdId),
    text, rule?.domain, candidate.owner_hint,
  );
  const owner = owners.length === 1 ? owners[0] : undefined;
  const sensitive = category === "money_bills" || category === "school_health" || isMedical;
  const amount = parseIndianAmount(candidate.amount);
  const hasSpendingCap = /\b(?:price cap|spending (?:cap|limit|ceiling)|budget cap)\b/.test(normalized);
  const inferredMoneyType = moneyTypeKeywords.find(([, pattern]) => pattern.test(normalized))?.[0];
  const moneyType = hasSpendingCap ? "price_cap" : candidate.money_type ??
    (category === "money_bills" ? inferredMoneyType ?? "due" : undefined);

  const reasons: string[] = [];
  if (sensitive && candidate.confidence !== undefined && candidate.confidence < 0.72) {
    reasons.push("Confidence is below 0.72");
  }
  if (sensitive && !owner) reasons.push(owners.length > 1 ? "Owner is ambiguous" : "Owner is missing");
  if (candidate.amount !== undefined && amount === undefined) reasons.push("Amount is invalid");
  if (moneyType && candidate.amount === undefined) reasons.push("Amount is missing");

  let visibility: Item["visibility"] = candidate.visibility ?? "household";
  if (category === "money_bills" && moneyType && privateMoneyTypes.has(moneyType)) {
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
    visibility,
    confidence: candidate.confidence,
    needs_confirmation_reason: reasons.length ? reasons.join(". ") : undefined,
    safety_note: isMedical ? MEDICINE_SAFETY_NOTE : undefined,
    created_at: context.nowIst,
  };
  const moneyEntry = amount === undefined || !moneyType
    ? undefined
    : { id: `${item.id}:money`, item_id: item.id, type: moneyType, amount };
  return { item, moneyEntry };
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

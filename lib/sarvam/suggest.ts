import { routeCandidate, type Candidate } from "../routing";
import { createEmptyDemoState } from "../seed";
import { resolveRelativeDay } from "../time";
import type { ExtractInput, ExtractResult } from "./contracts";

const { household, profiles } = createEmptyDemoState();

const updates = /\b(?:reassign|reschedule|postpone|defer|cancel|undo|done|completed|finished|panniyaachu|kitta illa|move .+ to|push .+ to)\b/i;
const actionWords = /\b(?:buy|get|pick up|order|book|call|collect|pay|paid|gave|send|clean|wash|fold|take out|water|fix|repair|schedule|refill|remind|submit|check|vangidu|vaangu|kuduthuten|podu|pannu|de diya|dena hai|le aana|karna hai)\b/i;
const familiarTask = /\b(?:groceries|cook|maid|plumber|electrician|school fees?|school project|homework|electricity bills?|medicine refill|pharmacy|laundry|dishes|garbage|dawai)\b/i;
const moneyWords = /\b(?:fee|fees|bill|bills|advance|salary|payment|pay|paid|udhaar|rupees?|inr)\b|₹/i;
const medicalWords = /\b(?:medicine|dawai|dawa|tablet|tablets|dosage|dose|prescription)\b|மருந்து|दवा/i;
const split = /[\r\n;]+|(?<=[.!?])\s+|(?:,\s*|\s+and\s+)(?=(?:buy|get|book|call|pay|refill|submit|clean|wash|schedule|remind)\b)/i;

function normalized(text: string) {
  return text.normalize("NFKC").toLowerCase().replace(/[^\p{L}\p{N}]+/gu, " ").trim();
}

export function suggestHouseholdActions(input: ExtractInput, nowIst: string): Omit<ExtractResult, "request_id" | "metadata"> {
  const clarify = (question: string) => ({
    intent: "clarify" as const, actions: [], spoken_reply: "I need one more detail.", clarify_question: question,
  });
  if (updates.test(input.text)) return clarify("Which saved task should change, and how? You can also open its task options.");

  const actions: ExtractResult["actions"] = [];
  const seen = new Set(input.active_items.filter(({ status }) => status !== "cancelled").map(({ clean_text }) => normalized(clean_text)));
  const clauses = input.text.split(split).map((part) => part.replace(/^\s*[-•]\s*/, "").trim()).filter(Boolean);
  for (const raw of clauses.slice(0, 8)) {
    if ((!actionWords.test(raw) && !familiarTask.test(raw)) || /^\s*(?:how|what|why|which|should|can i|is it)\b/i.test(raw)) continue;
    const title = raw.replace(/[.!?]+$/, "");
    const key = normalized(title);
    if (key.length < 5 || /^(?:please )?(?:remind me|remind us|schedule|submit|collect|check|please help)(?: please)?$/.test(key) || seen.has(key)) continue;
    const medical = medicalWords.test(raw);
    if (medical && (!/\b(?:refill|order|buy|pick up|collect|running out|check stock)\b/i.test(raw) ||
      /\b(?:dose|dosage|mg|tablets? a day|prescribe)\b/i.test(raw))) continue;
    const cap = /\b(?:price cap|spending limit|budget cap|mela kudukaadha|se zyada mat dena|not (?:pay|spend) more than)\b/i.test(raw);
    const tomorrow = /\b(?:tomorrow|naalaikku|naalaiku)\b|நாளைக்கு/i.test(raw);
    const today = /\b(?:today|innikku|aaj)\b|இன்னிக்கு|आज/i.test(raw);
    const day = tomorrow !== today && !/\b(?:at|am|pm|morning|evening|night|manikku|baje)\b/i.test(raw)
      ? resolveRelativeDay(tomorrow ? "tomorrow" : "today", nowIst) : undefined;
    const category: Candidate["category"] = medical ? "school_health" : moneyWords.test(raw) && !cap ? "money_bills" : undefined;
    const advancePaid = /\badvance\b/i.test(raw) && /\b(?:gave|paid|kuduthuten|de diya)\b/i.test(raw) && !/\b(?:not|never|didn.t|haven.t)\b/i.test(raw);
    const candidate: Candidate = {
      title, raw_span: raw, source: input.source === "voice" ? "voice" : "text",
      category, due_at: day ? day + "T18:00:00+05:30" : undefined,
      money_type: cap ? "price_cap" : category === "money_bills" ? advancePaid ? "advance" : "due" : undefined,
      visibility: medical ? "assigned_only" : undefined,
      confidence: 0.65, needs_confirmation_reason: "Check the suggested owner and details before confirming",
      suggested_owner_profile_id: input.active_profile_id ?? (input.ownership_rules ?? household.ownership_rules).services,
    };
    const context = {
      id: input.request_id + ":suggested:" + actions.length, householdId: household.id, nowIst,
      ownership_rules: input.ownership_rules, learned_rules: input.learned_rules, fallback_category: "people_services" as const,
    };
    seen.add(key);
    actions.push({ type: "create_item", ...routeCandidate(candidate, profiles, context) });
  }
  if (!actions.length) return clarify("What should someone do? Try an action like “Buy groceries tomorrow”.");
  return {
    intent: "actions",
    actions,
    spoken_reply: actions.length < clauses.length
      ? "I drafted the tasks I could identify. Check these suggestions and add any missing tasks separately."
      : "I suggested who could take these tasks. Check the details and confirm.",
    clarify_question: null,
  };
}

import { z } from "zod";

export const categorySchema = z.enum([
  "food_home", "money_bills", "people_services", "school_health",
]);
export const statusSchema = z.enum([
  "captured", "needs_confirmation", "confirmed", "reminded", "done", "overdue", "cancelled",
]);
export const visibilitySchema = z.enum(["household", "assigned_only", "money_admin"]);
export const moneyTypeSchema = z.enum([
  "advance", "due", "price_cap", "udhaar", "salary", "bill", "settled",
]);
export const sourceSchema = z.enum(["voice", "text", "notice", "sample"]);
const languageSchema = z.enum(["tamil", "tanglish", "english"]);
const idSchema = z.string().min(1);
const textSchema = z.string().trim().min(1);
export const timestampSchema = z.iso.datetime({ offset: true });
export const confidenceSchema = z.number().min(0).max(1);
export const amountSchema = z.number().min(0).max(10_000_000);
export const profileIdSchema = z.enum(["amma", "appa", "arun", "paati"]);
export type ProfileId = z.infer<typeof profileIdSchema>;
export const feedbackFieldSchema = z.enum(["owner", "category", "money_type", "amount"]);
export const patternKeySchema = z.string().regex(/^[a-z0-9 ]{2,32}$/)
  .refine((key) => key === key.trim() && !key.includes("  "), "Use normalized pattern words");
const learnedMoneyTypeSchema = moneyTypeSchema.exclude(["settled"]);
const istTimestampSchema = timestampSchema.refine((value) => value.endsWith("+05:30"));

export const feedbackEventSchema = z.object({
  id: idSchema, item_id: idSchema, signal: z.enum(["accepted", "corrected"]), field: feedbackFieldSchema,
  pattern_key: z.union([patternKeySchema, z.literal("")]),
  predicted_value: z.string(), final_value: z.string(), actor: profileIdSchema, timestamp: istTimestampSchema,
  reverted: z.boolean().optional(), rule_id: idSchema.optional(),
});
export const learnedPreferenceSchema = z.strictObject({
  pattern_key: patternKeySchema,
  preferred_owner: profileIdSchema.optional(),
  preferred_category: categorySchema.optional(),
  preferred_money_type: learnedMoneyTypeSchema.optional(),
});
const learnedTallySchema = learnedPreferenceSchema.omit({ pattern_key: true }).extend({
  accept_count: z.number().int().nonnegative(), correction_count: z.number().int().nonnegative(),
  updated_at: istTimestampSchema,
});
export const learnedRuleSchema = learnedPreferenceSchema.extend({
  ...learnedTallySchema.shape,
  id: idSchema, source: z.enum(["correction", "confirmed"]),
  older_feedback: learnedTallySchema.optional(),
});
export type FeedbackField = z.infer<typeof feedbackFieldSchema>;
export type FeedbackEvent = z.infer<typeof feedbackEventSchema>;
export type LearnedPreference = z.infer<typeof learnedPreferenceSchema>;
export type LearnedRule = z.infer<typeof learnedRuleSchema>;
export const ownershipRulesSchema = z.strictObject({
  food: profileIdSchema, money: profileIdSchema, school: profileIdSchema,
  health: profileIdSchema, services: profileIdSchema,
});
export type OwnershipRules = z.infer<typeof ownershipRulesSchema>;
export const defaultOwnershipRules: Readonly<OwnershipRules> = {
  food: "amma", money: "appa", school: "arun", health: "paati", services: "appa",
};

export const householdSchema = z.object({
  id: idSchema,
  name: textSchema,
  timezone: z.literal("Asia/Kolkata"),
  default_language: languageSchema,
  ownership_rules: ownershipRulesSchema.catch(() => ({ ...defaultOwnershipRules })),
});

export const profileSchema = z.object({
  id: idSchema,
  household_id: idSchema,
  name: textSchema,
  language: languageSchema,
  responsibilities: z.array(textSchema),
  role: z.enum(["member", "admin"]),
});

export const personSchema = z.discriminatedUnion("type", [
  z.object({
    id: idSchema,
    household_id: idSchema,
    name: textSchema,
    language: languageSchema,
    type: z.literal("family"),
    profile_id: idSchema,
  }),
  z.object({
    id: idSchema,
    household_id: idSchema,
    name: textSchema,
    language: languageSchema,
    type: z.literal("external"),
  }),
]);

export const itemSchema = z.object({
  id: idSchema,
  household_id: idSchema,
  title: textSchema,
  details: textSchema.optional(),
  category: categorySchema,
  status: statusSchema,
  visibility: visibilitySchema,
  source: sourceSchema,
  owner_id: idSchema.optional(),
  due_at: timestampSchema.optional(),
  remind_at: timestampSchema.optional(),
  raw_span: textSchema.optional(),
  related_person_name: textSchema.optional(),
  confidence: confidenceSchema.optional(),
  needs_confirmation_reason: z.string().optional(),
  route_reason: textSchema.optional(),
  carry_count: z.number().int().nonnegative().optional(),
  last_carried_at: timestampSchema.optional(),
  money_type_hint: moneyTypeSchema.exclude(["settled"]).optional(),
  feedback_reviewed: z.array(feedbackFieldSchema).max(4).optional(),
  safety_note: z.string().optional(),
  created_at: timestampSchema,
});

export const moneyEntrySchema = z.object({
  id: idSchema,
  item_id: idSchema,
  type: moneyTypeSchema,
  amount: amountSchema,
  person_name: textSchema.optional(),
  settled_at: timestampSchema.optional(),
  settlement_note: textSchema.optional(),
  settled_from: moneyTypeSchema.exclude(["settled", "advance", "price_cap"]).optional(),
});

export const eventLogSchema = z.object({
  id: idSchema,
  item_id: idSchema,
  action: z.enum(["create", "route", "confirm", "reassign", "status", "remind", "done", "cancel", "settle", "adjust", "undo", "reschedule", "rules", "carried_forward"]),
  actor: textSchema.optional(),
  request_id: z.uuid().optional(),
  at: timestampSchema,
  details: textSchema.optional(),
  feedback_ids: z.array(idSchema).optional(),
});

export const demoStateSchema = z.object({
  household: householdSchema,
  profiles: z.array(profileSchema),
  people: z.array(personSchema),
  items: z.array(itemSchema),
  moneyEntries: z.array(moneyEntrySchema),
  eventLog: z.array(eventLogSchema),
  feedback_log: z.array(feedbackEventSchema).max(200).catch(() => []),
  learned_rules: z.array(learnedRuleSchema).max(30).catch(() => []),
});

export type Household = z.infer<typeof householdSchema>;
export type Profile = z.infer<typeof profileSchema>;
export type Person = z.infer<typeof personSchema>;
export type Item = z.infer<typeof itemSchema>;
export type MoneyEntry = z.infer<typeof moneyEntrySchema>;
export type EventLog = z.infer<typeof eventLogSchema>;
export type DemoState = z.infer<typeof demoStateSchema>;

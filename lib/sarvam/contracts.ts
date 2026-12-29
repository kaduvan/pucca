import { z } from "zod";
import { noticeTextLimit } from "../notice-contract";
import {
  amountSchema, categorySchema, confidenceSchema, learnedPreferenceSchema, moneyTypeSchema, ownershipRulesSchema, profileIdSchema, statusSchema,
  timestampSchema, type Item, type MoneyEntry,
} from "../types";

export const briefLanguageSchema = z.enum(["tanglish", "tamil", "hinglish", "english"]);
export { profileIdSchema };
export const maxActiveItems = 100;
const compactText = z.string().trim().min(1).max(1500);
const istTimestamp = timestampSchema.refine((value) => value.endsWith("+05:30"), "Use the IST offset +05:30");
export const activeItemSchema = z.strictObject({
  id: z.string().min(1).max(100),
  clean_text: compactText,
  owner_profile_id: profileIdSchema.nullable(),
  category: categorySchema,
  status: statusSchema,
  amount: amountSchema.nullable(),
  money_type: moneyTypeSchema.nullable(),
  due_at: timestampSchema.nullable(),
  carry_count: z.number().int().nonnegative().optional(),
});
export type ActiveItem = z.infer<typeof activeItemSchema>;

export function snapshotItem(item: Item, entries: readonly MoneyEntry[]): ActiveItem {
  const entry = entries.find((money) => money.item_id === item.id);
  const owner = profileIdSchema.safeParse(item.owner_id);
  return {
    id: item.id,
    clean_text: item.title,
    owner_profile_id: owner.success ? owner.data : null,
    category: item.category,
    status: item.status,
    amount: entry?.amount ?? null,
    money_type: entry?.type ?? null,
    due_at: item.due_at ?? null,
    carry_count: item.carry_count || undefined,
  };
}

export const extractInputSchema = z.strictObject({
  text: z.string().trim().min(1).max(noticeTextLimit),
  source: z.enum(["text", "voice", "sample", "notice"]).optional(),
  active_profile_id: profileIdSchema.nullable(),
  ownership_rules: ownershipRulesSchema.optional(),
  learned_rules: z.array(learnedPreferenceSchema).max(8).optional(),
  brief_language: briefLanguageSchema,
  active_items: z.array(activeItemSchema).max(maxActiveItems).refine((items) =>
    new Set(items.map((item) => item.id)).size === items.length, "Item IDs must be unique"),
  request_id: z.uuid(),
}).refine(({ source, text }) => source === "notice" || text.length <= 1500, "Dumps can contain up to 1,500 characters");
export type ExtractInput = z.infer<typeof extractInputSchema>;

const createSchema = z.strictObject({
  type: z.literal("create_item"),
  raw_span: compactText,
  clean_text: compactText,
  category: categorySchema,
  suggested_owner_profile_id: profileIdSchema.nullable(),
  explicit_name_mentioned: z.string().max(100).nullable(),
  related_person_name: z.string().max(100).nullable(),
  amount: amountSchema.nullable(),
  money_type: moneyTypeSchema.exclude(["settled"]).nullable(),
  due_iso: istTimestamp.nullable(),
  remind_iso: istTimestamp.nullable(),
  confidence: confidenceSchema,
  needs_confirmation_reason: z.string().max(300).nullable(),
});

const updateSchema = z.strictObject({
  type: z.literal("update_item"),
  target_item_id: z.string().min(1).max(100),
  new_owner_profile_id: profileIdSchema.optional(),
  new_category: categorySchema.optional(),
  new_money_type: moneyTypeSchema.exclude(["settled"]).optional(),
  new_status: z.enum(["confirmed", "done", "cancelled", "needs_confirmation"]).optional(),
  new_amount: amountSchema.optional(),
  new_due_iso: istTimestamp.optional(),
  carry_forward: z.literal(true).optional(),
  note: z.string().trim().min(1).max(300),
}).refine((action) => action.carry_forward || action.new_owner_profile_id !== undefined || action.new_status !== undefined ||
  action.new_category !== undefined || action.new_money_type !== undefined ||
  action.new_amount !== undefined || action.new_due_iso !== undefined, "Supply an update field")
  .refine((action) => !action.carry_forward || (!action.new_due_iso && !action.new_status), "Carry forward sets its own due date and status");

export const extractionSchema = z.strictObject({
  intent: z.enum(["actions", "clarify", "out_of_scope"]),
  actions: z.array(z.discriminatedUnion("type", [createSchema, updateSchema])).max(20),
  spoken_reply: z.string().trim().min(1).max(600),
  clarify_question: z.string().trim().min(1).max(300).nullable(),
}).refine(({ intent, actions, clarify_question }) =>
  intent === "actions" ? actions.length > 0 && clarify_question === null :
    actions.length === 0 && (intent === "clarify" ? clarify_question !== null : clarify_question === null));

export type ModelUpdate = z.infer<typeof updateSchema>;

export type ValidatedUpdate = {
  type: "update_item";
  target: ActiveItem;
  patch: Partial<Pick<Item, "owner_id" | "category" | "status" | "due_at" | "needs_confirmation_reason" | "route_reason">>;
  money?: Pick<MoneyEntry, "amount" | "type">;
  carry_forward?: true;
  note: string;
};

export type ExtractAction =
  | { type: "create_item"; item: Item; moneyEntry?: MoneyEntry }
  | ValidatedUpdate;

export type ExtractResult = Omit<z.infer<typeof extractionSchema>, "actions"> & {
  actions: ExtractAction[];
  request_id: string;
  metadata: { extract_ms: number; mode?: "suggested" };
};

export const briefInputSchema = z.strictObject({
  brief_language: briefLanguageSchema,
  done: z.array(activeItemSchema).max(maxActiveItems),
  pending: z.array(activeItemSchema).max(maxActiveItems),
  unconfirmed: z.array(activeItemSchema).max(maxActiveItems),
  tomorrow: z.array(activeItemSchema).max(maxActiveItems),
  carried: z.array(activeItemSchema).max(maxActiveItems).optional(),
});
export type BriefInput = z.infer<typeof briefInputSchema>;
export type ApiErrorCode = "INVALID_INPUT" | "TIMEOUT" | "RATE_LIMIT" | "BAD_MODEL_JSON" | "API_ERROR";
export type ApiFailure = { error: { code: ApiErrorCode; message: string } };

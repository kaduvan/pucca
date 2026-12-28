import { z } from "zod";
import { parseIndianAmount } from "./routing";
import { getNowIst } from "./time";
import { amountSchema, timestampSchema } from "./types";

export const manualAmountSchema = z.preprocess(
  parseIndianAmount,
  amountSchema,
);

export const manualDueSchema = z.union([
  z.literal("").transform(() => undefined),
  z.string().regex(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/)
    .transform((value) => `${value}:00+05:30`)
    .pipe(timestampSchema),
]);

export const settlementNoteSchema = z.string().trim().max(240);

export function dueEditorValue(iso?: string): string {
  return iso ? getNowIst(new Date(iso)).slice(0, 16) : "";
}

export function parseManualAmount(input: unknown): number {
  const result = manualAmountSchema.safeParse(input);
  if (!result.success) throw new Error("Enter a valid amount between ₹0 and ₹1,00,00,000.");
  return result.data;
}

export function parseManualDue(input: string): string | undefined {
  const result = manualDueSchema.safeParse(input);
  if (!result.success) throw new Error("Enter a valid due date and time in IST.");
  return result.data;
}

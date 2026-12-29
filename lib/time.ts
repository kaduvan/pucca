import { timestampSchema, type Item } from "./types";

const istFormatter = new Intl.DateTimeFormat("en-GB", {
  timeZone: "Asia/Kolkata",
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
  hour: "2-digit",
  minute: "2-digit",
  second: "2-digit",
  hourCycle: "h23",
});

const shortFormatter = new Intl.DateTimeFormat("en-IN", {
  timeZone: "Asia/Kolkata",
  day: "numeric",
  month: "short",
  hour: "numeric",
  minute: "2-digit",
  hour12: true,
});

const auditFormatter = new Intl.DateTimeFormat("en-IN", {
  timeZone: "Asia/Kolkata", dateStyle: "medium", timeStyle: "medium",
});

export function getNowIst(now = new Date()): string {
  const parts = Object.fromEntries(
    istFormatter.formatToParts(now).map(({ type, value }) => [type, value]),
  );
  return `${parts.year}-${parts.month}-${parts.day}T${parts.hour}:${parts.minute}:${parts.second}.${String(now.getUTCMilliseconds()).padStart(3, "0")}+05:30`;
}

const weekdays = ["sunday", "monday", "tuesday", "wednesday", "thursday", "friday", "saturday"] as const;

export function resolveRelativeDay(day: "today" | "tomorrow" | typeof weekdays[number], nowIst: string): string {
  const istDate = getNowIst(new Date(timestampSchema.parse(nowIst))).slice(0, 10);
  // UTC here is just a calendar for the already-resolved IST date.
  const calendar = new Date(`${istDate}T00:00:00Z`);
  const daysAhead = day === "today" || day === "tomorrow"
    ? Number(day === "tomorrow") : (weekdays.indexOf(day) - calendar.getUTCDay() + 7) % 7;
  calendar.setUTCDate(calendar.getUTCDate() + daysAhead);
  return calendar.toISOString().slice(0, 10);
}

export function formatIstShort(iso: string): string {
  return shortFormatter.format(new Date(timestampSchema.parse(iso)));
}

export function tomorrowDueIst(due: string | undefined, nowIst: string): string {
  const clock = due ? getNowIst(new Date(timestampSchema.parse(due))).slice(11) : "10:00:00+05:30";
  return `${resolveRelativeDay("tomorrow", nowIst)}T${clock}`;
}

export function formatIstAudit(iso: string): string {
  return auditFormatter.format(new Date(timestampSchema.parse(iso)));
}

export function isOverdue(item: Pick<Item, "status" | "due_at">, nowIst: string): boolean {
  return item.status !== "done" && item.status !== "cancelled" &&
    item.due_at !== undefined && Date.parse(timestampSchema.parse(item.due_at)) < Date.parse(timestampSchema.parse(nowIst));
}

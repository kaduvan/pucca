import { resolveRelativeDay } from "./time";

const weekdays = ["monday", "tuesday", "wednesday", "thursday", "friday", "saturday", "sunday"] as const;
const month = "(?:jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|jun(?:e)?|jul(?:y)?|aug(?:ust)?|sep(?:tember)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?)";
const calendarDate = new RegExp(`\\b(?:\\d{1,4}[-/.]\\d{1,2}(?:[-/.]\\d{1,4})?|${month}\\s+\\d{1,2}|\\d{1,2}(?:st|nd|rd|th)?\\s+${month})\\b`);

export function noticeWeekdayDue(span: string, nowIst: string): string | undefined {
  const text = span.toLowerCase();
  const days = weekdays.filter((day) => new RegExp(`\\b${day}\\b`).test(text));
  if (days.length !== 1 || calendarDate.test(text)) return undefined;

  const twelveHour = /\b(1[0-2]|0?[1-9])(?::([0-5]\d))?\s*([ap])\.?m\b/.exec(text);
  const twentyFourHour = /\b([01]\d|2[0-3]):([0-5]\d)\b/.exec(text);
  const hour = twelveHour
    ? Number(twelveHour[1]) % 12 + (twelveHour[3] === "p" ? 12 : 0)
    : Number(twentyFourHour?.[1] ?? 18);
  const minute = twelveHour?.[2] ?? twentyFourHour?.[2] ?? "00";
  return `${resolveRelativeDay(days[0], nowIst)}T${String(hour).padStart(2, "0")}:${minute}:00+05:30`;
}

import { briefLanguageSchema } from "./contracts";

export type SpeechLanguage = typeof briefLanguageSchema.options[number];
export const maxSpeechInput = 5000;
const speechLimit = 2400;

export const speechLanguageCode: Record<SpeechLanguage, string> = {
  english: "en-IN", tamil: "ta-IN", tanglish: "ta-IN", hinglish: "hi-IN",
};
const locale: Record<SpeechLanguage, string> = {
  english: "en-IN", tamil: "ta-IN", tanglish: "en-IN", hinglish: "hi-IN",
};
const rupees: Record<SpeechLanguage, string> = {
  english: "rupees", tamil: "ரூபாய்", tanglish: "ரூபாய்", hinglish: "रुपये",
};

export function normalizeSpeechText(input: string, language: SpeechLanguage): string {
  const formatter = new Intl.DateTimeFormat(locale[language], {
    timeZone: "Asia/Kolkata", day: "numeric", month: "long", year: "numeric",
  });
  const clock = new Intl.DateTimeFormat(locale[language], {
    timeZone: "Asia/Kolkata", hour: "numeric", minute: "2-digit",
  });
  const currency = (value: string) => `${Number(value.replaceAll(",", "")).toLocaleString("en-IN")} ${rupees[language]}`;
  const clean = input
    .replace(/!\[([^\]]*)\]\([^)]*\)|\[([^\]]*)\]\([^)]*\)/g, (_, image, link) => image ?? link)
    .replace(/^\s*(?:#{1,6}|>|[-*+]\s|\d+[.)]\s)\s*/gm, "")
    .replace(/(?:[#*\d]\uFE0F?\u20E3)|[\p{Extended_Pictographic}\p{Regional_Indicator}\p{Emoji_Modifier}\uFE0F\u200D]/gu, "")
    .replace(/[`*_~]/g, "")
    .replace(/\b(\d{4}-\d{2}-\d{2})(T\d{2}:\d{2}(?::\d{2}(?:\.\d+)?)?(?:Z|[+-]\d{2}:\d{2}))?\b/g, (match, date, time) => {
      const stamp = new Date(time ? match : `${date}T00:00:00+05:30`);
      if (Number.isNaN(stamp.valueOf())) return match;
      return time ? `${formatter.format(stamp)}, ${clock.format(stamp)}` : formatter.format(stamp);
    })
    .replace(/(?:₹\s*|\b(?:INR|Rs\.?)\s*)([\d,]+(?:\.\d+)?)(?=\b)(?:\s*(?:rupees?|ரூபாய்|रुपये))?/gi, (_, value) => currency(value))
    .replace(/\b([\d,]+(?:\.\d+)?)\s*(?:rupees?\b|ரூபாய்|रुपये)/gi, (_, value) => currency(value))
    .replace(/\b(pay|paid|due|advance|cap|limit|balance|costs?)\s+([\d,]+(?:\.\d+)?)(?![\d,]|\.\d|\s*(?:rupees?\b|ரூபாய்|रुपये|tasks?\b|items?\b|days?\b|hours?\b|minutes?\b))/gi,
      (_, label, value) => `${label} ${currency(value)}`)
    .replace(/^\s*([\d,]+(?:\.\d+)?)\s*$/, (_, value) => currency(value))
    .replace(/\s+/g, " ").trim();

  if (clean.length <= speechLimit) return clean;
  const sentences = new Intl.Segmenter(locale[language], { granularity: "sentence" }).segment(clean);
  let end = 0;
  for (const { segment, index } of sentences) {
    if (index + segment.length > speechLimit) break;
    end = index + segment.length;
  }
  if (end) return clean.slice(0, end).trimEnd();
  const fragment = clean.slice(0, speechLimit + 1);
  const boundary = fragment.lastIndexOf(" ");
  const clipped = boundary > 0 ? fragment.slice(0, boundary) : clean.slice(0, speechLimit - 1).replace(/[\uD800-\uDBFF]$/, "");
  return clipped.trimEnd() + ".";
}

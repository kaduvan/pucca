import { routeCandidate, type Candidate } from "./routing";
import type { DemoState } from "./types";
import type { ExtractResult } from "./sarvam/contracts";
import { resolveRelativeDay } from "./time";

type Task = Omit<Candidate, "source" | "due_at"> & {
  when?: { day: "today" | "tomorrow" | "friday"; time: string };
};

const deadlines = {
  cook: { day: "tomorrow", time: "08:00" },
  fees: { day: "friday", time: "18:00" },
  refill: { day: "today", time: "18:00" },
  plumber: { day: "today", time: "18:00" },
} as const;

const tasks: readonly Task[] = [
  { title: "Arrange a backup because the cook is away", category: "food_home", when: deadlines.cook, confidence: 0.98 },
  { title: "Record the advance paid to the maid", category: "money_bills", amount: 2000, money_type: "advance", confidence: 0.98 },
  { title: "Pay the school fees", category: "money_bills", amount: 500, money_type: "due", when: deadlines.fees, confidence: 0.98 },
  { title: "Refill Paati’s medicine", category: "school_health", when: deadlines.refill, confidence: 0.98 },
  { title: "Confirm the plumber’s 6 pm visit and spending limit", category: "people_services",
    amount: 2500, money_type: "price_cap", when: deadlines.plumber, confidence: 0.98 },
];

export const samples = {
  tanglish_demo: {
    id: "tanglish_demo",
    label: "Tanglish Dump",
    language: "tanglish",
    transcript: "Cook naalaikku vara maataanga. Maid-ku 2,000 advance kuduthuten. School fees Friday 500 rupees. Paati medicine innikku mudiyum. Plumber evening 6 manikku varanum, 2,500-ku mela kudukaadha.",
    audio: "/samples/tanglish-dump.mp3",
    fallbackAudio: "/samples/tanglish-reply.wav",
    items: tasks,
    spoken_reply: "Amma, நாளைக்கு cook backup பாருங்க. Appa, maid advance 2,000 ரூபாய், school fees 500 ரூபாய், plumber limit 2,500 ரூபாய். Paati medicine refill இன்னிக்கு.",
    evening_brief: "இன்னிக்கு Paati medicine refill இருக்கு. Plumber மாலை ஆறு மணிக்கு வரணும், limit 2,500 ரூபாய். நாளைக்கு cook backup தேவை. School fees 500 ரூபாய் வெள்ளிக்கிழமை due.",
  },
  hinglish_demo: {
    id: "hinglish_demo",
    label: "Hinglish Dump",
    language: "hinglish",
    transcript: "Cook kal nahi aayegi. Maid ko 2,000 advance salary ke against de diya. School fees Friday ko 500 rupees dena hai. Dadi ki dawai aaj khatam ho jayegi. Plumber shaam 6 baje aayega, 2,500 se zyada mat dena.",
    audio: "/samples/hinglish-dump.mp3",
    fallbackAudio: "/samples/hinglish-reply.wav",
    items: tasks,
    spoken_reply: "Amma, कल cook का backup देख लें। Appa, maid का advance 2,000 रुपये, school fees 500 रुपये और plumber की limit 2,500 रुपये है। Dadi का medicine refill आज है।",
    evening_brief: "आज Dadi की medicine refill है। Plumber शाम छह बजे आएगा, limit 2,500 रुपये है। कल cook का backup चाहिए। School fees 500 रुपये Friday को देनी है।",
  },
} as const;

export type DemoSample = typeof samples[keyof typeof samples];

export function sampleDeadline(span: string, nowIst: string): string | undefined {
  const deadline = /\bfriday\b|வெள்ளிக்கிழமை|शुक्रवार/i.test(span) ? deadlines.fees
    : /\b(?:naalaikku|naalaiku|kal|tomorrow)\b|நாளைக்கு|कल/i.test(span) && /\bcook\b|சமையல்கார|कुक/i.test(span) ? deadlines.cook
    : /\bplumber\b|பிளம்பர்|प्लंबर/i.test(span) && /\b(?:evening|shaam|6\s*(?:pm|manikku|baje))\b|மாலை|शाम/i.test(span) ? deadlines.plumber
    : /\b(?:innikku|aaj|today)\b|இன்னிக்கு|இன்று|आज/i.test(span) && /\b(?:medicine|dawai|dava|dawa)\b|மருந்து|दवा/i.test(span) ? deadlines.refill : undefined;
  return deadline ? `${resolveRelativeDay(deadline.day, nowIst)}T${deadline.time}:00+05:30` : undefined;
}

export function buildSampleFallback(sample: DemoSample, state: Pick<DemoState, "household" | "profiles"> & Partial<Pick<DemoState, "learned_rules">>, nowIst: string, requestId: string) {
  const items = sample.items.map(({ when, ...task }, index) => routeCandidate({
    ...task, source: "sample",
    due_at: when ? `${resolveRelativeDay(when.day, nowIst)}T${when.time}:00+05:30` : undefined,
  }, state.profiles, { id: `${requestId}:${index}`, householdId: state.household.id, nowIst,
    ownership_rules: state.household.ownership_rules, learned_rules: state.learned_rules }));

  const reassigned = items.some(({ item }) => item.route_reason?.startsWith("Learned:"));
  const spoken_reply = reassigned
    ? sample.language === "tanglish" ? "Anju tasks ready. Yaarukku assign aachu nu board-la paarunga." :
      "Paanch tasks ready hain. Kaun kya karega, board par dekhiye."
    : sample.spoken_reply;
  const result: ExtractResult = {
    intent: "actions", actions: items.map((item) => ({ type: "create_item", ...item })),
    spoken_reply, clarify_question: null,
    request_id: requestId, metadata: { extract_ms: 0 },
  };
  return { items, spoken_reply, evening_brief: sample.evening_brief, result };
}

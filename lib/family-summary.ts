import { formatIstShort, resolveRelativeDay } from "./time";
import type { EventLog, Item, Profile } from "./types";
import type { TranslationLanguage } from "./translation";

const labels = {
  "en-IN": { heading: "Daily Family Summary", done: "Done today", carried: "Carried forward", unassigned: "Unassigned", none: "None" },
  "ta-IN": { heading: "இன்றைய குடும்பச் சுருக்கம்", done: "இன்று முடித்தவை", carried: "தள்ளிவைக்கப்பட்டவை", unassigned: "ஒதுக்கப்படாதவை", none: "இல்லை" },
  "hi-IN": { heading: "आज का परिवार सारांश", done: "आज पूरे हुए", carried: "आगे बढ़ाए गए", unassigned: "बिना ज़िम्मेदारी तय किए", none: "कोई नहीं" },
};

export function summaryScope(items: readonly Item[], events: readonly EventLog[], nowIst: string) {
  const today = resolveRelativeDay("today", nowIst);
  const shareable = items.filter((item) => item.visibility === "household");
  const lastDone = new Map<string, string>();
  for (const event of events) {
    if (event.action === "done" || (event.action === "status" && (event.details === "done" || /\bto done\b/i.test(event.details ?? "")))) {
      lastDone.set(event.item_id, event.at);
    }
  }
  const active = shareable.filter((item) => item.status !== "done" && item.status !== "cancelled");
  const done = shareable.filter((item) => {
    const completedAt = lastDone.get(item.id);
    return item.status === "done" && completedAt && resolveRelativeDay("today", completedAt) === today;
  });
  const carried = active.filter((item) => (item.carry_count ?? 0) > 0);
  return { active, done, carried };
}

export function formatFamilySummary(
  { active, done, carried }: ReturnType<typeof summaryScope>,
  profiles: readonly Profile[],
  language: TranslationLanguage | undefined,
  titles: ReadonlyMap<string, string>,
  partialTranslation: boolean,
) {
  const headings = language === "ta-IN" || language === "hi-IN" ? labels[language] : labels["en-IN"];
  const oneLine = (value: string) => value.replace(/\s+/g, " ").trim();
  const title = (item: Item) => oneLine(titles.get(item.title) ?? item.title);
  const row = (item: Item) => `- ${title(item)}${item.due_at ? ` · ${formatIstShort(item.due_at)} IST` : ""}`;
  const section = (name: string, rows: string[]) => `${oneLine(name)}\n${rows.length ? rows.join("\n") : `- ${headings.none}`}`;

  const groups = profiles.map((profile) => section(profile.name.split("/")[0], active
    .filter((item) => item.owner_id === profile.id).map(row)));
  const unassigned = active.filter((item) => !profiles.some((profile) => profile.id === item.owner_id));
  if (unassigned.length) groups.push(section(headings.unassigned, unassigned.map(row)));

  return [
    headings.heading, ...groups, section(headings.done, done.map((item) => `- ${title(item)}`)),
    section(headings.carried, carried.map((item) => `- ${title(item)} · ${item.carry_count}×`)),
    ...(partialTranslation ? ["Some translations were unavailable. Original wording is included for those items."] : []),
    "Sent from Pucca — confirm/reply in your family group.",
  ].join("\n\n");
}

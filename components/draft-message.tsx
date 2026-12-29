"use client";

import { Copy } from "lucide-react";
import { useRef, useState } from "react";
import { useTranslationText } from "@/hooks/useTranslationText";
import { formatIstShort } from "@/lib/time";
import type { Item, Person } from "@/lib/types";
import { Modal, useWorkspace } from "./pucca-shell";

type ExternalPerson = Extract<Person, { type: "external" }>;
const linkedIds = new Set(["cook", "maid", "plumber", "pharmacy", "school"]);
const names = {
  "ta-IN": "தமிழ்", "hi-IN": "हिन्दी", "en-IN": "English",
} as const;
type DraftLanguage = keyof typeof names;

export function externalContact(item: Item, people: readonly Person[]): ExternalPerson | undefined {
  const eligible = people.filter((person): person is ExternalPerson =>
    person.type === "external" && person.household_id === item.household_id && linkedIds.has(person.id));
  const named = item.related_person_name?.trim().toLowerCase();
  const direct = eligible.find((person) => person.name.toLowerCase() === named || person.id === named);
  if (direct) return direct;
  const words = new Set([item.title, item.raw_span, item.details].filter(Boolean).join(" ").toLowerCase().split(/[^\p{L}\p{N}]+/u));
  return eligible.find((person) => words.has(person.id) || words.has(person.name.toLowerCase()));
}

export default function DraftMessage({ item, person, close }: { item: Item; person: ExternalPerson; close: () => void }) {
  const { notify } = useWorkspace();
  const [language, setLanguage] = useState<DraftLanguage>(person.language === "english" ? "en-IN" : "ta-IN");
  const [edits, setEdits] = useState<Partial<Record<DraftLanguage, string>>>({});
  const input = useRef<HTMLTextAreaElement>(null);
  const title = item.title.length > 240 ? `${item.title.slice(0, 237).trimEnd()}…` : item.title;
  const when = item.due_at ? ` The requested time is ${formatIstShort(item.due_at)} IST.` : "";
  const original = `Hello. Could you please help with this request: ${title.replace(/[.!?]+$/, "")}?${when} Thank you.`;
  const translation = useTranslationText(original, "en-IN", language);
  const message = edits[language] ?? translation.text;

  async function copy() {
    try {
      await navigator.clipboard.writeText(message);
      notify("Message copied.");
    } catch {
      input.current?.focus();
      input.current?.select();
      try {
        if (document.execCommand("copy")) {
          notify("Message copied.");
          return;
        }
      } catch {
        // Keep the text selected so it can be copied manually.
      }
      notify("Message selected. Use your browser’s copy command.");
    }
  }

  return (
    <Modal title={`Draft message for ${person.name}`} close={close} drawer>
      <div className="notice-flow">
        <p className="draft-disclaimer">Draft preview only — Pucca does not send WhatsApp messages or make phone calls.</p>
        <label className="draft-label">Draft language
          <select value={language} onChange={(event) => setLanguage(event.target.value as DraftLanguage)}>
            {(Object.entries(names) as [DraftLanguage, string][]).map(([code, name]) => <option key={code} value={code}>{name}</option>)}
          </select>
        </label>
        <label className="draft-label">Message
          <textarea ref={input} className="notice-text" rows={6} value={message}
            onChange={(event) => setEdits({ ...edits, [language]: event.target.value })} />
        </label>
        {translation.loading && <p className="notice-help" role="status">Translating draft…</p>}
        {translation.failed && <div className="translation-note">
          <span>Translation unavailable. Original text shown.</span>
          <button type="button" className="button compact" onClick={translation.retry}>Retry translation</button>
        </div>}
        <button type="button" className="button primary" disabled={!message.trim()} onClick={() => void copy()}>
          <Copy size={16} aria-hidden />Copy Message
        </button>
      </div>
    </Modal>
  );
}

"use client";

import { Copy } from "lucide-react";
import { useRef, useState } from "react";
import { copyWithTextarea } from "@/lib/copy-text";
import { formatFamilySummary, summaryScope } from "@/lib/family-summary";
import { getNowIst } from "@/lib/time";
import { briefTranslationTarget, translateText } from "@/lib/translation";
import { useWorkspace } from "./pucca-shell";

export default function CopyFamilySummary() {
  const { store, visibleItems, activeProfile, briefLanguage, notify } = useWorkspace();
  const [busy, setBusy] = useState(false);
  const [manual, setManual] = useState("");
  const running = useRef(false);

  async function copy() {
    if (running.current) return;
    running.current = true;
    setBusy(true);
    setManual("");
    const scope = summaryScope(visibleItems, store.state.eventLog, getNowIst());
    const language = briefTranslationTarget(activeProfile?.id, briefLanguage) ?? (briefLanguage === "English" ? "en-IN" : undefined);
    const profiles = store.state.profiles;
    const prepared = (async () => {
      const titles = new Map<string, string>();
      let partial = false;
      if (language) {
        const unique = [...new Set([...scope.active, ...scope.done].map((item) => item.title))];
        for (let offset = 0; offset < unique.length; offset += 8) {
          await Promise.all(unique.slice(offset, offset + 8).map(async (title) => {
            try { titles.set(title, await translateText(title, "auto", language)); }
            catch { partial = true; }
          }));
        }
      }
      return { text: formatFamilySummary(scope, profiles, language, titles, partial), partial };
    })();

    let pasted = false;
    try {
      if (navigator.clipboard?.write && typeof ClipboardItem !== "undefined") {
        try {
          await navigator.clipboard.write([new ClipboardItem({
            "text/plain": prepared.then(({ text }) => new Blob([text], { type: "text/plain" })),
          })]);
          pasted = true;
        } catch { /* Some browsers require the synchronous clipboard path below. */ }
      }
      const { text, partial } = await prepared;
      if (!pasted) {
        try {
          await navigator.clipboard.writeText(text);
          pasted = true;
        } catch { pasted = copyWithTextarea(text); }
      }
      if (pasted) notify(partial ? "Summary copied with some original wording." : "Family summary copied.");
      else {
        setManual(text);
        notify("Select the summary to copy it manually.");
      }
    } catch {
      notify("The family summary could not be prepared. Try again.");
    } finally {
      running.current = false;
      setBusy(false);
    }
  }

  return (
    <div className="summary-copy">
      <button type="button" className="button brief-play" disabled={busy} onClick={() => void copy()}>
        <Copy size={15} aria-hidden />{busy ? "Preparing summary…" : "Copy Daily Family Summary"}
      </button>
      {manual && <label className="notice-help">Copy the summary manually
        <textarea className="notice-text" readOnly rows={5} value={manual} onFocus={(event) => event.currentTarget.select()} />
      </label>}
    </div>
  );
}

"use client";

import { selectLearnedContextForText } from "@/lib/learning";

import { FileUp, ScanLine } from "lucide-react";
import { useEffect, useRef, useState, type ChangeEvent } from "react";
import { prepareNoticeImage } from "@/lib/image-prep";
import { noticeTextLimit, sampleNoticePath, sampleNoticeText, type VisionResult } from "@/lib/notice-contract";
import { maxActiveItems, profileIdSchema, snapshotItem, type ApiFailure, type ExtractAction, type ExtractInput, type ExtractResult } from "@/lib/sarvam/contracts";
import type { SpeechLanguage } from "@/lib/sarvam/speech-text";
import { formatIstShort } from "@/lib/time";
import { Modal, profileName, useWorkspace } from "./pucca-shell";
import { categoryLabels, formatMoney, moneyLabels } from "./routing-card";

type Candidate = Extract<ExtractAction, { type: "create_item" }>;
type Review = { result: ExtractResult; candidates: Candidate[]; selected: string[] };
type Phase = "scan" | "route" | "save";

export default function NoticeIntake({ close, language, onAdded }: {
  close: () => void; language: SpeechLanguage; onAdded: (ids: string[]) => void;
}) {
  const { store, activeProfile, visibleItems, actor, notify } = useWorkspace();
  const running = useRef<AbortController | null>(null);
  const saving = useRef(false);
  const [phase, setPhase] = useState<Phase>();
  const [text, setText] = useState("");
  const [source, setSource] = useState<{ filename: string; cached: boolean; elapsed?: number }>();
  const [error, setError] = useState("");
  const [review, setReview] = useState<Review>();
  useEffect(() => () => running.current?.abort(), []);

  function finish(controller: AbortController) {
    if (running.current !== controller) return;
    running.current = null;
    if (!controller.signal.aborted) setPhase(undefined);
  }

  async function scan(file?: File) {
    if (running.current || saving.current) return;
    const sample = !file;
    const controller = new AbortController();
    running.current = controller;
    setPhase("scan");
    setError("");
    setReview(undefined);
    setText("");
    setSource(undefined);
    let filename = file?.name ?? "Sample school notice";
    let submitted = false;
    try {
      if (!file) {
        const response = await fetch(sampleNoticePath, { signal: controller.signal });
        if (!response.ok) throw new Error("The sample image is unavailable.");
        file = new File([await response.blob()], "school-notice.png", { type: "image/png" });
        filename = file.name;
      }
      const prepared = await prepareNoticeImage(file);
      controller.signal.throwIfAborted();
      const form = new FormData();
      form.set("image", prepared);
      if (sample) form.set("language", "en-IN");
      submitted = true;
      const response = await fetch("/api/sarvam/vision", { method: "POST", body: form, signal: controller.signal });
      const data = await response.json() as VisionResult & Partial<ApiFailure>;
      controller.signal.throwIfAborted();
      if (!response.ok) throw new Error(data.error?.message ?? "Vision could not scan this file.");
      if (!data.extracted_text?.trim()) throw new Error("Vision returned no readable text.");
      setText(data.extracted_text);
      setSource({ filename, cached: false, elapsed: data.vision_ms });
    } catch (failure) {
      if (controller.signal.aborted) return;
      setError(failure instanceof Error ? failure.message : "The notice could not be scanned.");
      if (sample && submitted) {
        setText(sampleNoticeText);
        setSource({ filename, cached: true });
      }
    } finally {
      finish(controller);
    }
  }

  function chooseFile(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (file) void scan(file);
  }

  async function routeNotice() {
    if (running.current || saving.current || !text.trim() || text.trim().length > noticeTextLimit) return;
    const controller = new AbortController();
    running.current = controller;
    setPhase("route");
    setError("");
    setReview(undefined);
    const id = crypto.randomUUID();
    const profile = profileIdSchema.safeParse(activeProfile?.id);
    const body: ExtractInput = {
      request_id: id, text: text.trim(), source: "notice",
      active_profile_id: profile.success ? profile.data : null, brief_language: language,
      ownership_rules: store.state.household.ownership_rules,
      learned_rules: selectLearnedContextForText(store.state.learned_rules, text),
      active_items: visibleItems.filter((item) => item.status !== "cancelled").slice(-maxActiveItems)
        .map((item) => snapshotItem(item, store.state.moneyEntries)),
    };
    try {
      const response = await fetch("/api/sarvam/extract", {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body), signal: controller.signal,
      });
      const result = await response.json() as ExtractResult & Partial<ApiFailure>;
      controller.signal.throwIfAborted();
      if (!response.ok) throw new Error(result.error?.message ?? "Pucca could not route the notice.");
      if (result.request_id !== id) throw new Error("Received a response for a different notice. Try again.");
      const candidates = result.actions.filter((action): action is Candidate =>
        action.type === "create_item" && action.item.source === "notice");
      if (!candidates.length) {
        throw new Error(result.clarify_question ?? result.spoken_reply ?? "No actionable items found in the notice.");
      }
      setReview({ result, candidates, selected: candidates.map(({ item }) => item.id) });
    } catch (failure) {
      if (!controller.signal.aborted) setError(failure instanceof Error ? failure.message : "Could not route the notice.");
    } finally {
      finish(controller);
    }
  }

  function confirm() {
    if (!review || !review.selected.length || saving.current || running.current) return;
    saving.current = true;
    setPhase("save");
    try {
      const actions = review.candidates.filter(({ item }) => review.selected.includes(item.id));
      const ids = store.applyExtraction({ ...review.result, actions }, actor, activeProfile?.id);
      onAdded(ids);
      notify(`Added ${ids.length} notice ${ids.length === 1 ? "item" : "items"}.`);
      close();
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : "Could not add the selected items.");
      saving.current = false;
      setPhase(undefined);
    }
  }

  const tooLong = text.trim().length > noticeTextLimit;
  return (
    <Modal title="Scan Notice" close={close} className="notice-modal">
      <div className="notice-flow">
        <section aria-labelledby="notice-scan-heading">
          <h3 id="notice-scan-heading">Scan a school or society notice</h3>
          <p className="notice-help">Use a photo or screenshot. For a PDF, upload a screenshot of page 1.</p>
          <div className="notice-tools">
            <label className="notice-upload">
              <span><FileUp size={16} aria-hidden /> Choose notice file</span>
              <input type="file" accept="image/*,.pdf" disabled={Boolean(phase)} onChange={chooseFile} />
            </label>
            <button type="button" className="button" disabled={Boolean(phase)} onClick={() => void scan()}>
              <ScanLine size={16} aria-hidden />Try Sample School Notice
            </button>
          </div>
        </section>

        {phase === "scan" && <p role="status">Preparing and scanning the notice…</p>}
        {error && <p className={source?.cached ? "notice-help" : "input-error"} role="alert">{error}</p>}
        {source && <section aria-labelledby="notice-preview-heading">
          <div className="notice-step-heading">
            <h3 id="notice-preview-heading">1. Extracted notice text</h3>
            <span className={`tag ${source.cached ? "sample-mode-fallback" : "sample-mode-live"}`}>
              {source.cached ? "Cached fallback" : `Vision OCR · ${source.elapsed} ms`}
            </span>
          </div>
          <p className="notice-help">{source.filename}. Check amounts and dates before routing.</p>
          <label className="sr-only" htmlFor="notice-text">Extracted notice text</label>
          <textarea className="notice-text" id="notice-text" rows={8} value={text} disabled={Boolean(phase)}
            onChange={(event) => { setText(event.target.value); setReview(undefined); setError(""); }} />
          {tooLong && <p className="input-error">Trim the text to {noticeTextLimit.toLocaleString("en-IN")} characters to route this notice.</p>}
          <button type="button" className="button primary" disabled={Boolean(phase) || tooLong || !text.trim()}
            onClick={() => void routeNotice()}>{phase === "route" ? "Routing notice…" : "Review routed items"}</button>
        </section>}

        {review && <section aria-labelledby="notice-review-heading">
          <h3 id="notice-review-heading">2. Review &amp; Confirm</h3>
          <p className="notice-help">Uncheck any item you don’t want on your board.</p>
          <ul className="notice-candidates">
            {review.candidates.map(({ item, moneyEntry }) => <li key={item.id}>
              <label>
                <input type="checkbox" checked={review.selected.includes(item.id)} disabled={Boolean(phase)}
                  onChange={() => setReview((current) => current && ({
                    ...current, selected: current.selected.includes(item.id)
                      ? current.selected.filter((id) => id !== item.id) : [...current.selected, item.id],
                  }))} />
                <span className="notice-candidate">
                  <strong>{item.title}</strong>
                  <span>{profileName(store.state.profiles.find((profile) => profile.id === item.owner_id))} · {categoryLabels[item.category]}</span>
                  {item.due_at && <time dateTime={item.due_at}>{formatIstShort(item.due_at)} IST</time>}
                  {moneyEntry && <span>{moneyLabels[moneyEntry.type]} {formatMoney(moneyEntry.amount)}</span>}
                  {item.status === "needs_confirmation" && <span className="item-note">Needs Confirmation{item.needs_confirmation_reason ? ` · ${item.needs_confirmation_reason}` : ""}</span>}
                </span>
              </label>
            </li>)}
          </ul>
          <button type="button" className="button primary" disabled={Boolean(phase) || !review.selected.length} onClick={confirm}>
            Confirm and add {review.selected.length} {review.selected.length === 1 ? "item" : "items"}
          </button>
        </section>}
      </div>
    </Modal>
  );
}

"use client";

import { ArrowDown, ArrowUpRight, AudioLines, CheckCheck, ChevronRight, ClipboardList, Clock3, FileUp, Play, Sparkles, TriangleAlert } from "lucide-react";
import { useEffect, useRef, useState, type FormEvent } from "react";
import { maxActiveItems, profileIdSchema, snapshotItem, type ApiFailure, type BriefInput, type ExtractInput, type ExtractResult } from "@/lib/sarvam/contracts";
import { audioPlayer, type SpeechClip } from "@/lib/audio-player";
import { resolveRelativeDay } from "@/lib/time";
import { selectLearnedContextForText } from "@/lib/learning";
import { fullPunchline } from "@/lib/branding";
import { briefTranslationTarget } from "@/lib/translation";
import { Modal, profileName, useWorkspace } from "./pucca-shell";
import RoutingCard, { isPending } from "./routing-card";
import VoiceRecorder, { type VoiceControls } from "./VoiceRecorder";
import SpeechPlayback from "./speech-playback";
import LocalizedBrief from "./localized-brief";
import NoticeIntake from "./notice-intake";
import CopyFamilySummary from "./copy-family-summary";
import { JudgeStrip, LoadBalanceStrip } from "./today-strips";
import { useJudgeSample } from "@/hooks/useJudgeSample";
import { useJudgeProgress } from "@/hooks/useJudgeProgress";
import { samples, type DemoSample } from "@/lib/samples";
import type { Item } from "@/lib/types";

const filters = ["All", "Needs Confirmation", "Pending", "Done"] as const;
const languageIds = { Tanglish: "tanglish", தமிழ்: "tamil", Hinglish: "hinglish", English: "english" } as const;

function EveningBrief({ voice, cached, closeStep }: { voice: VoiceControls; cached?: SpeechClip; closeStep: () => void }) {
  const { visibleItems, briefLanguage, nowIst, store, activeProfile, actor, act, changeItem } = useWorkspace();
  const [brief, setBrief] = useState<{ clip: SpeechClip; fingerprint: string; fallback: boolean }>();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [nudge, setNudge] = useState<{ itemId: string; clip: SpeechClip }>();
  const request = useRef<{ controller: AbortController; id: string } | undefined>(undefined);
  useEffect(() => () => {
    const current = request.current;
    if (current) {
      request.current = undefined;
      current.controller.abort();
      audioPlayer.cancel(current.id);
    }
  }, []);
  const tomorrow = resolveRelativeDay("tomorrow", nowIst);
  const done = visibleItems.filter((item) => item.status === "done");
  const pending = visibleItems.filter(isPending);
  const unconfirmed = visibleItems.filter((item) => item.status === "needs_confirmation");
  const dueTomorrow = visibleItems.filter((item) => item.due_at && item.status !== "cancelled" &&
    item.status !== "done" && resolveRelativeDay("today", item.due_at) === tomorrow);
  const counts = [
    { name: "Done", count: done.length, Icon: CheckCheck },
    { name: "Pending", count: pending.length, Icon: Clock3 },
    { name: "Unconfirmed", count: unconfirmed.length, Icon: TriangleAlert },
    { name: "Tomorrow", count: dueTomorrow.length, Icon: ArrowUpRight },
  ];
  const compact = (items: typeof visibleItems) => items.slice(-maxActiveItems).map((item) => snapshotItem(item, store.state.moneyEntries));
  const target = briefTranslationTarget(activeProfile?.id, briefLanguage);
  const nudgeCandidates = pending.filter((item) => item.status === "confirmed" || item.status === "overdue");
  const cutoff = `${resolveRelativeDay("today", nowIst)}T17:30:00+05:30`;
  const nudgeTarget = nudgeCandidates.find((item) => {
    const scheduled = item.remind_at ?? item.due_at;
    return scheduled && Date.parse(scheduled) <= Date.parse(cutoff);
  }) ?? nudgeCandidates[0];
  const nudgedItem = visibleItems.find((item) => item.id === nudge?.itemId);
  const body: BriefInput = {
    brief_language: target ? "english" : languageIds[briefLanguage],
    done: compact(done), pending: compact(pending), unconfirmed: compact(unconfirmed), tomorrow: compact(dueTomorrow),
    carried: compact([...pending, ...unconfirmed].filter((item) => (item.carry_count ?? 0) > 0)),
  };
  const fingerprint = JSON.stringify([activeProfile?.id, body, target]);
  const currentGeneratedBrief = brief?.fingerprint === fingerprint ? brief : undefined;
  const currentBrief = cached ?? currentGeneratedBrief?.clip;

  function simulateNudge() {
    if (!nudgeTarget || voice.disabled) return;
    const current = store.getSnapshot().items.find((item) => item.id === nudgeTarget.id);
    if (!current || (current.status !== "confirmed" && current.status !== "overdue")) return;
    act(() => {
      store.setItemStatus(current.id, "reminded", actor, "Simulated demo reminder");
      const id = crypto.randomUUID();
      const language = target === "ta-IN" ? "tamil" : target === "hi-IN" ? "hinglish" : languageIds[briefLanguage];
      const title = current.title.slice(0, 180);
      const text = {
        english: `Demo reminder. Time to check on ${title}.`,
        tamil: `மாதிரி நினைவூட்டல். ${title}, இதைக் கவனிக்க வேண்டிய நேரம்.`,
        tanglish: `Demo நினைவூட்டல். ${title}, இப்போ இதைப் பார்க்கலாம்.`,
        hinglish: `यह demo reminder है। ${title}, इसे अब देख लें।`,
      }[language];
      audioPlayer.reserve(id);
      audioPlayer.prime();
      setNudge({ itemId: current.id, clip: { id, text, language } });
    });
  }

  async function playBrief() {
    if (request.current || voice.disabled || currentBrief) return;
    const id = crypto.randomUUID();
    const controller = new AbortController();
    request.current = { controller, id };
    audioPlayer.reserve(id);
    audioPlayer.prime();
    setBusy(true);
    setError("");
    try {
      const response = await fetch("/api/sarvam/brief", {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body), signal: controller.signal,
      });
      const result = await response.json();
      if (!response.ok || typeof result.spoken_reply !== "string" || !result.spoken_reply.trim()) throw new Error("Brief unavailable.");
      if (request.current?.id === id) {
        setBrief({
          clip: { id, text: result.spoken_reply, language: body.brief_language },
          fingerprint,
          fallback: result.source === "fallback",
        });
      }
    } catch {
      if (request.current?.id === id) {
        audioPlayer.cancel(id);
        setError("Could not prepare the brief. Try again.");
      }
    } finally {
      if (request.current?.id === id) {
        request.current = undefined;
        setBusy(false);
      }
    }
  }
  return (
    <aside className="evening-brief" aria-labelledby="brief-title">
      <div className="brief-heading">
        <span className="brief-icon"><AudioLines size={20} aria-hidden /></span>
        <div><h2 id="brief-title">Evening Brief</h2><p>{target === "ta-IN" ? "தமிழ்" : target === "hi-IN" ? "हिन्दी" : briefLanguage} · IST</p></div>
      </div>
      <dl className="brief-stats">
        {counts.map(({ name, count, Icon }) => (
          <div key={name}><dt><Icon size={14} aria-hidden />{name}</dt><dd>{count}</dd></div>
        ))}
      </dl>
      {!currentBrief && <button type="button" className="button brief-play" disabled={busy || voice.disabled} onClick={() => void playBrief()}>
        <Play size={15} aria-hidden />{busy ? "Preparing brief…" : "Play Evening Brief"}
      </button>}
      {error && <p className="brief-reply" role="alert">{error}</p>}
      {currentBrief && <div className="brief-reply">
        {cached && <strong>Cached sample brief</strong>}
        {!cached && currentGeneratedBrief?.fallback && <strong>Local brief fallback</strong>}
        <LocalizedBrief clip={currentBrief} target={target} disabled={voice.disabled} onPlayback={closeStep} />
      </div>}
      <CopyFamilySummary />
      <button type="button" className="button brief-play" disabled={!nudgeTarget || voice.disabled} onClick={simulateNudge}>
        <Clock3 size={15} aria-hidden />Simulate 5:30 PM Nudge
      </button>
      {nudge && nudgedItem && <div className="brief-reply nudge-banner">
        <span className="tag">Simulated nudge — no real push/SMS sent</span>
        <p role="status">{nudge.clip.text}</p>
        {nudgedItem.status === "reminded" && <button type="button" className="button compact primary task-action"
          onClick={() => {
            changeItem(nudgedItem, "status", "done");
            if (store.getSnapshot().items.find((item) => item.id === nudgedItem.id)?.status === "done") closeStep();
          }}>Mark Done</button>}
        <SpeechPlayback clip={nudge.clip} kind="Nudge" disabled={voice.disabled} />
      </div>}
      <VoiceRecorder compact {...voice} />
    </aside>
  );
}

export default function TodayScreen() {
  const { store, activeProfile, visibleItems, actor, briefLanguage, selectProfile, trackEdit } = useWorkspace();
  const judge = useJudgeProgress(store.subscribe, store.getSnapshot);
  const [dump, setDump] = useState("");
  const [filter, setFilter] = useState<typeof filters[number]>("All");
  const [inputError, setInputError] = useState("");
  const [busy, setBusy] = useState(false);
  const [voiceOwner, setVoiceOwner] = useState<"dump" | "brief">();
  const voiceLock = useRef<"dump" | "brief" | undefined>(undefined);
  const [reply, setReply] = useState<Pick<ExtractResult, "intent" | "clarify_question"> & { clip: SpeechClip; elapsed?: number }>();
  const [highlighted, setHighlighted] = useState<string[]>([]);
  const [sampleToReplace, setSampleToReplace] = useState<DemoSample>();
  const [transcribeSamples, setTranscribeSamples] = useState(false);
  const [cachedBrief, setCachedBrief] = useState<{ clip: SpeechClip; items: readonly Item[] }>();
  const [debug, setDebug] = useState(false);
  const [noticeOpen, setNoticeOpen] = useState(false);
  const inFlight = useRef<AbortController | null>(null);
  const previousRequest = useRef<{ fingerprint: string; id: string } | null>(null);
  const judgeSample = useJudgeSample(store.getSnapshot, ({ result, clip, fallbackBrief }, baseline) => {
    setHighlighted(store.applyExtraction(result, "Household", undefined, baseline));
    setCachedBrief(fallbackBrief ? { clip: fallbackBrief, items: store.getSnapshot().items } : undefined);
    setReply({ intent: result.intent, clip, clarify_question: result.clarify_question });
    selectProfile("all");
    setFilter("All");
  });

  useEffect(() => () => {
    inFlight.current?.abort();
    audioPlayer.stop();
  }, []);
  useEffect(() => {
    if (!highlighted.length) return;
    const timer = window.setTimeout(() => setHighlighted([]), 2800);
    return () => window.clearTimeout(timer);
  }, [highlighted]);
  const items = visibleItems.filter((item) => {
    if (filter === "Needs Confirmation") return item.status === "needs_confirmation";
    if (filter === "Pending") return isPending(item);
    if (filter === "Done") return item.status === "done";
    return true;
  });

  async function submitDump(value: string, source: "text" | "voice") {
    if (inFlight.current || voiceLock.current || judgeSample.busy) return false;
    const text = value.trim();
    if (!text) {
      setInputError("Add a task or paste a household dump first.");
      return false;
    }
    if (text.length > 1500) {
      setInputError("Shorten the dump to 1,500 characters before routing.");
      return false;
    }
    const profile = profileIdSchema.safeParse(activeProfile?.id);
    const body: Omit<ExtractInput, "request_id"> = {
      text,
      source,
      active_profile_id: profile.success ? profile.data : null,
      ownership_rules: store.state.household.ownership_rules,
      learned_rules: selectLearnedContextForText(store.state.learned_rules, text),
      brief_language: languageIds[briefLanguage],
      active_items: visibleItems.filter((item) => item.status !== "cancelled")
        .slice(-maxActiveItems).map((item) => snapshotItem(item, store.state.moneyEntries)),
    };
    const fingerprint = JSON.stringify(body);
    const requestId = previousRequest.current?.fingerprint === fingerprint
      ? previousRequest.current.id : crypto.randomUUID();
    previousRequest.current = { fingerprint, id: requestId };
    const controller = new AbortController();
    inFlight.current = controller;
    audioPlayer.reserve(requestId);
    audioPlayer.prime();
    setBusy(true);
    setInputError("");
    setReply(undefined);

    try {
      const response = await fetch("/api/sarvam/extract", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ...body, request_id: requestId }),
        signal: controller.signal,
      });
      if (!response.ok) {
        const failure = await response.json().catch(() => undefined) as ApiFailure | undefined;
        throw new Error(failure?.error.message ?? "Pucca could not route this dump. Try again.");
      }
      const result = await response.json() as ExtractResult;
      if (controller.signal.aborted || inFlight.current !== controller) return false;
      if (result.request_id !== requestId) throw new Error("Received a reply for another dump. Try again.");
      if (result.intent === "actions") {
        const correction = result.actions.findLast((action) =>
          action.type === "update_item" && (action.patch.owner_id || action.patch.category || action.money));
        const apply = () => store.applyExtraction(result, actor, activeProfile?.id);
        const changed = correction?.type === "update_item"
          ? trackEdit(correction.target.id, apply, "Item updated.") : apply();
        setHighlighted(changed);
        if (source === "voice" && result.actions.some((action) =>
          action.type === "update_item" && action.patch.status === "done" && changed.includes(action.target.id))) judge.closeStep();
        setFilter("All");
        if (source === "text") setDump("");
      }
      setReply({
        intent: result.intent, clip: { id: result.request_id, text: result.spoken_reply, language: body.brief_language },
        clarify_question: result.clarify_question,
        elapsed: new URLSearchParams(window.location.search).get("debug") === "1" ? result.metadata.extract_ms : undefined,
      });
      previousRequest.current = null;
      return result.intent === "actions";
    } catch (error) {
      audioPlayer.cancel(requestId);
      if (!controller.signal.aborted) setInputError(error instanceof Error ? error.message : "Could not submit the dump.");
      return false;
    } finally {
      if (inFlight.current === controller) {
        inFlight.current = null;
        if (!controller.signal.aborted) setBusy(false);
      }
    }
  }

  function claimVoice(id: "dump" | "brief") {
    if (voiceLock.current || inFlight.current || judgeSample.busy) return false;
    voiceLock.current = id;
    audioPlayer.stop();
    setVoiceOwner(id);
    return true;
  }

  function releaseVoice() {
    voiceLock.current = undefined;
    setVoiceOwner(undefined);
  }

  function routeVoice(text: string) {
    return submitDump(text, "voice");
  }

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    void submitDump(dump, "text");
  }

  function startSample(sample: DemoSample) {
    setSampleToReplace(undefined);
    setInputError("");
    setReply(undefined);
    setDebug(new URLSearchParams(window.location.search).get("debug") === "1");
    void judgeSample.start(sample, transcribeSamples);
  }

  function playSample(sample: DemoSample) {
    if (judgeSample.busy || inFlight.current || voiceLock.current) return;
    if (store.getSnapshot().items.length) setSampleToReplace(sample);
    else startSample(sample);
  }
  const { run } = judgeSample;

  return (
    <>
      <section className="page-title today-title">
        <div><p className="eyebrow">Home · Household</p><h1>Today</h1></div>
        <p className="page-intro">Get it out of your head and into the right hands.</p>
      </section>
      <section className="composer" aria-labelledby="composer-title">
        <div className="composer-heading">
          <div><h2 id="composer-title">What needs doing?</h2>
            {store.state.items.length > 0 && <p>Drop tasks, payments, and reminders in one go.</p>}</div>
          <span className="local-tag"><span aria-hidden />Typed routing</span>
        </div>
        {store.state.items.length === 0 && <p className="empty-punchline">{fullPunchline}</p>}
        <form onSubmit={submit}>
          <div className="composer-input">
            <VoiceRecorder claim={() => claimVoice("dump")} release={releaseVoice}
              disabled={busy || judgeSample.busy || voiceOwner === "brief"} onRun={routeVoice} />
            <div className="input-wrap">
              <label htmlFor="household-dump" className="sr-only">Household dump</label>
              <textarea id="household-dump" rows={2} value={dump} maxLength={1500} disabled={busy} aria-describedby={inputError ? "dump-error" : undefined}
                aria-invalid={Boolean(inputError)} placeholder="Groceries tomorrow. Pay the electricity bill ₹500…" onChange={(event) => { setDump(event.target.value); setInputError(""); }} />
            </div>
            <button className="button primary submit-button" type="submit" disabled={busy || judgeSample.busy || Boolean(voiceOwner)}>
              {busy ? "Routing…" : "Submit"} <ChevronRight size={17} aria-hidden />
            </button>
          </div>
          {inputError && <p className="input-error" id="dump-error" role="alert">{inputError}</p>}
        </form>
        {reply && <div className={`extract-reply extract-${reply.intent}`} role="status" aria-live="polite">
          <strong>{reply.intent === "clarify" ? "Pucca needs a detail" : reply.intent === "out_of_scope" ? "Outside Pucca’s scope" : "Pucca’s reply"}</strong>
          <p>{reply.clip.text}</p>
          {reply.clarify_question && reply.clarify_question !== reply.clip.text && <p>{reply.clarify_question}</p>}
          {reply.elapsed !== undefined && <small>Extraction · {reply.elapsed} ms</small>}
          <SpeechPlayback clip={reply.clip} kind="Reply" disabled={Boolean(voiceOwner)} />
        </div>}
        <div className="composer-tools">
          <button className="button compact" type="button" disabled={busy || judgeSample.busy || Boolean(voiceOwner)}
            onClick={() => setNoticeOpen(true)}><FileUp size={16} aria-hidden />Scan Notice</button>
          <div className="sample-buttons">
            {Object.values(samples).map((sample) => <button key={sample.id} className="button compact sample-button" type="button"
              disabled={busy || judgeSample.busy || Boolean(voiceOwner)} onClick={() => playSample(sample)}>
              <Play size={14} aria-hidden />Play {sample.label}
            </button>)}
          </div>
        </div>
        <label className="sample-option"><input type="checkbox" checked={transcribeSamples} disabled={judgeSample.busy}
          onChange={(event) => setTranscribeSamples(event.target.checked)} /> Transcribe sample audio if available</label>
        {run && <div className="sample-run">
          <div className="sample-run-heading">
            <strong>{run.sample.label}</strong>
            {run.mode && <span className={`tag sample-mode-${run.mode.toLowerCase()}`}>
              {run.mode === "Live" ? "Live Sarvam Pipeline" : "Cached fallback used (live API slow/unavailable)"}
            </span>}
          </div>
          <div className="sample-transcript" data-animating={run.animating || run.playing}>
            <span role="status">{run.playing ? "Playing sample audio" : run.animating ? "Reading sample transcript" : "Sample transcript"}</span>
            <p>{run.transcript}</p>
          </div>
          {run.error && <p className="input-error" role="alert">{run.error}</p>}
          {run.tts?.prerecorded && <p className="sample-audio-note">Playing the prerecorded fallback reply.</p>}
          {debug && <details className="sample-debug" open>
            <summary>Pipeline timings</summary>
            <dl>
              <div><dt>STT ms</dt><dd>{run.sttMs ?? "—"}</dd></div>
              <div><dt>Extract ms</dt><dd>{run.extractMs ?? "—"}</dd></div>
              <div><dt>TTS ms</dt><dd>{run.tts?.ms ?? "—"}</dd></div>
              <div><dt>Cache HIT/MISS</dt><dd>{run.tts?.cache ?? "—"}</dd></div>
              <div><dt>Mode (Live/Fallback)</dt><dd>{run.mode ?? "—"}</dd></div>
            </dl>
            {[run.sttError, run.extractError, run.tts?.error].filter(Boolean).map((error) => <p key={error}>{error}</p>)}
          </details>}
        </div>}
      </section>
      <JudgeStrip progress={judge.progress} hide={judge.hide} />
      <div className="board-layout">
        <section aria-labelledby="board-title" className="board">
          <LoadBalanceStrip />
          <div className="section-heading">
            <div><h2 id="board-title">Routing Board</h2><p>{activeProfile ? `Visible to ${profileName(activeProfile)}` : "One glance at who’s doing what."}</p></div>
            <span className="count-label">{visibleItems.length} {visibleItems.length === 1 ? "item" : "items"}</span>
          </div>
          <div className="filters" role="group" aria-label="Board status filters">
            {filters.map((option) => <button key={option} type="button" aria-pressed={option === filter} onClick={() => setFilter(option)}>{option}</button>)}
          </div>
          {items.length > 0 ? (
            <div className="routing-grid">{items.map((item) => <RoutingCard key={item.id} item={item} highlighted={highlighted.includes(item.id)} />)}</div>
          ) : visibleItems.length === 0 ? (
            <div className="empty-state">
              <span className="empty-icon"><ClipboardList size={29} aria-hidden /></span>
              <h3>{store.state.items.length ? "Nothing visible here yet" : "Your board is ready"}</h3>
              {store.state.items.length ? <p>Switch profiles to see other items in the household view.</p> : (
                <><p>In 60 seconds, go from a household dump to a plan everyone can follow.</p>
                  <ol className="flow-list">
                    <li><span>1</span>Type or try a sample</li>
                    <li><span>2</span>Review who owns each task</li>
                    <li><span>3</span>Confirm and follow through</li>
                  </ol>
                  <button type="button" className="button compact" onClick={() => {
                    document.getElementById("household-dump")?.focus();
                  }}><ArrowDown size={15} className="point-up" aria-hidden />Add your first task</button>
                </>
              )}
            </div>
          ) : <p className="empty-inline"><Sparkles size={16} aria-hidden />No items match this filter.</p>}
        </section>
        <EveningBrief closeStep={judge.closeStep} cached={!activeProfile && cachedBrief?.items === store.state.items ? cachedBrief.clip : undefined} voice={{
          claim: () => claimVoice("brief"), release: releaseVoice,
          disabled: busy || judgeSample.busy || Boolean(voiceOwner), onRun: routeVoice,
        }} />
      </div>
      {sampleToReplace && <Modal title="Replace board with sample?" close={() => setSampleToReplace(undefined)}>
        <p className="modal-description">This replaces the current cards, money entries, and history with the {sampleToReplace.label}.</p>
        <div className="modal-actions">
          <button className="button" type="button" onClick={() => setSampleToReplace(undefined)}>Keep board</button>
          <button className="button primary" type="button" onClick={() => startSample(sampleToReplace)}>Replace board</button>
        </div>
      </Modal>}
      {noticeOpen && <NoticeIntake close={() => setNoticeOpen(false)} language={languageIds[briefLanguage]}
        onAdded={(ids) => { setHighlighted(ids); setFilter("All"); }} />}
    </>
  );
}

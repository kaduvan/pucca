"use client";

import { ArrowLeft, ArrowUpRight, AudioLines, CheckCheck, ChevronRight, Clock3, FileUp, PencilLine, Play, TriangleAlert } from "lucide-react";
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
type TodayView = "start" | "own" | "demo" | "review";

function EveningBrief({ voice, cached, closeStep }: { voice: VoiceControls; cached?: SpeechClip; closeStep: () => void }) {
  const { visibleItems, briefLanguage, nowIst, store, activeProfile, actor, act, changeItem } = useWorkspace();
  const [brief, setBrief] = useState<{ clip: SpeechClip; fingerprint: string; fallback: boolean }>();
  const [playedCached, setPlayedCached] = useState<string>();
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
  const currentBrief = cached && cached.id === playedCached ? cached : currentGeneratedBrief?.clip;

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
    if (cached) {
      audioPlayer.reserve(cached.id);
      audioPlayer.prime();
      setPlayedCached(cached.id);
      return;
    }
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
        {currentBrief === cached && <strong>Cached sample brief</strong>}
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
  const [view, setView] = useState<TodayView>("start");
  const [latestIds, setLatestIds] = useState<string[]>([]);
  const [showSaved, setShowSaved] = useState(false);
  const [intakeSource, setIntakeSource] = useState<"demo" | "own" | "notice">();
  const [dump, setDump] = useState("");
  const [filter, setFilter] = useState<typeof filters[number]>("All");
  const [inputError, setInputError] = useState("");
  const [busy, setBusy] = useState(false);
  const [voiceOwner, setVoiceOwner] = useState<"dump" | "brief">();
  const voiceLock = useRef<"dump" | "brief" | undefined>(undefined);
  const [reply, setReply] = useState<Pick<ExtractResult, "intent" | "clarify_question"> & {
    clip: SpeechClip; elapsed?: number; mode?: ExtractResult["metadata"]["mode"];
  }>();
  const [highlighted, setHighlighted] = useState<string[]>([]);
  const [sampleToReplace, setSampleToReplace] = useState<DemoSample>();
  const [transcribeSamples, setTranscribeSamples] = useState(false);
  const [cachedBrief, setCachedBrief] = useState<{ clip: SpeechClip; items: readonly Item[] }>();
  const [debug, setDebug] = useState(false);
  const [noticeOpen, setNoticeOpen] = useState(false);
  const inFlight = useRef<AbortController | null>(null);
  const previousRequest = useRef<{ fingerprint: string; id: string } | null>(null);
  const inputRef = useRef<HTMLTextAreaElement>(null);
  const resultRef = useRef<HTMLHeadingElement>(null);
  const judgeSample = useJudgeSample(store.getSnapshot, ({ result, clip, fallbackBrief }, baseline) => {
    const changed = store.applyExtraction(result, "Household", undefined, baseline);
    setCachedBrief(fallbackBrief ? { clip: fallbackBrief, items: store.getSnapshot().items } : undefined);
    setReply({ intent: result.intent, clip, clarify_question: result.clarify_question });
    selectProfile("all");
    review(changed, "demo");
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
  useEffect(() => {
    if (view === "own") inputRef.current?.focus();
    if (view === "review") resultRef.current?.focus();
  }, [view, latestIds]);

  const reviewed = showSaved ? visibleItems : visibleItems.filter(({ id }) => latestIds.includes(id));
  const items = reviewed.filter((item) => {
    if (!showSaved) return true;
    if (filter === "Needs Confirmation") return item.status === "needs_confirmation";
    if (filter === "Pending") return isPending(item);
    if (filter === "Done") return item.status === "done";
    return true;
  });
  const allocation = new Map<string | undefined, number>();
  for (const item of reviewed) allocation.set(item.owner_id, (allocation.get(item.owner_id) ?? 0) + 1);

  function review(ids: string[], source: NonNullable<typeof intakeSource>) {
    if (!ids.length) return;
    setLatestIds(ids);
    setIntakeSource(source);
    setHighlighted(ids);
    setShowSaved(false);
    setFilter("All");
    setView("review");
  }

  function enterOwnTask() {
    setInputError("");
    setReply(undefined);
    setView("own");
  }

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
      if (result.metadata.mode === "suggested") audioPlayer.cancel(requestId);
      if (result.intent === "actions") {
        const correction = result.actions.findLast((action) =>
          action.type === "update_item" && (action.patch.owner_id || action.patch.category || action.money));
        const apply = () => store.applyExtraction(result, actor, activeProfile?.id);
        const changed = correction?.type === "update_item"
          ? trackEdit(correction.target.id, apply, "Item updated.") : apply();
        review(changed, "own");
        if (source === "voice" && result.actions.some((action) =>
          action.type === "update_item" && action.patch.status === "done" && changed.includes(action.target.id))) judge.closeStep();
        if (source === "text") setDump("");
      } else {
        setView("own");
      }
      setReply({
        intent: result.intent, clip: { id: result.request_id, text: result.spoken_reply, language: body.brief_language },
        clarify_question: result.clarify_question,
        mode: result.metadata.mode,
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
    setView("demo");
    setDebug(new URLSearchParams(window.location.search).get("debug") === "1");
    void judgeSample.start(sample, transcribeSamples);
  }

  function playSample(sample: DemoSample) {
    if (judgeSample.busy || inFlight.current || voiceLock.current) return;
    if (store.getSnapshot().items.length) setSampleToReplace(sample);
    else startSample(sample);
  }
  const { run } = judgeSample;
  const working = busy || judgeSample.busy || Boolean(voiceOwner);
  const demoReview = view === "review" && intakeSource === "demo" && !showSaved;
  const demoBadge = run?.mode && <span className={"tag sample-mode-" + run.mode.toLowerCase()}>
    {run.mode === "Live" ? "Live Sarvam Pipeline" : "Cached fallback used (live API slow/unavailable)"}
  </span>;

  return (
    <div className="today-workspace" data-today-view={view}>
      {view === "start" && (
        <section className="intake-start" aria-labelledby="intake-title">
          <h1 id="intake-title">Amma can’t remember everything.</h1>
          <p className={store.state.items.length ? "intake-intro" : "empty-punchline"}>
            {store.state.items.length ? "Route a household task to the right person." : fullPunchline}
          </p>
          <div className="intake-choices">
            <button className="intake-choice demo-choice" type="button" aria-labelledby="play-demo-label" aria-describedby="play-demo-description"
              onClick={() => playSample(samples.tanglish_demo)}>
              <span className="intake-choice-icon"><Play size={21} aria-hidden /></span>
              <span><strong id="play-demo-label">Play demo</strong><small id="play-demo-description">See how a Tanglish sample gets routed.</small></span>
              <ChevronRight size={18} aria-hidden />
            </button>
            <button className="intake-choice" type="button" aria-labelledby="own-task-label" aria-describedby="own-task-description"
              onClick={enterOwnTask}>
              <span className="intake-choice-icon"><PencilLine size={21} aria-hidden /></span>
              <span><strong id="own-task-label">Enter my own</strong><small id="own-task-description">Type a task, record your voice, or scan a notice.</small></span>
              <ChevronRight size={18} aria-hidden />
            </button>
          </div>
          {store.state.items.length > 0 && (
            <button className="saved-task-link" type="button" onClick={() => { setShowSaved(true); setFilter("All"); setView("review"); }}>
              View saved tasks <ChevronRight size={15} aria-hidden />
            </button>
          )}
        </section>
      )}

      {view !== "start" && (
        <>
          <button className="today-back button quiet" type="button" disabled={working} onClick={() => {
            setReply(undefined);
            setInputError("");
            setView("start");
          }}><ArrowLeft size={16} aria-hidden />{view === "review" ? "New task or demo" : "Back to choices"}</button>

          {view === "own" && (
            <section className="intake-panel" aria-labelledby="own-title">
              <h1 id="own-title">Enter my own</h1>
              <form onSubmit={submit}>
                <label htmlFor="household-dump">What needs doing?</label>
                <textarea ref={inputRef} id="household-dump" rows={3} value={dump} maxLength={1500} disabled={working}
                  aria-describedby={inputError ? "dump-error" : undefined} aria-invalid={Boolean(inputError)}
                  placeholder="Groceries tomorrow. Pay the electricity bill ₹500…"
                  onChange={(event) => { setDump(event.target.value); setInputError(""); }} />
                <button className="button primary intake-submit" type="submit" disabled={working}>
                  {busy ? "Routing…" : "Route tasks"}<ChevronRight size={16} aria-hidden />
                </button>
              </form>
              <div className="intake-alternatives">
                <VoiceRecorder claim={() => claimVoice("dump")} release={releaseVoice}
                  disabled={busy || judgeSample.busy || voiceOwner === "brief"} onRun={routeVoice} />
                <button className="button" type="button" disabled={working} onClick={() => setNoticeOpen(true)}>
                  <FileUp size={16} aria-hidden />Scan notice
                </button>
              </div>
            </section>
          )}

          {view === "demo" && (
            <section className="intake-panel" aria-labelledby="demo-title">
              <h1 id="demo-title">Play demo</h1>
              {judgeSample.busy && <p className="intake-progress" role="status">Routing the sample…</p>}
            </section>
          )}

          {inputError && <p className="input-error" id="dump-error" role="alert">{inputError}</p>}
          {busy && <p className="intake-progress" role="status">Finding tasks and assigning owners…</p>}

          {view === "review" && (
            <section className="intake-panel review-panel" aria-labelledby="board-title">
              <div className="review-heading">
                <div>
                  <h1 id="board-title" ref={resultRef} tabIndex={-1}>
                    {showSaved ? "Saved tasks" : intakeSource === "demo" ? "Demo routing" : "Your routing results"}
                  </h1>
                  <p>{showSaved
                    ? activeProfile ? "Visible to " + profileName(activeProfile) : "All household tasks saved in this browser."
                    : "Tasks from this submission. Review who owns each one."}</p>
                  {demoReview && demoBadge}
                  {!showSaved && reply?.mode === "suggested" && <span className="tag">Suggested by household rules</span>}
                </div>
                <span className="count-label">{reviewed.length} {reviewed.length === 1 ? "task" : "tasks"}</span>
              </div>
              {latestIds.length > 0 && (
                <div className="result-scope" role="group" aria-label="Which tasks to show">
                  <button type="button" aria-pressed={!showSaved} onClick={() => setShowSaved(false)}>This submission</button>
                  <button type="button" aria-pressed={showSaved} onClick={() => setShowSaved(true)}>All saved tasks</button>
                </div>
              )}
              {allocation.size > 0 && (
                <ul className="allocation-list" aria-label="Task allocation">
                  {Array.from(allocation, ([id, count]) => (
                    <li key={id ?? "unassigned"}>{profileName(store.state.profiles.find((profile) => profile.id === id))} <strong>{count}</strong></li>
                  ))}
                </ul>
              )}
              {demoReview && <button type="button" className="button demo-next" disabled={working} onClick={enterOwnTask}>
                Try your own task <ChevronRight size={15} aria-hidden />
              </button>}
              {showSaved && reviewed.length > 0 && (
                <div className="filters" role="group" aria-label="Board status filters">
                  {filters.map((option) => <button key={option} type="button" aria-pressed={option === filter} onClick={() => setFilter(option)}>{option}</button>)}
                </div>
              )}
              {items.length > 0 ? (
                <div className="routing-grid">{items.map((item) => (
                  <RoutingCard key={item.id} item={item} condensed highlighted={highlighted.includes(item.id)} />
                ))}</div>
              ) : (
                <p className="empty-inline">{reviewed.length > 0 ? "No tasks match this filter." : activeProfile
                  ? "No tasks in this view are visible to this profile. Switch profiles to review them."
                  : "There are no saved tasks here."}</p>
              )}
            </section>
          )}

          {reply && <div className={"extract-reply extract-" + reply.intent} role="status" aria-live="polite">
            <strong>{reply.intent === "clarify" ? "Pucca needs a detail" : reply.intent === "out_of_scope" ? "Outside Pucca’s scope" : "Pucca’s reply"}</strong>
            <p>{reply.clip.text}</p>
            {reply.clarify_question && reply.clarify_question !== reply.clip.text && <p>{reply.clarify_question}</p>}
            {reply.elapsed !== undefined && <small>Extraction · {reply.elapsed} ms</small>}
            {reply.mode !== "suggested" && <SpeechPlayback clip={reply.clip} kind="Reply" disabled={Boolean(voiceOwner)} />}
          </div>}

          {run && (view === "demo" || demoReview) && (
            <section className="sample-run" aria-label="Demo details">
              <div className="sample-run-heading">
                <strong>{run.sample.label}</strong>
                {view === "demo" && demoBadge}
              </div>
              <details className="sample-transcript" open={view === "demo" || undefined}>
                <summary>Sample transcript</summary><p>{run.transcript}</p>
              </details>
              {run.error && <p className="input-error" role="alert">{run.error}</p>}
              {run.tts?.prerecorded && <p className="sample-audio-note">Playing the prerecorded fallback reply.</p>}
              <details className="secondary-panel">
                <summary>Demo options</summary>
                <div className="sample-buttons">
                  {Object.values(samples).map((sample) => <button key={sample.id} className="button sample-button" type="button"
                    disabled={working} onClick={() => playSample(sample)}><Play size={14} aria-hidden />Play {sample.label}</button>)}
                </div>
                <label className="sample-option"><input type="checkbox" checked={transcribeSamples} disabled={working}
                  onChange={(event) => setTranscribeSamples(event.target.checked)} /> Transcribe sample audio if available</label>
              </details>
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
            </section>
          )}

          {view === "review" && (
            <details className="secondary-panel review-tools">
              <summary>Evening brief and household tools</summary>
              <LoadBalanceStrip />
              {intakeSource === "demo" && <JudgeStrip progress={judge.progress} hide={judge.hide} />}
              <EveningBrief closeStep={judge.closeStep} cached={!activeProfile && cachedBrief?.items === store.state.items ? cachedBrief.clip : undefined} voice={{
                claim: () => claimVoice("brief"), release: releaseVoice, disabled: working, onRun: routeVoice,
              }} />
            </details>
          )}
        </>
      )}

      {sampleToReplace && <Modal title="Replace board with sample?" close={() => setSampleToReplace(undefined)}>
        <p className="modal-description">This replaces the current cards, money entries, and history with the {sampleToReplace.label}.</p>
        <div className="modal-actions">
          <button className="button" type="button" onClick={() => setSampleToReplace(undefined)}>Keep board</button>
          <button className="button primary" type="button" onClick={() => startSample(sampleToReplace)}>Replace board</button>
        </div>
      </Modal>}
      {noticeOpen && <NoticeIntake close={() => setNoticeOpen(false)} language={languageIds[briefLanguage]}
        onAdded={(ids) => review(ids, "notice")} />}
    </div>
  );
}

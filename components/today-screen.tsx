"use client";

import { ArrowDown, ArrowUpRight, AudioLines, CheckCheck, ChevronRight, ClipboardList, Clock3, FileUp, Play, Sparkles, TriangleAlert } from "lucide-react";
import { useEffect, useRef, useState, type FormEvent } from "react";
import type { Candidate } from "@/lib/routing";
import { maxActiveItems, profileIdSchema, snapshotItem, type ApiFailure, type BriefInput, type ExtractInput, type ExtractResult } from "@/lib/sarvam/contracts";
import { audioPlayer, type SpeechClip } from "@/lib/audio-player";
import { resolveRelativeDay } from "@/lib/time";
import { profileName, useWorkspace } from "./pucca-shell";
import RoutingCard, { isPending } from "./routing-card";
import VoiceRecorder, { type VoiceControls } from "./VoiceRecorder";
import SpeechPlayback from "./speech-playback";

const filters = ["All", "Needs Confirmation", "Pending", "Done"] as const;
const languageIds = { Tanglish: "tanglish", தமிழ்: "tamil", Hinglish: "hinglish", English: "english" } as const;

function sampleCandidates(language: "Tanglish" | "Hinglish", nowIst: string): Candidate[] {
  const tanglish = language === "Tanglish";
  const due = (day: "today" | "tomorrow", time: string) => `${resolveRelativeDay(day, nowIst)}T${time}:00+05:30`;
  const samples: Omit<Candidate, "source">[] = [
    { title: tanglish ? "Amma, breakfast-ku groceries vangidu" : "Amma, breakfast ke liye groceries le aana", category: "food_home", due_at: due("tomorrow", "08:00") },
    { title: tanglish ? "Appa, cook advance kuduthachu" : "Appa, cook ko advance de diya", category: "money_bills", amount: 2000, money_type: "advance" },
    { title: tanglish ? "Plumber-ku balance pay pannanum" : "Plumber ka balance pay karna hai", category: "money_bills", amount: 500, money_type: "due", due_at: due("today", "18:00") },
    { title: tanglish ? "Plumber visit arrange pannu" : "Plumber ka visit arrange karo", category: "people_services", amount: 2500, money_type: "price_cap", due_at: due("tomorrow", "11:00") },
    { title: tanglish ? "Arun, school circular paathu sollu" : "Arun, school circular dekh lena", category: "school_health", due_at: due("tomorrow", "09:00") },
    { title: tanglish ? "Paati medicine refill reminder" : "Paati ki medicine refill ka reminder", category: "school_health", confidence: 0.65, due_at: due("today", "08:30") },
  ];
  return samples.map((sample) => ({ confidence: 0.93, ...sample, source: "sample" }));
}

function EveningBrief({ voice }: { voice: VoiceControls }) {
  const { visibleItems, briefLanguage, nowIst, store, activeProfile } = useWorkspace();
  const [brief, setBrief] = useState<{ clip: SpeechClip; fingerprint: string }>();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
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
  const body: BriefInput = {
    brief_language: languageIds[briefLanguage],
    done: compact(done), pending: compact(pending), unconfirmed: compact(unconfirmed), tomorrow: compact(dueTomorrow),
  };
  const fingerprint = JSON.stringify([activeProfile?.id, body]);
  const currentBrief = brief?.fingerprint === fingerprint ? brief.clip : undefined;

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
        setBrief({ clip: { id, text: result.spoken_reply, language: body.brief_language }, fingerprint });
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
        <div><h2 id="brief-title">Evening Brief</h2><p>{briefLanguage} · IST</p></div>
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
        <p role="status">{currentBrief.text}</p>
        <SpeechPlayback clip={currentBrief} kind="Brief" disabled={voice.disabled} />
      </div>}
      <VoiceRecorder compact {...voice} />
    </aside>
  );
}

export default function TodayScreen() {
  const { store, activeProfile, visibleItems, nowIst, actor, briefLanguage, notify } = useWorkspace();
  const [dump, setDump] = useState("");
  const [filter, setFilter] = useState<typeof filters[number]>("All");
  const [inputError, setInputError] = useState("");
  const [busy, setBusy] = useState(false);
  const [voiceOwner, setVoiceOwner] = useState<"dump" | "brief">();
  const voiceLock = useRef<"dump" | "brief" | undefined>(undefined);
  const [reply, setReply] = useState<Pick<ExtractResult, "intent" | "clarify_question"> & { clip: SpeechClip; elapsed?: number }>();
  const [highlighted, setHighlighted] = useState<string[]>([]);
  const inFlight = useRef<AbortController | null>(null);
  const previousRequest = useRef<{ fingerprint: string; id: string } | null>(null);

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
    if (inFlight.current || voiceLock.current) return false;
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
        setHighlighted(store.applyExtraction(result, actor, activeProfile?.id));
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
    if (voiceLock.current || inFlight.current) return false;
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

  function playSample(language: "Tanglish" | "Hinglish") {
    const candidates = sampleCandidates(language, nowIst);
    for (const candidate of candidates) store.createItem(candidate, actor);
    setFilter("All");
    notify(`${language} demo items routed. Audio playback is a placeholder.`);
  }

  return (
    <>
      <section className="page-title today-title">
        <div><p className="eyebrow">Home · Household</p><h1>Today</h1></div>
        <p className="page-intro">Get it out of your head and into the right hands.</p>
      </section>
      <section className="composer" aria-labelledby="composer-title">
        <div className="composer-heading">
          <div><h2 id="composer-title">What needs doing?</h2><p>Drop tasks, payments, and reminders in one go.</p></div>
          <span className="local-tag"><span aria-hidden />Typed routing</span>
        </div>
        <form onSubmit={submit}>
          <div className="composer-input">
            <VoiceRecorder claim={() => claimVoice("dump")} release={releaseVoice}
              disabled={busy || voiceOwner === "brief"} onRun={routeVoice} />
            <div className="input-wrap">
              <label htmlFor="household-dump" className="sr-only">Household dump</label>
              <textarea id="household-dump" rows={2} value={dump} maxLength={1500} disabled={busy} aria-describedby={inputError ? "dump-error" : undefined}
                aria-invalid={Boolean(inputError)} placeholder="Groceries tomorrow. Pay the electricity bill ₹500…" onChange={(event) => { setDump(event.target.value); setInputError(""); }} />
            </div>
            <button className="button primary submit-button" type="submit" disabled={busy || Boolean(voiceOwner)}>
              {busy ? "Routing…" : "Submit"} <ChevronRight size={17} aria-hidden />
            </button>
          </div>
          {inputError && <p className="input-error" id="dump-error" role="alert">{inputError}</p>}
        </form>
        {reply && <div className={`extract-reply extract-${reply.intent}`} role="status">
          <strong>{reply.intent === "clarify" ? "Pucca needs a detail" : reply.intent === "out_of_scope" ? "Outside Pucca’s scope" : "Pucca’s reply"}</strong>
          <p>{reply.clip.text}</p>
          {reply.clarify_question && reply.clarify_question !== reply.clip.text && <p>{reply.clarify_question}</p>}
          {reply.elapsed !== undefined && <small>Extraction · {reply.elapsed} ms</small>}
          <SpeechPlayback clip={reply.clip} kind="Reply" disabled={Boolean(voiceOwner)} />
        </div>}
        <div className="composer-tools">
          <button className="button compact" type="button" onClick={() => notify("Notice Upload is a placeholder in this demo.")}><FileUp size={16} aria-hidden />Notice Upload</button>
          <div className="sample-buttons">
            <button className="button compact sample-button" type="button" disabled={busy} onClick={() => playSample("Tanglish")}><Play size={14} aria-hidden />Play Tanglish Dump</button>
            <button className="button compact sample-button" type="button" disabled={busy} onClick={() => playSample("Hinglish")}><Play size={14} aria-hidden />Play Hinglish Dump</button>
          </div>
        </div>
      </section>
      <div className="board-layout">
        <section aria-labelledby="board-title" className="board">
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
        <EveningBrief voice={{
          claim: () => claimVoice("brief"), release: releaseVoice,
          disabled: busy || Boolean(voiceOwner), onRun: routeVoice,
        }} />
      </div>
    </>
  );
}

"use client";

import { ArrowDown, ArrowUpRight, AudioLines, CheckCheck, ChevronRight, ClipboardList, Clock3, FileUp, Mic, Play, Sparkles, TriangleAlert } from "lucide-react";
import { useState, type FormEvent } from "react";
import type { Candidate } from "@/lib/routing";
import { resolveRelativeDay } from "@/lib/time";
import { profileName, useWorkspace } from "./pucca-shell";
import RoutingCard, { isPending } from "./routing-card";

const filters = ["All", "Needs Confirmation", "Pending", "Done"] as const;

function mockCandidates(text: string, nowIst: string): Candidate[] {
  return text.split(/[\n;]+|(?<=[.!?])\s+/).map((line) => line.trim()).filter(Boolean).map((title) => {
    const relative = /\b(today|tomorrow|friday)\b/i.exec(title)?.[1]?.toLowerCase();
    const day = relative === "today" || relative === "tomorrow" || relative === "friday" ? relative : undefined;
    const amount = /-?₹\s*-?[\d,]+(?:\.\d+)?\s*k?|-?[\d,]+(?:\.\d+)?\s*k?\s*(?:rupees?|inr)\b/i.exec(title)?.[0];
    return {
      title, source: "text", confidence: 0.6, amount,
      due_at: day ? `${resolveRelativeDay(day, nowIst)}T18:00:00+05:30` : undefined,
    };
  });
}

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

function EveningBrief() {
  const { visibleItems, briefLanguage, nowIst, notify } = useWorkspace();
  const tomorrow = resolveRelativeDay("tomorrow", nowIst);
  const counts = [
    { name: "Done", count: visibleItems.filter((item) => item.status === "done").length, Icon: CheckCheck },
    { name: "Pending", count: visibleItems.filter(isPending).length, Icon: Clock3 },
    { name: "Unconfirmed", count: visibleItems.filter((item) => item.status === "needs_confirmation").length, Icon: TriangleAlert },
    { name: "Tomorrow", count: visibleItems.filter((item) => item.due_at && item.status !== "cancelled" &&
      item.status !== "done" && resolveRelativeDay("today", item.due_at) === tomorrow).length, Icon: ArrowUpRight },
  ];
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
      <button type="button" className="button brief-play" onClick={() => notify(`Play Audio is a placeholder. Selected language: ${briefLanguage}.`)}>
        <Play size={15} aria-hidden />Play Audio
      </button>
    </aside>
  );
}

export default function TodayScreen() {
  const { store, activeProfile, visibleItems, nowIst, actor, notify } = useWorkspace();
  const [dump, setDump] = useState("");
  const [filter, setFilter] = useState<typeof filters[number]>("All");
  const [inputError, setInputError] = useState("");
  const items = visibleItems.filter((item) => {
    if (filter === "Needs Confirmation") return item.status === "needs_confirmation";
    if (filter === "Pending") return isPending(item);
    if (filter === "Done") return item.status === "done";
    return true;
  });

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!dump.trim()) {
      setInputError("Add a task or paste a household dump first.");
      return;
    }
    const failed: string[] = [];
    for (const candidate of mockCandidates(dump, nowIst)) {
      try {
        store.createItem(candidate, actor);
      } catch {
        failed.push(candidate.title);
      }
    }
    setDump(failed.join("\n"));
    setFilter("All");
    setInputError(failed.length ? "Add a category keyword such as groceries, bill, plumber, school, or medicine to the remaining lines." : "");
    if (!failed.length) notify("Items routed locally.");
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
          <span className="local-tag"><span aria-hidden />Local demo</span>
        </div>
        <form onSubmit={submit}>
          <div className="composer-input">
            <button className="mic-button" type="button" aria-label="Microphone" onClick={() => notify("Microphone recording is a placeholder in this demo.")}><Mic size={25} aria-hidden /></button>
            <div className="input-wrap">
              <label htmlFor="household-dump" className="sr-only">Household dump</label>
              <textarea id="household-dump" rows={2} value={dump} maxLength={4000} aria-describedby={inputError ? "dump-error" : undefined}
                aria-invalid={Boolean(inputError)} placeholder="Groceries tomorrow. Pay the electricity bill ₹500…" onChange={(event) => { setDump(event.target.value); setInputError(""); }} />
            </div>
            <button className="button primary submit-button" type="submit">Submit <ChevronRight size={17} aria-hidden /></button>
          </div>
          {inputError && <p className="input-error" id="dump-error" role="alert">{inputError}</p>}
        </form>
        <div className="composer-tools">
          <button className="button compact" type="button" onClick={() => notify("Notice Upload is a placeholder in this demo.")}><FileUp size={16} aria-hidden />Notice Upload</button>
          <div className="sample-buttons">
            <button className="button compact sample-button" type="button" onClick={() => playSample("Tanglish")}><Play size={14} aria-hidden />Play Tanglish Dump</button>
            <button className="button compact sample-button" type="button" onClick={() => playSample("Hinglish")}><Play size={14} aria-hidden />Play Hinglish Dump</button>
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
            <div className="routing-grid">{items.map((item) => <RoutingCard key={item.id} item={item} />)}</div>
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
        <EveningBrief />
      </div>
    </>
  );
}

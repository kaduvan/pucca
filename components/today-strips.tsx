"use client";

import { Check, ChevronDown, Circle } from "lucide-react";
import { useRouter } from "next/navigation";
import { judgeLabels, type JudgeProgress } from "@/lib/judge-steps";
import { profileName, useWorkspace } from "./pucca-shell";

export function JudgeStrip({ progress, hide }: { progress: JudgeProgress; hide: () => void }) {
  if (progress.hidden) return null;
  return (
    <section className="judge-strip" aria-label="Judge walkthrough">
      <details open>
        <summary><ChevronDown size={14} aria-hidden /> 60-second walkthrough</summary>
        <ol>
          {judgeLabels.map((step) => {
            const done = progress.completed.includes(step);
            const Icon = done ? Check : Circle;
            return <li key={step} data-done={done}><Icon size={13} aria-hidden />{step}
              <span className="sr-only">{done ? " complete" : " incomplete"}</span></li>;
          })}
        </ol>
      </details>
      <button className="button compact quiet" type="button" onClick={hide}>Hide</button>
    </section>
  );
}

export function LoadBalanceStrip() {
  const router = useRouter();
  const { store, visibleItems, selectProfile, activeProfile } = useWorkspace();
  if (!visibleItems.length) return null;
  const active = visibleItems.filter(({ status }) => status !== "done" && status !== "cancelled");
  const counts = store.state.profiles.map((profile) => ({
    profile, count: active.filter((item) => item.owner_id === profile.id).length,
  }));
  const heavy = active.length >= 4 ? counts.find(({ count }) => count * 5 >= active.length * 3) : undefined;
  const unassigned = active.length - counts.reduce((total, { count }) => total + count, 0);
  return (
    <section className="load-strip" aria-label="Load balance">
      <strong>Active load</strong>
      <div className="load-pills">
        {counts.map(({ profile, count }) => (
          <button type="button" className="load-pill" key={profile.id}
            aria-label={`${profileName(profile)} ${count} active. Open My Inbox`}
            onClick={() => { selectProfile(profile.id); router.push("/inbox"); }}>
            {profileName(profile)} {count}
          </button>
        ))}
      </div>
      {unassigned > 0 && <small>Unassigned {unassigned}</small>}
      {heavy && <small className="load-warning">{profileName(heavy.profile)} holds {Math.round(heavy.count * 100 / active.length)}% of {activeProfile ? "visible" : "household"} work</small>}
    </section>
  );
}

"use client";

import { Inbox, LockKeyhole, ShieldCheck } from "lucide-react";
import type { Item } from "@/lib/types";
import { profileName, useWorkspace } from "./pucca-shell";
import RoutingCard, { isPending, OwnerBadge } from "./routing-card";

export default function InboxScreen() {
  const { activeProfile, visibleItems, store, selectProfile } = useWorkspace();
  const name = profileName(activeProfile);
  const mine = (item: Item) => item.owner_id === activeProfile?.id;
  const sections = [
    { heading: "What's yours to confirm", items: visibleItems.filter((item) => item.status === "needs_confirmation" && mine(item)) },
    { heading: "Upcoming", items: visibleItems.filter((item) => isPending(item) || (item.status === "needs_confirmation" && !mine(item)))
      .sort((left, right) => (left.due_at ? Date.parse(left.due_at) : Infinity) - (right.due_at ? Date.parse(right.due_at) : Infinity)) },
    { heading: "Done", items: visibleItems.filter((item) => item.status === "done") },
  ];
  return (
    <>
      <section className="page-title"><div><p className="eyebrow">Home · Household</p><h1>My Inbox</h1></div>
        <p className="page-intro">{activeProfile ? `Viewing items visible to ${name}.` : "Pick a person to see their inbox."}</p></section>
      {activeProfile ? (
        <>
          <aside className="privacy-banner">
            {activeProfile.role === "admin" ? <ShieldCheck size={20} aria-hidden /> : <LockKeyhole size={20} aria-hidden />}
            <p>{activeProfile.role === "admin" ? <><strong>Money admin view.</strong> {name} can see private household money items.</>
              : <><strong>Private money is hidden.</strong> You can still see private items assigned to you.</>}</p>
          </aside>
          <div className="inbox-sections">
            {sections.map(({ heading, items }) => <section key={heading} aria-label={heading}>
              <div className="section-heading"><h2>{heading}</h2><span className="count-label">{items.length}</span></div>
              {items.length ? <div className="routing-grid inbox-grid">{items.map((item) => <RoutingCard key={item.id} item={item} />)}</div>
                : <p className="empty-inline">Nothing here yet.</p>}
            </section>)}
          </div>
        </>
      ) : (
        <div className="empty-state inbox-empty">
          <span className="empty-icon"><Inbox size={28} aria-hidden /></span>
          <h2>Whose inbox should we open?</h2>
          <div className="inbox-pickers">
            {store.state.profiles.map((profile) => (
              <button key={profile.id} className="button" type="button" onClick={() => selectProfile(profile.id)}><OwnerBadge id={profile.id} /></button>
            ))}
          </div>
        </div>
      )}
    </>
  );
}

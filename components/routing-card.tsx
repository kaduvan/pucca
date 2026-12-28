"use client";

import { AlertCircle, CalendarClock, Check, CheckCheck, Clock3, History, MessageSquare, UserRound, X } from "lucide-react";
import { formatIstShort, isOverdue } from "@/lib/time";
import type { Item, MoneyEntry } from "@/lib/types";
import { profileName, useWorkspace } from "./pucca-shell";

const categories: Record<Item["category"], string> = {
  food_home: "Food & home", money_bills: "Money & bills", people_services: "People & services", school_health: "School & health",
};
const statuses = {
  captured: { label: "Captured", Icon: Clock3 },
  needs_confirmation: { label: "Needs Confirmation", Icon: AlertCircle },
  confirmed: { label: "Confirmed", Icon: Check },
  reminded: { label: "Reminded", Icon: Clock3 },
  done: { label: "Done", Icon: CheckCheck },
  overdue: { label: "Overdue", Icon: CalendarClock },
  cancelled: { label: "Cancelled", Icon: X },
};
export const moneyLabels: Record<MoneyEntry["type"], string> = {
  advance: "Advance", due: "Due", price_cap: "Price Cap", udhaar: "Udhaar", salary: "Salary", bill: "Bill", settled: "Settled",
};

const inr = new Intl.NumberFormat("en-IN", { style: "currency", currency: "INR", maximumFractionDigits: 2, minimumFractionDigits: 0 });
export const formatMoney = (amount: number) => inr.format(amount);

export function isPending(item: Item) {
  return item.status !== "done" && item.status !== "cancelled" && item.status !== "needs_confirmation";
}

export function OwnerBadge({ id }: { id?: string }) {
  const { store } = useWorkspace();
  const owner = store.state.profiles.find((profile) => profile.id === id);
  const name = profileName(owner);
  return <span className="owner-badge"><span className={`avatar avatar-${id ?? "none"}`} aria-hidden>
    {owner ? name[0] : <UserRound size={13} />}</span><span>{name}</span></span>;
}

export function StatusChip({ item }: { item: Item }) {
  const { nowIst } = useWorkspace();
  const status = item.status !== "needs_confirmation" && isOverdue(item, nowIst) ? "overdue" : item.status;
  const { Icon, label } = statuses[status];
  return <span className={`status-chip status-${status}`}><Icon size={14} aria-hidden />{label}</span>;
}

export default function RoutingCard({ item, highlighted = false }: { item: Item; highlighted?: boolean }) {
  const { store, actor, history, notify, act, changeItem } = useWorkspace();
  const active = item.status !== "done" && item.status !== "cancelled";
  const entries = store.state.moneyEntries.filter((entry) => entry.item_id === item.id);
  return (
    <article className={`routing-card${highlighted ? " routing-card-highlighted" : ""}`}>
      <div className="card-top">
        <OwnerBadge id={item.owner_id} />
        <StatusChip item={item} />
      </div>
      <h3>{item.title}</h3>
      {item.details && <p className="card-detail">{item.details}</p>}
      <div className="card-meta">
        <span className="tag">{categories[item.category]}</span>
        {item.due_at && <time className="due-tag" dateTime={item.due_at}><CalendarClock size={14} aria-hidden />{formatIstShort(item.due_at)} IST</time>}
        {entries.map((entry) => <span className={`tag money-chip ${entry.type === "price_cap" ? "cap-chip" : ""}`} key={entry.id}>
          {moneyLabels[entry.type]} {formatMoney(entry.amount)}
        </span>)}
      </div>
      {item.needs_confirmation_reason && item.status === "needs_confirmation" && <p className="item-note">{item.needs_confirmation_reason}</p>}
      {item.safety_note && <p className="item-note">{item.safety_note}</p>}
      <div className="card-actions">
        {item.status === "needs_confirmation" && (
          <button type="button" className="button compact primary" onClick={() => act(() => store.confirmItem(item.id, actor), "Item confirmed.")}>
            <Check size={15} aria-hidden />Confirm
          </button>
        )}
        {active && (
          <>
            <select className="reassign" aria-label={`Reassign ${item.title}`} value=""
              onChange={(event) => { if (event.target.value) changeItem(item, "owner_id", event.target.value); }}>
              <option value="">Reassign</option>
              {store.state.profiles.filter((profile) => profile.id !== item.owner_id).map((profile) => (
                <option key={profile.id} value={profile.id}>{profileName(profile)}</option>
              ))}
            </select>
            {item.status !== "needs_confirmation" && (
              <button type="button" className="button compact" onClick={() => changeItem(item, "status", "done")}>
                <Check size={15} aria-hidden />Mark Done
              </button>
            )}
            <button type="button" className="button compact quiet" onClick={() => notify("Message drafts are a placeholder in this demo.")}>
              <MessageSquare size={14} aria-hidden />Draft Msg
            </button>
          </>
        )}
        <button type="button" className="button compact quiet" onClick={() => history(item)}><History size={15} aria-hidden />History</button>
        {active && <button type="button" className="button compact quiet cancel-action" onClick={() => changeItem(item, "status", "cancelled")}>Cancel</button>}
      </div>
    </article>
  );
}

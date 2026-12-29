"use client";

import { AlertCircle, ArrowRight, CalendarClock, Check, CheckCheck, Clock3, History, MessageSquare, TriangleAlert, UserRound, X } from "lucide-react";
import { useId, useState, type FormEvent } from "react";
import { dueEditorValue } from "@/lib/manual-edits";
import { useTranslationText } from "@/hooks/useTranslationText";
import { briefTranslationTarget } from "@/lib/translation";
import { formatIstShort, isOverdue } from "@/lib/time";
import type { Item, MoneyEntry } from "@/lib/types";
import { learnedRuleSummary, profileName, useWorkspace } from "./pucca-shell";
import DraftMessage, { externalContact } from "./draft-message";

export const categoryLabels: Record<Item["category"], string> = {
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

export default function RoutingCard({ item, highlighted = false, condensed = false }: {
  item: Item; highlighted?: boolean; condensed?: boolean;
}) {
  const { store, actor, history, act, changeItem, trackEdit, activeProfile, briefLanguage, ownerFlashes } = useWorkspace();
  const [draftOpen, setDraftOpen] = useState(false);
  const [editing, setEditing] = useState<"due" | "amount" | "category">();
  const [value, setValue] = useState("");
  const [error, setError] = useState("");
  const errorId = useId();
  const active = item.status !== "done" && item.status !== "cancelled";
  const summary = useTranslationText(item.title, "auto",
    active ? briefTranslationTarget(activeProfile?.id, briefLanguage) : undefined);
  const contact = externalContact(item, store.state.people);
  const flash = ownerFlashes[item.id];
  const nameOf = (id?: string) => profileName(store.state.profiles.find((profile) => profile.id === id));
  const review = item.status === "needs_confirmation";
  const entries = store.state.moneyEntries.filter((entry) => entry.item_id === item.id);
  const correction = store.state.feedback_log.findLast((entry) => entry.item_id === item.id &&
    entry.signal === "corrected" && !entry.reverted && entry.rule_id);
  const learned = store.state.learned_rules.find(({ id }) => id === correction?.rule_id);
  const missingAmount = review && !entries.length &&
    (item.money_type_hint || item.category === "money_bills") &&
    /Amount is (?:invalid|missing)/.test(item.needs_confirmation_reason ?? "");

  function startEdit(field: "due" | "amount" | "category") {
    setEditing(field === editing ? undefined : field);
    setValue(field === "due" ? dueEditorValue(item.due_at) : field === "category" ? item.category : "");
    setError("");
  }

  function saveEdit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    try {
      if (editing === "due" && value !== dueEditorValue(item.due_at))
        trackEdit(item.id, () => store.editDueDate(item.id, value, actor), "Due date saved.");
      if (editing === "amount")
        trackEdit(item.id, () => store.recordMissingAmount(item.id, value, actor), "Amount recorded. Review and confirm the item.");
      if (editing === "category")
        trackEdit(item.id, () => store.editItemCategory(item.id, value, actor), "Category saved.");
      setEditing(undefined);
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : "The change could not be saved.");
    }
  }

  const taskOptions = <>
    {active && <>
      <select className="reassign" aria-label={`Reassign ${item.title}`} value=""
        onChange={(event) => { if (event.target.value) changeItem(item, "owner_id", event.target.value); }}>
        <option value="">Reassign owner</option>
        {store.state.profiles.filter((profile) => profile.id !== item.owner_id).map((profile) => (
          <option key={profile.id} value={profile.id}>{profileName(profile)}</option>
        ))}
      </select>
      <button type="button" className="button compact" aria-expanded={editing === "due"} onClick={() => startEdit("due")}>
        <CalendarClock size={15} aria-hidden />Edit due date
      </button>
      <button type="button" className="button compact quiet" aria-expanded={editing === "category"}
        onClick={() => startEdit("category")}>Edit category</button>
      <button type="button" className="button compact" onClick={() =>
        act(() => store.carryItemToTomorrow(item.id, actor), "Moved to tomorrow.")}>
        <ArrowRight size={15} aria-hidden /> <span className="sr-only">→ </span>Tomorrow
      </button>
      {contact && <button type="button" className="button compact quiet" onClick={() => setDraftOpen(true)}>
        <MessageSquare size={14} aria-hidden />Draft Msg
      </button>}
    </>}
    <button type="button" className="button compact quiet" onClick={() => history(item)}><History size={15} aria-hidden />History</button>
    {active && <button type="button" className="button compact quiet cancel-action" onClick={() => changeItem(item, "status", "cancelled")}>Cancel</button>}
  </>;

  return (
    <article className={`routing-card${review ? " routing-card-review" : ""}${highlighted ? " routing-card-highlighted" : ""}`}>
      <div className="card-top">
        <OwnerBadge id={item.owner_id} />
        <StatusChip item={item} />
      </div>
      {flash && <p className="owner-flash" role="status" key={flash.expires}>{nameOf(flash.from)} → {nameOf(flash.to)}</p>}
      <h3>{summary.text}</h3>
      {item.route_reason && <p className="route-reason">{item.route_reason}</p>}
      {learned && <div className="memory-feedback">
        <span role="status">Learned: {learnedRuleSummary(learned, store.state.profiles)}</span>
        <button type="button" aria-label={`Forget ${learned.pattern_key}`}
          onClick={() => act(() => store.forgetLearnedRule(learned.id, actor), "Learned rule forgotten.")}>Forget</button>
      </div>}
      {summary.failed && <div className="translation-note">
        <span>Translation unavailable. Original text shown.</span>
        <button type="button" className="button compact" onClick={summary.retry}>Retry translation</button>
      </div>}
      {item.details && <p className="card-detail">{item.details}</p>}
      <div className="card-meta">
        <span className="tag">{categoryLabels[item.category]}</span>
        {!!item.carry_count && <span className={`tag carry-chip ${item.carry_count > 1 ? "carry-repeated" : ""}`}>
          <TriangleAlert size={13} aria-hidden />Carried {item.carry_count}×
        </span>}
        {item.due_at && <time className="due-tag" dateTime={item.due_at}><CalendarClock size={14} aria-hidden />{formatIstShort(item.due_at)} IST</time>}
        {entries.map((entry) => <span className={`tag money-chip ${entry.type === "price_cap" ? "cap-chip" : ""}`} key={entry.id}>
          {moneyLabels[entry.type]} {formatMoney(entry.amount)}
        </span>)}
      </div>
      {review && <p className="review-reason"><AlertCircle size={15} aria-hidden />
        {item.needs_confirmation_reason || "Review the details and confirm this item."}
      </p>}
      {item.safety_note && <p className="item-note">{item.safety_note}</p>}
      <div className="card-actions">
        {(review || item.status === "captured") && (
          <button type="button" className="button compact primary task-action" disabled={Boolean(missingAmount)} onClick={() => act(() => store.confirmItem(item.id, actor), "Item confirmed.")}>
            <Check size={15} aria-hidden />Confirm
          </button>
        )}
        {active && item.status !== "needs_confirmation" && (
          <button type="button" className="button compact task-action" onClick={() => changeItem(item, "status", "done")}>
            <Check size={15} aria-hidden />Mark Done
          </button>
        )}
        {active && missingAmount && <button type="button" className="button compact" aria-expanded={editing === "amount"} onClick={() => startEdit("amount")}>
          {item.money_type_hint === "price_cap" ? "Enter price cap" : "Enter amount"}
        </button>}
        {condensed ? <details className="card-options">
          <summary>Task options</summary>
          <div className="card-options-actions">{taskOptions}</div>
        </details> : taskOptions}
      </div>
      {draftOpen && contact && <DraftMessage item={item} person={contact} close={() => setDraftOpen(false)} />}
      {active && editing && <form className="inline-edit card-edit" onSubmit={saveEdit} aria-describedby={error ? errorId : undefined}>
        {editing === "due" ? <label>Due date and time (IST)
          <input type="datetime-local" value={value} onChange={(event) => { setValue(event.target.value); setError(""); }} />
        </label> : editing === "category" ? <label>Category
          <select value={value} onChange={(event) => { setValue(event.target.value); setError(""); }}>
            {Object.entries(categoryLabels).map(([id, label]) => <option key={id} value={id}>{label}</option>)}
          </select>
        </label> : <label>{item.money_type_hint === "price_cap" ? "Price cap (₹)" : "Amount (₹)"}
          <input inputMode="decimal" value={value} required onChange={(event) => { setValue(event.target.value); setError(""); }} />
        </label>}
        <div className="inline-edit-actions">
          {editing === "due" && value && <button className="button compact quiet" type="button" onClick={() => setValue("")}>Clear date</button>}
          <button className="button compact" type="button" onClick={() => setEditing(undefined)}>Close editor</button>
          <button className="button compact primary" type="submit">
            {editing === "due" ? "Save due date" : editing === "category" ? "Save category" : "Save amount"}
          </button>
        </div>
        {error && <p className="input-error" role="alert" id={errorId}>{error}</p>}
      </form>}
    </article>
  );
}

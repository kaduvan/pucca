"use client";

import { CalendarClock, CircleCheck, History, IndianRupee, Landmark, PenLine, Receipt, Shield, Wallet } from "lucide-react";
import { useId, useState, type FormEvent } from "react";
import { dueEditorValue } from "@/lib/manual-edits";
import { computeMoneySummary, computeSalaryNet } from "@/lib/money";
import { formatIstAudit, formatIstShort } from "@/lib/time";
import type { Item, MoneyEntry } from "@/lib/types";
import { profileName, useWorkspace } from "./pucca-shell";
import { formatMoney, moneyLabels, OwnerBadge, StatusChip } from "./routing-card";

type Group = "paid" | "due" | "limits" | "udhaar";

const sections = [
  { id: "paid", label: "Advance / Paid", note: "Advances and settled payments", Icon: Wallet, tone: "green" },
  { id: "due", label: "Upcoming Due", note: "Outstanding bills, salary, and dues", Icon: Receipt, tone: "sand" },
  { id: "limits", label: "Price Cap (Limit)", note: "Spending limit — excluded from Spent & Due totals", Icon: Shield, tone: "purple" },
  { id: "udhaar", label: "Udhaar", note: "Outstanding credit tracked separately", Icon: Landmark, tone: "blue" },
] as const;

function groupFor(type: MoneyEntry["type"]): Group {
  if (type === "advance" || type === "settled") return "paid";
  if (type === "price_cap") return "limits";
  return type === "udhaar" ? "udhaar" : "due";
}

function LedgerEntry({ entry, item }: { entry: MoneyEntry; item: Item }) {
  const { store, history, notify, actor, trackEdit } = useWorkspace();
  const [editing, setEditing] = useState<"adjust" | "settle">();
  const [amount, setAmount] = useState("");
  const [type, setType] = useState(entry.type);
  const [due, setDue] = useState("");
  const [note, setNote] = useState("");
  const [error, setError] = useState("");
  const errorId = useId();
  const adjustable = item.status !== "cancelled";
  const payable = adjustable && entry.type !== "price_cap" && entry.type !== "settled" && entry.type !== "advance";
  const cap = entry.type === "price_cap";

  function begin(mode: typeof editing) {
    setAmount(String(entry.amount));
    setType(entry.type);
    setDue(dueEditorValue(item.due_at));
    setNote("");
    setError("");
    setEditing(mode === editing ? undefined : mode);
  }

  function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    try {
      if (editing === "settle") {
        store.settleMoneyEntry(entry.id, actor, note);
        notify("Payment settled.");
      } else {
        trackEdit(item.id, () => store.editMoneyEntry(entry.id, {
          amount,
          due: due === dueEditorValue(item.due_at) ? undefined : due,
          type: type === entry.type ? undefined : type,
        }, actor), "Money entry updated.");
      }
      setEditing(undefined);
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : "The change could not be saved.");
    }
  }

  return <article className="ledger-entry">
    <div className="ledger-title">
      <h3>{item.title}</h3>
      <OwnerBadge id={item.owner_id} />
      {item.due_at && <time className="due-tag" dateTime={item.due_at}><CalendarClock size={14} aria-hidden />{formatIstShort(item.due_at)} IST</time>}
    </div>
    <div className="ledger-amount">
      <strong>{formatMoney(entry.amount)}</strong>
      <span className={`tag ${cap ? "cap-chip" : ""}`}>{moneyLabels[entry.type]}</span>
    </div>
    <StatusChip item={item} />
    <div className="ledger-actions">
      {payable && <button className="button compact" type="button" aria-expanded={editing === "settle"} onClick={() => begin("settle")}>
        <CircleCheck size={15} aria-hidden />Mark settled
      </button>}
      {adjustable && <button className="button compact" type="button" aria-expanded={editing === "adjust"} onClick={() => begin("adjust")}>
        <PenLine size={14} aria-hidden />{cap ? "Edit cap and date" : "Edit amount and date"}
      </button>}
      <button className="button compact quiet" type="button" onClick={() => history(item)}><History size={15} aria-hidden />History</button>
    </div>
    {entry.settled_at && <p className="settlement-record">
      <time dateTime={entry.settled_at}>Settled {formatIstAudit(entry.settled_at)} IST</time>
      {entry.settlement_note && <span>{entry.settlement_note}</span>}
    </p>}
    {editing && <form className="inline-edit ledger-edit" onSubmit={save} aria-describedby={error ? errorId : undefined}>
      {editing === "adjust" ? <>
        {entry.type !== "settled" && <label>Money type
          <select value={type} onChange={(event) => { setType(event.target.value as MoneyEntry["type"]); setError(""); }}>
            {Object.entries(moneyLabels).filter(([key]) => key !== "settled")
              .map(([key, label]) => <option key={key} value={key}>{label}</option>)}
          </select>
        </label>}
        <label>{cap ? "Price cap (₹)" : "Amount (₹)"}
          <input inputMode="decimal" value={amount} onChange={(event) => { setAmount(event.target.value); setError(""); }} required />
        </label>
        <label>Due date and time (IST)
          <input type="datetime-local" value={due} onChange={(event) => { setDue(event.target.value); setError(""); }} />
        </label>
      </> : <label>Settlement note
        <input value={note} maxLength={240} placeholder="Settled against salary"
          onChange={(event) => { setNote(event.target.value); setError(""); }} />
      </label>}
      <div className="inline-edit-actions">
        <button className="button compact" type="button" onClick={() => setEditing(undefined)}>Close editor</button>
        <button className="button compact primary" type="submit">{editing === "settle" ? "Save settlement" : "Save changes"}</button>
      </div>
      {error && <p className="input-error" id={errorId} role="alert">{error}</p>}
    </form>}
  </article>;
}

export default function MoneyScreen() {
  const { store, activeProfile, visibleItems, actor, act } = useWorkspace();
  const [person, setPerson] = useState("all");
  const [type, setType] = useState("all");
  const [status, setStatus] = useState("all");

  const items = visibleItems.filter((item) => person === "all" || item.owner_id === person);
  const itemById = new Map(items.map((item) => [item.id, item]));
  const entries = store.state.moneyEntries.filter((entry) => itemById.has(entry.item_id));
  const { totalPaid, totalDue } = computeMoneySummary(items, entries.filter((entry) => entry.type !== "udhaar"));
  const sum = (kind: MoneyEntry["type"]) => entries.reduce((total, entry) =>
    entry.type === kind && itemById.get(entry.item_id)?.status !== "cancelled" ? total + Math.round(entry.amount * 100) : total, 0) / 100;
  const totals: Record<Group, number> = { paid: totalPaid, due: totalDue, limits: sum("price_cap"), udhaar: sum("udhaar") };
  const activeEntries = entries.filter((entry) => itemById.get(entry.item_id)?.status !== "cancelled").map((entry) => {
    const item = itemById.get(entry.item_id);
    const inferred = item?.related_person_name || (/\bmaid\b/i.test(item?.title ?? "") ? "Maid" : undefined);
    return entry.person_name ? entry : { ...entry, person_name: inferred };
  });
  const maid = computeSalaryNet(activeEntries, "Maid");
  const canAddSalary = person === "all" && (!activeProfile || activeProfile.role === "admin" ||
    activeProfile.id === store.state.household.ownership_rules.money);

  function addSalaryExample() {
    act(() => {
      const latest = store.getSnapshot();
      const existing = latest.moneyEntries.filter((entry) => {
        const item = latest.items.find((current) => current.id === entry.item_id);
        return item && item.status !== "cancelled" &&
          (entry.person_name?.trim().toLowerCase() === "maid" || /\bmaid\b/i.test(item.title));
      });
      if (existing.some((entry) => entry.type === "salary")) return;
      if (!existing.some((entry) => entry.type === "advance" && !entry.settled_at)) {
        store.createItem({ title: "Maid salary advance (monthly example)", source: "sample",
          category: "money_bills", money_type: "advance", amount: 2000, related_person_name: "Maid" }, actor);
      }
      store.createItem({ title: "Maid monthly salary (example)", source: "sample",
        category: "money_bills", money_type: "salary", amount: 6000, related_person_name: "Maid" }, actor);
    });
  }

  const rows = entries.flatMap((entry) => {
    const item = itemById.get(entry.item_id);
    if (!item) return [];
    const matchesStatus = status === "all" || (status === "settled" && entry.type === "settled") ||
      (status === "active" && entry.type !== "settled" && item.status !== "cancelled");
    const originalType = entry.settled_from ?? entry.type;
    const matchesType = type === "all" || type === originalType ||
      (type === "due" && (originalType === "bill" || originalType === "salary"));
    return matchesStatus && matchesType ? [{ entry, item, group: groupFor(entry.type) }] : [];
  });

  return (
    <>
      <section className="page-title"><div><p className="eyebrow">Home · Household</p><h1>Money</h1></div>
        <p className="page-intro">{activeProfile ? `Showing money items visible to ${profileName(activeProfile)}.` : "See what’s paid, outstanding, or capped."}</p></section>
      <section className="money-metrics" aria-label="Money summary">
        {sections.map(({ id, label, note, Icon, tone }) => <article key={id} className={`metric-card metric-${tone}`}>
          <span className={`metric-icon tone-${tone}`}><Icon size={20} aria-hidden /></span>
          <h2>{label}</h2><strong>{formatMoney(totals[id])}</strong><p>{note}</p>
        </article>)}
      </section>
      {(canAddSalary || maid.salary > 0 || maid.advances > 0) && <section className="salary-example" aria-label="Maid salary">
        <div><h2>Maid salary</h2><span className="tag">Monthly</span></div>
        {maid.salary > 0 ? <p>
          {formatMoney(maid.salary)} salary − {formatMoney(maid.advances)} advance = <strong>
            {maid.overpaid > 0 ? `${formatMoney(maid.overpaid)} over-paid / carry to next month` :
              `${formatMoney(maid.netPayable)} net payable`}
          </strong>
        </p> : canAddSalary ? <button className="button compact" type="button" onClick={addSalaryExample}>
          Add Monthly Salary (e.g., ₹6,000)
        </button> : <p>{formatMoney(maid.advances)} recorded advance. Salary amount pending.</p>}
        {canAddSalary && !maid.salary && !maid.advances && <p className="notice-help">Includes a ₹2,000 example advance.</p>}
      </section>}
      <section className="money-ledger" aria-labelledby="ledger-title">
        <div className="section-heading"><h2 id="ledger-title">Money entries</h2>
          <span className="count-label">{rows.length} {rows.length === 1 ? "entry" : "entries"}</span></div>
        <div className="ledger-filters">
          <div><label htmlFor="ledger-person">Person</label><select id="ledger-person" value={person} onChange={(event) => setPerson(event.target.value)}><option value="all">All</option>
            {store.state.profiles.map((profile) => <option key={profile.id} value={profile.id}>{profileName(profile)}</option>)}
          </select></div>
          <div><label htmlFor="ledger-status">Status</label><select id="ledger-status" value={status} onChange={(event) => setStatus(event.target.value)}>
            <option value="active">Active</option><option value="settled">Settled</option><option value="all">All</option>
          </select></div>
          <div><label htmlFor="ledger-type">Type</label><select id="ledger-type" value={type} onChange={(event) => setType(event.target.value)}>
            <option value="all">All types</option><option value="advance">Advance</option><option value="due">Due</option>
            <option value="price_cap">Price Cap</option><option value="udhaar">Udhaar</option>
          </select></div>
        </div>
        {rows.length ? <div className="ledger-groups">
          {sections.map(({ id, label }) => {
            const group = rows.filter((row) => row.group === id);
            return group.length > 0 && <section key={id} className="ledger-group" aria-label={label}>
              <h3>{label}</h3>
              <div className="ledger-list">
                {group.map(({ entry, item }) => <LedgerEntry key={`${activeProfile?.id ?? "all"}:${entry.id}`} entry={entry} item={item} />)}
              </div>
            </section>;
          })}
        </div> : <div className="empty-state ledger-empty"><span className="empty-icon"><IndianRupee size={27} aria-hidden /></span>
          <h3>{entries.length ? "No entries match these filters" : "No money entries here yet"}</h3>
          <p>Add a bill, advance, udhaar, or price cap from Today to see it here.</p></div>}
      </section>
    </>
  );
}

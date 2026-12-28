"use client";

import { CircleCheck, History, IndianRupee, Landmark, PenLine, Receipt, Shield, Wallet } from "lucide-react";
import { useState, type FormEvent } from "react";
import { computeMoneySummary } from "@/lib/money";
import type { MoneyEntry } from "@/lib/types";
import { Modal, profileName, useWorkspace } from "./pucca-shell";
import { formatMoney, moneyLabels, OwnerBadge, StatusChip } from "./routing-card";

type Adjustment = { entry: MoneyEntry; amount: string };

export default function MoneyScreen() {
  const { store, activeProfile, visibleItems, history, notify, act, actor } = useWorkspace();
  const [person, setPerson] = useState("all");
  const [type, setType] = useState("all");
  const [status, setStatus] = useState("all");
  const [adjustment, setAdjustment] = useState<Adjustment>();
  const [error, setError] = useState("");

  const items = visibleItems.filter((item) => person === "all" || item.owner_id === person);
  const itemById = new Map(items.map((item) => [item.id, item]));
  const entries = store.state.moneyEntries.filter((entry) => itemById.has(entry.item_id));
  const { totalPaid, totalDue } = computeMoneySummary(items, entries.filter((entry) => entry.type !== "udhaar"));
  const sum = (kind: MoneyEntry["type"]) => entries.reduce((total, entry) =>
    entry.type === kind && itemById.get(entry.item_id)?.status !== "cancelled" ? total + Math.round(entry.amount * 100) : total, 0) / 100;
  const metrics = [
    { label: "Advances & Paid", amount: totalPaid, note: "Advances and settled payments", Icon: Wallet, tone: "green" },
    { label: "Upcoming Due", amount: totalDue, note: "Outstanding bills, salary, and dues", Icon: Receipt, tone: "sand" },
    { label: "Price Caps", amount: sum("price_cap"), note: "Limits only · excluded from paid and due", Icon: Shield, tone: "purple" },
    { label: "Udhaar", amount: sum("udhaar"), note: "Outstanding credit tracked separately", Icon: Landmark, tone: "blue" },
  ];
  const filtered = entries.filter((entry) => {
    const item = itemById.get(entry.item_id);
    if (!item) return false;
    const paid = entry.type === "settled" || entry.type === "advance";
    const outstanding = !paid && entry.type !== "price_cap" && item.status !== "cancelled";
    const matchesStatus = status === "all" || (status === "paid" && paid) ||
      (status === "outstanding" && outstanding) || status === item.status;
    return (type === "all" || type === entry.type ||
      (type === "due" && (entry.type === "bill" || entry.type === "salary"))) &&
      matchesStatus;
  });

  function saveAdjustment(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!adjustment) return;
    try {
      store.adjustMoneyEntry(adjustment.entry.id, adjustment.amount, actor);
      setAdjustment(undefined);
      notify("Amount updated.");
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : "Amount could not be updated.");
    }
  }

  return (
    <>
      <section className="page-title"><div><p className="eyebrow">Home · Household</p><h1>Money</h1></div>
        <p className="page-intro">{activeProfile ? `Showing money items visible to ${profileName(activeProfile)}.` : "See what’s paid, outstanding, or capped."}</p></section>
      <section className="money-metrics" aria-label="Money summary">
        {metrics.map(({ label, amount, note, Icon, tone }) => <article key={label} className="metric-card">
          <span className={`metric-icon tone-${tone}`}><Icon size={20} aria-hidden /></span>
          <h2>{label}</h2><strong>{formatMoney(amount)}</strong><p>{note}</p>
        </article>)}
      </section>
      <section className="money-ledger" aria-labelledby="ledger-title">
        <div className="section-heading"><div><h2 id="ledger-title">Money entries</h2><p>Review or update entries from routed items.</p></div>
          <span className="count-label">{filtered.length} {filtered.length === 1 ? "entry" : "entries"}</span></div>
        <div className="ledger-filters">
          <div><label htmlFor="ledger-person">Person</label><select id="ledger-person" value={person} onChange={(event) => setPerson(event.target.value)}><option value="all">All people</option>
            {store.state.profiles.map((profile) => <option key={profile.id} value={profile.id}>{profileName(profile)}</option>)}
          </select></div>
          <div><label htmlFor="ledger-status">Status</label><select id="ledger-status" value={status} onChange={(event) => setStatus(event.target.value)}>
            <option value="all">Any status</option><option value="outstanding">Outstanding</option><option value="paid">Paid / settled</option>
            <option value="needs_confirmation">Needs Confirmation</option><option value="cancelled">Cancelled</option>
          </select></div>
          <div><label htmlFor="ledger-type">Type</label><select id="ledger-type" value={type} onChange={(event) => setType(event.target.value)}>
            <option value="all">All types</option><option value="advance">Advance</option><option value="due">Due</option>
            <option value="price_cap">Price Cap</option><option value="udhaar">Udhaar</option>
          </select></div>
        </div>
        {filtered.length ? <div className="ledger-list">
          {filtered.map((entry) => {
            const item = itemById.get(entry.item_id);
            if (!item) return null;
            const adjustable = item.status !== "cancelled";
            const payable = adjustable && entry.type !== "price_cap" && entry.type !== "settled" && entry.type !== "advance";
            return <article className="ledger-entry" key={entry.id}>
              <div className="ledger-title"><h3>{item.title}</h3><OwnerBadge id={item.owner_id} /></div>
              <div className="ledger-amount"><strong>{formatMoney(entry.amount)}</strong>
                <span className={`tag ${entry.type === "price_cap" ? "cap-chip" : ""}`}>{moneyLabels[entry.type]}</span></div>
              <StatusChip item={item} />
              <div className="ledger-actions">
                {payable && <button className="button compact" type="button" onClick={() => act(() => store.settleMoneyEntry(entry.id, actor), "Payment settled.")}>
                  <CircleCheck size={15} aria-hidden />Mark settled
                </button>}
                {adjustable && <button className="button compact" type="button" onClick={() => { setError(""); setAdjustment({ entry, amount: String(entry.amount) }); }}>
                  <PenLine size={14} aria-hidden />{entry.type === "price_cap" ? "Adjust cap" : "Adjust amount"}
                </button>}
                <button className="button compact quiet" type="button" onClick={() => history(item)}><History size={15} aria-hidden />History</button>
              </div>
            </article>;
          })}
        </div> : <div className="empty-state ledger-empty"><span className="empty-icon"><IndianRupee size={27} aria-hidden /></span>
          <h3>{entries.length ? "No entries match these filters" : "No money entries here yet"}</h3>
          <p>Add a bill, advance, udhaar, or price cap from Today to see it here.</p></div>}
      </section>
      {adjustment && (
        <Modal title={adjustment.entry.type === "price_cap" ? "Adjust price cap" : "Adjust amount"} close={() => setAdjustment(undefined)}>
          <form className="adjust-form" onSubmit={saveAdjustment}>
            <label>Amount (₹)<input inputMode="decimal" value={adjustment.amount}
              aria-invalid={Boolean(error)} aria-describedby={error ? "adjust-error" : undefined}
              onChange={(event) => { setAdjustment({ ...adjustment, amount: event.target.value }); setError(""); }} /></label>
            {error && <p className="input-error" role="alert" id="adjust-error">{error}</p>}
            <div className="modal-actions"><button className="button" type="button" onClick={() => setAdjustment(undefined)}>Cancel</button>
              <button className="button primary" type="submit">Save amount</button></div>
          </form>
        </Modal>
      )}
    </>
  );
}

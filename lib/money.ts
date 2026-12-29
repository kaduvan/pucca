import type { Item, MoneyEntry } from "./types";

const dueTypes = new Set<MoneyEntry["type"]>(["due", "udhaar", "salary", "bill"]);

export function computeMoneySummary(items: readonly Item[], entries: readonly MoneyEntry[]) {
  const statusById = new Map(items.map((item) => [item.id, item.status]));
  let paidPaise = 0;
  let duePaise = 0;

  for (const entry of entries) {
    const status = statusById.get(entry.item_id);
    if (!status || entry.type === "price_cap") continue;

    const paise = Math.round(entry.amount * 100);
    if (entry.type === "advance" || entry.type === "settled") paidPaise += paise;
    if (status !== "cancelled" && dueTypes.has(entry.type)) duePaise += paise;
  }

  return { totalPaid: paidPaise / 100, totalDue: duePaise / 100 };
}

export function computeSalaryNet(entries: readonly MoneyEntry[], personName: string) {
  const normalize = (value: string) => value.normalize("NFKC").trim().toLowerCase().replace(/\s+/g, " ");
  const person = normalize(personName);
  let salary = 0;
  let advances = 0;
  for (const entry of entries) {
    if (!person || !entry.person_name || normalize(entry.person_name) !== person || entry.settled_at) continue;
    if (entry.type === "salary") salary += Math.round(entry.amount * 100);
    if (entry.type === "advance") advances += Math.round(entry.amount * 100);
  }
  return {
    salary: salary / 100, advances: advances / 100,
    netPayable: Math.max(0, salary - advances) / 100,
    overpaid: Math.max(0, advances - salary) / 100,
  };
}

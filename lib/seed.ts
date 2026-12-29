import { routeCandidate, type Candidate } from "./routing";
import { defaultOwnershipRules, type DemoState, type Household, type Profile } from "./types";

const household: Household = {
  id: "home",
  name: "Home",
  timezone: "Asia/Kolkata",
  default_language: "tanglish",
  ownership_rules: { ...defaultOwnershipRules },
};

export function createEmptyDemoState(): DemoState {
  const profiles: Profile[] = [
    { id: "amma", name: "Amma / Mom", language: "tamil", responsibilities: ["food", "groceries", "cook", "kitchen"], role: "member", household_id: household.id },
    { id: "appa", name: "Appa / Dad", language: "tanglish", responsibilities: ["money", "bills", "fees", "salary", "advance", "repairs"], role: "admin", household_id: household.id },
    { id: "arun", name: "Arun / Son", language: "tanglish", responsibilities: ["school", "documents", "tech", "errands"], role: "member", household_id: household.id },
    { id: "paati", name: "Paati / Grandmother", language: "tamil", responsibilities: ["medicine", "doctor", "prayer", "calls"], role: "member", household_id: household.id },
  ];
  const externalPeople = [
    { id: "cook", name: "Cook", language: "tamil" },
    { id: "maid", name: "Maid", language: "tamil" },
    { id: "plumber", name: "Plumber", language: "tanglish" },
    { id: "school", name: "School", language: "english" },
    { id: "pharmacy", name: "Pharmacy", language: "tamil" },
  ] as const;

  return {
    household: { ...household, ownership_rules: { ...defaultOwnershipRules } },
    profiles,
    people: [
      ...profiles.map(({ id, name, language }) => ({
        id: `family-${id}`, name, language, household_id: household.id, type: "family" as const, profile_id: id,
      })),
      ...externalPeople.map((person) => ({ ...person, household_id: household.id, type: "external" as const })),
    ],
    items: [],
    moneyEntries: [],
    eventLog: [],
    feedback_log: [],
    learned_rules: [],
  };
}

const samples = [
  { id: "groceries", title: "Get groceries for breakfast", category: "food_home" },
  { id: "electricity-bill", title: "Pay the electricity bill", category: "money_bills", amount: "₹500", money_type: "bill" },
  { id: "school-circular", title: "Check the school circular", category: "school_health" },
  { id: "medicine-refill", title: "Pick up the medicine refill", category: "school_health" },
  { id: "plumber-cap", title: "Arrange the plumber visit", category: "people_services", amount: "2,500", money_type: "price_cap" },
] satisfies (Omit<Candidate, "source"> & { id: string })[];

export function createPrefilledDemoState(nowIst = "2026-12-28T09:00:00+05:30"): DemoState {
  const state = createEmptyDemoState();
  for (const { id, ...sample } of samples) {
    const { item, moneyEntry } = routeCandidate(
      { ...sample, source: "sample", confidence: 0.95 },
      state.profiles,
      { id, householdId: state.household.id, nowIst, ownership_rules: state.household.ownership_rules },
    );
    state.items.push(item);
    if (moneyEntry) state.moneyEntries.push(moneyEntry);
    state.eventLog.push(
      { id: `${id}:create`, item_id: id, action: "create", at: nowIst, actor: "Pucca", details: "Captured sample item." },
      { id: `${id}:route`, item_id: id, action: "route", at: nowIst, actor: "Pucca", details: item.owner_id ?? "Routed sample item." },
    );
  }
  return state;
}

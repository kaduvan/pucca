"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { CalendarDays, House, Inbox, RotateCcw, SlidersHorizontal, WalletCards, X } from "lucide-react";
import { createContext, Fragment, useContext, useEffect, useId, useRef, useState, type ReactNode } from "react";
import { canProfileViewItem } from "@/lib/routing";
import { useDemoHydrated, useDemoStore } from "@/lib/store";
import { useOwnerFlashes } from "@/hooks/useOwnerFlashes";
import { computeAccuracyStats } from "@/lib/learning";
import { appName, shortSubtitle, tagline } from "@/lib/branding";
import { formatIstAudit, getNowIst } from "@/lib/time";
import { defaultOwnershipRules, profileIdSchema, type Item, type LearnedRule, type OwnershipRules, type Profile } from "@/lib/types";

const views = [
  { href: "/", name: "Today", Icon: CalendarDays },
  { href: "/inbox", name: "My Inbox", Icon: Inbox },
  { href: "/money", name: "Money", Icon: WalletCards },
] as const;

const languages = ["Tanglish", "தமிழ்", "Hinglish", "English"] as const;
const profileLanguages = { tamil: "தமிழ்", tanglish: "Tanglish", english: "English" };
type BriefLanguage = typeof languages[number];
const ruleRows = [
  ["food", "Food & cook"], ["money", "Money & bills"], ["school", "School & docs"],
  ["health", "Health & meds"], ["services", "Services & repairs"],
] as const satisfies ReadonlyArray<readonly [keyof OwnershipRules, string]>;

export function profileName(profile?: Profile) {
  return profile?.name.split("/")[0].trim() ?? "Unassigned";
}

export function learnedRuleSummary(rule: LearnedRule, profiles: readonly Profile[]) {
  const owner = rule.preferred_owner && profileName(profiles.find(({ id }) => id === rule.preferred_owner));
  const options = [owner, rule.preferred_category, rule.preferred_money_type]
    .filter(Boolean).map((value) => value!.replaceAll("_", " "));
  return `${rule.pattern_key} → ${options.join(" · ")}`;
}

type Workspace = {
  store: ReturnType<typeof useDemoStore>;
  activeProfile: Profile | undefined;
  selectProfile: (id: string) => void;
  visibleItems: Item[];
  briefLanguage: BriefLanguage;
  nowIst: string;
  actor: string;
  history: (item: Item) => void;
  notify: (message: string) => void;
  act: (action: () => void, message?: string) => void;
  changeItem: (item: Item, field: "owner_id" | "status", value: string) => void;
  trackEdit: <T>(itemId: string, change: () => T, message: string) => T;
  ownerFlashes: ReturnType<typeof useOwnerFlashes>;
};

const WorkspaceContext = createContext<Workspace | null>(null);

export function useWorkspace() {
  const workspace = useContext(WorkspaceContext);
  if (!workspace) throw new Error("Pucca screens must be inside PuccaShell.");
  return workspace;
}

export function Modal({ title, drawer = false, close, children, className = "" }: {
  title: string; drawer?: boolean; close: () => void; children: ReactNode; className?: string;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  const titleId = useId();
  useEffect(() => {
    ref.current?.showModal();
  }, []);

  return (
    <dialog ref={ref} className={`modal ${drawer ? "drawer" : ""} ${className}`.trim()} aria-labelledby={titleId}
      onCancel={close} onClick={(event) => { if (event.target === event.currentTarget) close(); }}>
      <section className="modal-content">
        <header className="modal-header">
          <h2 id={titleId}>{title}</h2>
          <button className="icon-button" type="button" onClick={close} aria-label="Close dialog"><X size={20} /></button>
        </header>
        {children}
      </section>
    </dialog>
  );
}

export default function PuccaShell({ children }: { children: ReactNode }) {
  const pathname = usePathname();
  const store = useDemoStore();
  const hydrated = useDemoHydrated();
  const ownerFlashes = useOwnerFlashes(store.subscribe, store.getSnapshot);
  const rulesId = useId();
  const controlsId = useId();
  const [, setTick] = useState(0);
  const [profileId, setProfileId] = useState("all");
  const [todayControlsOpen, setTodayControlsOpen] = useState(false);
  const [briefLanguage, setBriefLanguage] = useState<BriefLanguage>("Tanglish");
  const [historyId, setHistoryId] = useState<string>();
  const [resetOpen, setResetOpen] = useState(false);
  const [resetCount, setResetCount] = useState(0);
  const [message, setMessage] = useState<{ text: string }>();
  const [undo, setUndo] = useState<{ text: string; expires: number; run: () => void }>();
  const activeProfile = store.state.profiles.find((profile) => profile.id === profileId);
  const visibleItems = activeProfile
    ? store.state.items.filter((item) => canProfileViewItem(activeProfile, item))
    : store.state.items;
  const historyItem = visibleItems.find((item) => item.id === historyId);
  const actor = activeProfile ? profileName(activeProfile) : "Household";
  const accuracy = computeAccuracyStats(store.state.feedback_log);

  useEffect(() => {
    const timer = window.setInterval(() => setTick((tick) => tick + 1), 30_000);
    return () => window.clearInterval(timer);
  }, []);

  useEffect(() => {
    if (!message) return;
    const timer = window.setTimeout(() => setMessage(undefined), 4500);
    return () => window.clearTimeout(timer);
  }, [message]);

  useEffect(() => {
    if (!undo) return;
    const timer = window.setTimeout(() => setUndo(undefined), Math.max(0, undo.expires - Date.now()));
    return () => window.clearTimeout(timer);
  }, [undo]);

  function notify(text: string) {
    setMessage({ text });
  }

  function act(action: () => void, success?: string) {
    try {
      action();
      if (success) notify(success);
    } catch (error) {
      notify(error instanceof Error ? error.message : "That change could not be saved.");
    }
  }

  function selectProfile(id: string) {
    if (id !== profileId) {
      setUndo(undefined);
      setHistoryId(undefined);
    }
    setProfileId(id);
  }

  function recentCorrection(itemId: string, ids: readonly string[]) {
    const latest = store.getSnapshot();
    const event = latest.feedback_log.findLast((entry) => entry.item_id === itemId &&
      entry.signal === "corrected" && entry.rule_id && ids.includes(entry.id));
    const rule = latest.learned_rules.find(({ id }) => id === event?.rule_id);
    return rule ? `Learned: ${learnedRuleSummary(rule, latest.profiles)}` : undefined;
  }

  function trackEdit<T>(itemId: string, change: () => T, text: string) {
    const previous = store.getSnapshot();
    const before = previous.items.find(({ id }) => id === itemId);
    if (!before || (activeProfile && !canProfileViewItem(activeProfile, before))) {
      throw new Error("This item is no longer visible in your profile.");
    }
    const result = change();
    const latest = store.getSnapshot();
    const last = latest.eventLog.findLast((entry) => entry.item_id === itemId);
    if (!last || previous.eventLog.some(({ id }) => id === last.id)) return result;
    const keys = new Set(previous.feedback_log.map(({ id }) => id));
    const ids = latest.feedback_log.filter((entry) => entry.item_id === itemId && !keys.has(entry.id)).map(({ id }) => id);
    const moneyBefore = previous.moneyEntries.find(({ item_id }) => item_id === itemId);
    setUndo({
      text: recentCorrection(itemId, ids) ?? text,
      expires: Date.parse(last.at) + 6000,
      run: () => store.undoItemEdit(before, moneyBefore, last.id, ids, actor),
    });
    return result;
  }

  function changeItem(item: Item, field: "owner_id" | "status", value: string) {
    act(() => {
      const before = store.getSnapshot().items.find((entry) => entry.id === item.id);
      if (!before || (activeProfile && !canProfileViewItem(activeProfile, before))) {
        throw new Error("This item is no longer visible in your profile.");
      }
      if (before[field] === value) return;
      let text: string;
      if (field === "owner_id") {
        store.reassignItem(item.id, value, actor);
        text = `Reassigned to ${profileName(store.state.profiles.find((profile) => profile.id === value))}.`;
      } else {
        const status = value === "done" ? "done" : "cancelled";
        store.setItemStatus(item.id, status, actor);
        text = status === "done" ? "Marked done." : "Item cancelled.";
      }
      const { items, eventLog } = store.getSnapshot();
      const after = items.find((entry) => entry.id === item.id);
      const last = eventLog.findLast((event) => event.item_id === item.id);
      if (after && last) setUndo({
        text: recentCorrection(item.id, last.feedback_ids ?? []) ?? text, expires: Date.parse(last.at) + 6000,
        run: () => store.undoItemChange(before, after, field, actor, last.id),
      });
    });
  }

  const workspace: Workspace = {
    store, activeProfile, selectProfile, visibleItems, briefLanguage, actor,
    nowIst: hydrated ? getNowIst() : "",
    history: (item) => setHistoryId(item.id), notify, act, changeItem, trackEdit, ownerFlashes,
  };

  return (
    <WorkspaceContext.Provider value={workspace}>
      <a className="skip-link" href="#main-content">Skip to content</a>
      <header className="site-header" data-screen={pathname === "/" ? "today" : undefined}>
        <div className="header-inner">
          <div className="header-top">
            <Link href="/" className="brand" aria-label={`${appName} home`} title={shortSubtitle}>
              <span className="brand-icon"><House size={21} strokeWidth={2.5} aria-hidden /></span>
              <span><strong>{appName}</strong><small>{tagline}</small></span>
            </Link>
            <nav className="top-nav" aria-label="Main navigation">
              {views.map(({ href, name, Icon }) => (
                <Link key={href} href={href} aria-current={pathname === href ? "page" : undefined}>
                  <Icon size={17} aria-hidden />{name}
                </Link>
              ))}
            </nav>
            <div className="header-actions">
              <button type="button" className="reset-button" popoverTarget={rulesId}>
                <SlidersHorizontal size={15} aria-hidden /> Rules
              </button>
              <button type="button" className="reset-button" onClick={() => setResetOpen(true)}>
                <RotateCcw size={15} aria-hidden /> <span>Reset Demo</span>
              </button>
            </div>
            <section className="rules-popover" id={rulesId} popover="auto" aria-labelledby={`${rulesId}-title`}>
              <h2 id={`${rulesId}-title`}>Household ownership</h2>
              <p>Routing follows household rules — not gender stereotypes.</p>
              <p>Applies to new dumps &amp; re-routes (existing items stay assigned unless moved).</p>
              <div className="rules-fields">
                {ruleRows.map(([rule, label]) => <label key={rule}>{label}
                  <select value={store.state.household.ownership_rules[rule]} onChange={(event) => {
                    const owner = profileIdSchema.safeParse(event.target.value);
                    if (owner.success) act(() => store.updateOwnershipRules({ [rule]: owner.data }, actor));
                  }}>
                    {store.state.profiles.filter((profile) => profile.household_id === store.state.household.id).map((profile) =>
                      <option key={profile.id} value={profile.id}>{profileName(profile)}</option>)}
                  </select>
                </label>)}
              </div>
              <button type="button" className="reset-rules" onClick={() =>
                act(() => store.updateOwnershipRules(defaultOwnershipRules, actor), "Default rules restored.")}>Reset Defaults</button>
              <section className="learned-memory" aria-labelledby={`${rulesId}-memory`}>
                <h2 id={`${rulesId}-memory`}>Learned Memory</h2>
                <p>Learns locally from your confirmations and corrections — editable anytime.</p>
                {accuracy.firstPassRatePct !== null && <p className="memory-fit" role="status">
                  First-pass fit: {accuracy.firstPassRatePct}% · {accuracy.accepted} accepted · {accuracy.corrected} corrected
                </p>}
                {store.state.learned_rules.length ? <ul>
                  {store.state.learned_rules.map((rule) => <li key={rule.id}>
                    <div><strong>{learnedRuleSummary(rule, store.state.profiles)}</strong>
                      <p>Corrected {rule.correction_count}× · confirmed {rule.accept_count}×</p></div>
                    <button type="button" className="button compact" aria-label={`Forget ${rule.pattern_key}`}
                      onClick={() => act(() => store.forgetLearnedRule(rule.id, actor), "Learned rule forgotten.")}>Forget</button>
                  </li>)}
                </ul> : <p>No learned rules yet.</p>}
                {(store.state.learned_rules.length > 0 || store.state.feedback_log.length > 0) && <button type="button"
                  className="reset-rules" onClick={() => act(() => {
                    setUndo(undefined);
                    store.clearLearnedMemory(actor);
                  }, "Learned memory cleared.")}>Clear Learned Memory</button>}
              </section>
            </section>
          </div>
          {pathname === "/" && <button type="button" className="workspace-settings" aria-expanded={todayControlsOpen}
            aria-controls={controlsId} onClick={() => setTodayControlsOpen((open) => !open)}>
            Profiles &amp; language
          </button>}
          <div className="header-controls" id={controlsId} hidden={pathname === "/" && !todayControlsOpen}>
            <div className="profile-controls">
              <div className="profile-row" role="group" aria-label="Profile switcher">
                <button aria-pressed={!activeProfile} title="All household profiles" onClick={() => selectProfile("all")}>All</button>
                {store.state.profiles.map((profile) => (
                  <button key={profile.id} aria-pressed={profile.id === profileId}
                    onClick={() => selectProfile(profile.id)} title={profileLanguages[profile.language]}>
                    {profileName(profile)}
                  </button>
                ))}
              </div>
              <span className="profile-language">
                {activeProfile ? `${profileName(activeProfile)} · ${profileLanguages[activeProfile.language]}` : "Household · Tanglish"}
              </span>
            </div>
            <div className="brief-control">
              <span id="brief-lang-label">Brief language</span>
              <div className="brief-options" role="group" aria-labelledby="brief-lang-label">
                {languages.map((language) => (
                  <button key={language} aria-pressed={briefLanguage === language} onClick={() => setBriefLanguage(language)}>
                    {language}
                  </button>
                ))}
              </div>
            </div>
          </div>
        </div>
      </header>
      <main id="main-content" className="main-wrap">
        {hydrated ? <Fragment key={resetCount}>{children}</Fragment> : <div className="loading-shell" role="status"><span className="sr-only">Loading your household</span></div>}
      </main>
      <nav className="bottom-nav" aria-label="Main navigation">
        {views.map(({ href, name, Icon }) => (
          <Link key={href} href={href} aria-current={pathname === href ? "page" : undefined}>
            <Icon size={20} aria-hidden />{name}
          </Link>
        ))}
      </nav>
      {historyItem && (
        <Modal title="Audit Trail" drawer close={() => setHistoryId(undefined)}>
          <p className="modal-description">{historyItem.title}</p>
          <ol className="audit-list">
            {store.state.eventLog.filter((event) => event.item_id === historyItem.id)
              .sort((left, right) => Date.parse(left.at) - Date.parse(right.at))
              .map((event) => (
                <li key={event.id}>
                  <strong>{event.actor ?? "Pucca"}</strong>
                  <span className="audit-action">{{ create: "Captured", route: "Routed", confirm: "Confirmed", reassign: "Reassigned", status: "Changed status", remind: "Recorded reminder", done: "Marked done", cancel: "Cancelled", settle: "Settled payment", adjust: "Edited details", undo: "Undid change", reschedule: "Rescheduled", rules: "Updated rules", carried_forward: "Carried forward" }[event.action]}</span>
                  <time dateTime={event.at}>{formatIstAudit(event.at)} IST</time>
                  <p>{event.details ? store.state.profiles.find((profile) => profile.id === event.details)?.name.split("/")[0].trim() ?? event.details : "No note recorded."}</p>
                </li>
              ))}
          </ol>
          {!store.state.eventLog.some((event) => event.item_id === historyItem.id) && <p>No activity recorded yet.</p>}
        </Modal>
      )}
      {resetOpen && (
        <Modal title="Reset the demo?" close={() => setResetOpen(false)}>
          <p className="modal-description">This clears items, money entries, and history saved in this browser.</p>
          <div className="modal-actions">
            <button type="button" className="button" onClick={() => setResetOpen(false)}>Keep demo</button>
            <button type="button" className="button danger" onClick={() => {
              store.resetDemo();
              selectProfile("all");
              setBriefLanguage("Tanglish");
              setHistoryId(undefined);
              setResetCount((count) => count + 1);
              setUndo(undefined);
              setResetOpen(false);
              notify("Demo reset.");
            }}>Reset Demo</button>
          </div>
        </Modal>
      )}
      <div className="toast-region" aria-live="polite" aria-atomic="false">
        {message && <div className="toast">{message.text}</div>}
        {undo && <div className="toast">{undo.text}
          <button type="button" onClick={() => {
            setUndo(undefined);
            if (Date.now() < undo.expires) act(undo.run, "Change undone.");
            else notify("The undo window has closed.");
          }}>Undo</button>
        </div>}
      </div>
    </WorkspaceContext.Provider>
  );
}

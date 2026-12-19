import { REQUEST_KIND_LABEL, type AgentCard, type AgentReport, type RequestKind, type RequestStatus, type SavedLine, type SavedTask } from "./model";

// The agents' report: everything they handled, the work hours that saved the office, and each agent from A to Z.
// Hours saved is the one number Pesta sells, so it is counted in the open: each task the agents really did, counted
// from their own steps, times the minutes the same task takes a person in a property management office. The minutes
// are written here once and shown on the page next to every count, so anyone can check the sum. Nothing is typed in.

/** Minutes one task takes a person in the office. Shown on the page as "How we count". */
export const SAVED_MINUTES: Record<SavedTask, { what: string; each: number }> = {
  answer: { what: "Answer a call or message and write it down", each: 6 },
  workOrder: { what: "Open a work order", each: 5 },
  vendor: { what: "Reach a vendor: send the job, page them, ask for an update", each: 5 },
  update: { what: "Tell a resident or the office where things stand", each: 3 },
  tour: { what: "Book a tour and confirm it", each: 10 },
  lead: { what: "Follow up with a lead: new time, application link", each: 5 },
  rent: { what: "Answer a rent question", each: 5 },
  emergency: { what: "Handle an emergency: safety steps and help on the way", each: 15 },
};
const TASKS = Object.keys(SAVED_MINUTES) as SavedTask[];

type Counts = Record<SavedTask, number>;
const zero = (): Counts => ({ answer: 0, workOrder: 0, vendor: 0, update: 0, tour: 0, lead: 0, rent: 0, emergency: 0 });
const minutesOf = (c: Counts) => TASKS.reduce((a, t) => a + c[t] * SAVED_MINUTES[t].each, 0);

export function savedLines(c: Counts): SavedLine[] {
  return TASKS.filter((t) => c[t] > 0).map((t) => ({ task: t, what: SAVED_MINUTES[t].what, count: c[t], each: SAVED_MINUTES[t].each, minutes: c[t] * SAVED_MINUTES[t].each }));
}

/** "1 day 4 hours", "3 hours", "45 min". */
export function spanWords(ms: number): string {
  const min = Math.max(1, Math.round(ms / 60_000));
  if (min < 60) return `${min} min`;
  const h = Math.round(min / 60);
  if (h < 24) return `${h} ${h === 1 ? "hour" : "hours"}`;
  const d = Math.floor(h / 24);
  const r = h % 24;
  return `${d} ${d === 1 ? "day" : "days"}${r ? ` ${r} ${r === 1 ? "hour" : "hours"}` : ""}`;
}

export function median(xs: number[]): number | null {
  if (!xs.length) return null;
  const s = [...xs].sort((a, b) => a - b);
  const m = Math.floor(s.length / 2);
  return s.length % 2 ? s[m]! : (s[m - 1]! + s[m]!) / 2;
}

const top = (m: Map<string, number>) => [...m].map(([word, count]) => ({ word, count })).sort((a, b) => b.count - a.count || a.word.localeCompare(b.word));
const bump = (m: Map<string, number>, k: string, n = 1) => m.set(k, (m.get(k) ?? 0) + n);

// ---------------------------------------------------------------------------------------------------------------
// From requests with their full logs (the demo, and later the console's ops events).

/** One request with every step after it came in. */
export interface ReportFact {
  at: number;
  kind: RequestKind;
  status: RequestStatus;
  after: boolean;
  steps: { at: number; who: string; agent: boolean; what: string }[];
  doneAt: number | null;
}

const WORK_ORDER = /opened (an emergency |a )work order/i;
const VENDOR = /^(Sent it to |Paged )|for an update\b/;
const TOOK = /^(Accepted the job|Took the job|Answered the page|Booked the visit)/;
const VISIT = /^(Booked the visit|On the way|Answered the page and is on the way|Arrived)/;
const FINISHED = /^Finished the job/;

/** What one agent step counts as. */
function taskOf(what: string): SavedTask | null {
  if (WORK_ORDER.test(what)) return "workOrder";
  if (VENDOR.test(what)) return "vendor";
  if (/^Told /.test(what)) return "update";
  if (/^Booked a showing/.test(what)) return "tour";
  if (/^Offered |application link/.test(what)) return "lead";
  if (/^Gave safety steps/.test(what)) return "emergency";
  return null;
}

const ROLE: Record<string, string> = { Joy: "Questions and messages", Sarah: "Rent, leasing and new leads", Mike: "Repairs, lockouts and emergencies" };

/** The report from requests with their logs, for the agents named. tours: Sarah's tours from the calendar side. Pure. */
export function reportFromFacts(facts: ReportFact[], names: string[], tours: { booked: number; came: number | null; applied: number | null }): AgentReport {
  const per = new Map<string, Counts>(names.map((n) => [n, zero()]));
  const all = zero();
  const add = (who: string, t: SavedTask) => {
    all[t]++;
    const c = per.get(who);
    if (c) c[t]++;
  };
  for (const f of facts) {
    const mine = f.steps.filter((s) => s.agent);
    if (!mine.length) continue;
    add(mine[0]!.who, "answer");
    if (f.kind === "rent") add(mine[0]!.who, "rent");
    for (const s of mine) {
      const t = taskOf(s.what);
      if (t) add(s.who, t);
    }
  }

  const agents: AgentCard[] = names.map((name) => {
    const worked = facts.filter((f) => f.steps.some((s) => s.agent && s.who === name));
    const types = new Map<string, number>();
    const outcomes = new Map<string, number>();
    for (const f of worked) {
      bump(types, REQUEST_KIND_LABEL[f.kind]);
      bump(outcomes, f.status === "done" ? "Done" : f.status === "inProgress" ? "Being worked on" : "Still open");
    }
    const card: AgentCard = { name, role: ROLE[name] ?? "Agent", handled: worked.length, afterHours: worked.filter((f) => f.after).length, types: top(types), outcomes: top(outcomes), pipeline: [], facts: [], savedMinutes: minutesOf(per.get(name) ?? zero()) };
    const has = (f: ReportFact, re: RegExp, agentOnly = false) => f.steps.some((s) => (!agentOnly || s.agent) && re.test(s.what));
    if (name === "Mike") {
      const repairs = worked.filter((f) => f.kind === "maintenance" || f.kind === "emergency");
      const finished = repairs.filter((f) => has(f, FINISHED) && f.doneAt !== null);
      const took = repairs.filter((f) => f.steps.some((s) => !s.agent && TOOK.test(s.what)));
      card.pipeline = [
        { label: "Repairs came in", n: repairs.length },
        { label: "Work order opened", n: repairs.filter((f) => has(f, WORK_ORDER, true)).length },
        { label: "Sent to a vendor or tech", n: repairs.filter((f) => has(f, VENDOR, true)).length },
        { label: "Vendor took it", n: took.length },
        { label: "Visit booked", n: repairs.filter((f) => f.steps.some((s) => !s.agent && VISIT.test(s.what))).length },
        { label: "Job done", n: finished.length },
      ];
      const contacts = repairs.reduce((a, f) => a + f.steps.filter((s) => s.agent && s.who === name && VENDOR.test(s.what)).length, 0);
      const fin = median(finished.map((f) => f.doneAt! - f.at));
      card.facts = [
        { label: "Times Mike reached a vendor", value: contacts.toLocaleString("en-US") },
        { label: "Half the jobs were done, first word to finish, within", value: fin === null ? "No job finished yet" : spanWords(fin) },
        { label: "Emergencies", value: repairs.filter((f) => f.kind === "emergency").length.toLocaleString("en-US") },
      ];
    } else if (name === "Sarah") {
      const leads = worked.filter((f) => f.kind === "leasing");
      card.pipeline = [
        { label: "Asked about a home", n: leads.length },
        { label: "Answered", n: leads.filter((f) => f.steps.some((s) => s.agent)).length },
        { label: "Tour booked", n: tours.booked },
        { label: "Came to the tour", n: tours.came },
        { label: "Applied", n: tours.applied },
      ];
      // Leases signed this week come from people who asked weeks ago: a fact of its own, not a step of this week's line.
      card.facts = [
        { label: "Leases signed", value: leads.filter((f) => has(f, /^Lease signed/)).length.toLocaleString("en-US") },
        { label: "Rent and lease questions", value: worked.filter((f) => f.kind === "rent").length.toLocaleString("en-US") },
      ];
    } else {
      const passed = worked.filter((f) => f.steps.some((s) => s.agent && s.who !== name));
      card.pipeline = [
        { label: "Came in", n: worked.length },
        { label: "Answered", n: worked.length },
        { label: "Solved by Joy", n: worked.filter((f) => f.status === "done" && !passed.includes(f)).length },
        { label: "Passed to Sarah or Mike", n: passed.length },
      ];
    }
    return card;
  });
  return { savedMinutes: minutesOf(all), lines: savedLines(all), agents, notCounted: [] };
}

// ---------------------------------------------------------------------------------------------------------------
// From the voice console's calls (a client's World), which carry what the call was about and how it ended.

export interface ReportCall {
  agent: string | null;
  answered: boolean;
  after: boolean;
  kind: RequestKind;
  /** The console's own outcome word, as it is: "work_order", "tour_booked", "transferred". */
  outcome: string | null;
  workOrder: boolean;
  tour: boolean;
}

/** "tour_booked" becomes "Tour booked". */
export const outcomeWord = (w: string) => {
  const t = w.replace(/[_-]+/g, " ").trim().toLowerCase();
  return t ? t[0]!.toUpperCase() + t.slice(1) : "Not said";
};

/** The report from the console's calls. Steps the console does not log yet (vendors reached, jobs done) stay missing. Pure. */
export function reportFromCalls(calls: ReportCall[], agents: { name: string; role: string }[], tours: { came: number | null; applied: number | null }): AgentReport {
  const all = zero();
  const per = new Map<string, Counts>();
  for (const k of calls) {
    if (!k.answered) continue;
    const c = per.get(k.agent ?? "") ?? zero();
    per.set(k.agent ?? "", c);
    for (const x of [all, c]) {
      x.answer++;
      if (k.workOrder) x.workOrder++;
      if (k.tour) x.tour++;
      if (k.kind === "rent") x.rent++;
      if (k.kind === "emergency") x.emergency++;
    }
  }
  const cards: AgentCard[] = agents.map((a) => {
    const mine = calls.filter((k) => k.agent === a.name);
    const types = new Map<string, number>();
    const outcomes = new Map<string, number>();
    for (const k of mine) {
      bump(types, REQUEST_KIND_LABEL[k.kind]);
      bump(outcomes, k.outcome ? outcomeWord(k.outcome) : "Not said");
    }
    const repairs = mine.filter((k) => k.kind === "maintenance" || k.kind === "emergency");
    const leads = mine.filter((k) => k.kind === "leasing");
    // The agent's pipeline by their job in the console, else by what most of their calls are about.
    const job = a.role.toLowerCase();
    const fixer = /mainten|repair|service|emergenc/.test(job) || (!/desk|recept|front|leas|sales/.test(job) && repairs.length > 0 && repairs.length >= leads.length);
    const leaser = !fixer && (/leas|sales|prospect/.test(job) || (!/desk|recept|front/.test(job) && leads.length > 0));
    const ended = (re: RegExp) => mine.filter((k) => k.answered && re.test(k.outcome ?? "")).length;
    const pipeline =
      fixer
        ? [
            { label: "Repairs came in", n: repairs.length },
            { label: "Work order filed", n: repairs.filter((k) => k.workOrder).length },
            { label: "Sent to a vendor", n: null },
            { label: "Job done", n: null },
          ]
        : leaser
          ? [
              { label: "Asked about a home", n: leads.length },
              { label: "Tour booked", n: leads.filter((k) => k.tour).length },
              { label: "Came to the tour", n: tours.came },
              { label: "Applied", n: tours.applied },
            ]
          : [
              { label: "Came in", n: mine.length },
              { label: "Answered", n: mine.filter((k) => k.answered).length },
              { label: "Resolved on the call", n: ended(/^(resolv|complet|answer|done)/i) },
              { label: "Passed to someone else", n: ended(/transfer|escalat|forward|pass/i) },
            ];
    return { name: a.name, role: a.role, handled: mine.length, afterHours: mine.filter((k) => k.after).length, types: top(types), outcomes: top(outcomes), pipeline, facts: [], savedMinutes: minutesOf(per.get(a.name) ?? zero()) };
  });
  return {
    savedMinutes: minutesOf(all),
    lines: savedLines(all),
    agents: cards,
    notCounted: ["Vendors reached and jobs finished are not in the voice console yet, so they are not counted here (console ask 33)."],
  };
}

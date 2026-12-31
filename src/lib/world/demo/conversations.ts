import type { FactLine } from "../fact-fix";
import type { Conversation } from "../handoff";
import { demoResidentList } from "./office";
import { demoTown } from "./portfolio";

// Made-up conversations for the demo's Conversations page (handoff.ts): demo residents and two people looking for a
// home, with numbers from the 555-01xx range kept for made-up use. Labelled as demo data on every screen.

// A made-up fact sheet line for some talks: the line the agent answered from, so the demo shows "Joy got this wrong".
const POOL: FactLine = { sheet: "Pool and gym", line: "The pool opens again on Monday at 9 AM. Guests can use the gym only with a resident." };
const RENEW: FactLine = { sheet: "Renewals", line: "Renewal offers go out 60 days before the lease ends. The offer says the new rent." };
const LOCKOUT: FactLine = { sheet: "Lockouts", line: "After 6 PM the locksmith on call opens the door. The resident pays the locksmith." };
const ROOMMATE: FactLine = { sheet: "Leases", line: "A new roommate fills in a rental application. The office adds them to the lease once it is approved." };
const PACKAGES: FactLine = { sheet: "Packages", line: "Packages wait at the front office, open 9 AM to 5 PM on weekdays." };

const TALKS: { agent: string; asked: string; hoursAgo: number; times: number; fact?: FactLine }[] = [
  { agent: "Mike", asked: "Water is dripping from the bathroom ceiling. Mike opened a repair and sent a plumber.", hoursAgo: 0.3, times: 2 },
  { agent: "Sarah", asked: "Wants to renew the lease for another year and asked if the rent will change.", hoursAgo: 1.1, times: 1, fact: RENEW },
  { agent: "Joy", asked: "Asked when the pool opens again and if guests can use the gym.", hoursAgo: 2.4, times: 1, fact: POOL },
  { agent: "Sarah", asked: "Paid part of the rent and asked for a few more days for the rest.", hoursAgo: 3.2, times: 3 },
  { agent: "Mike", asked: "Locked out of the home. Mike told them how to reach the locksmith on call.", hoursAgo: 5, times: 1, fact: LOCKOUT },
  { agent: "Joy", asked: "Upset about noise from the home upstairs late at night. Wants to talk to a person.", hoursAgo: 6.5, times: 2 },
  { agent: "Mike", asked: "The dishwasher does not drain. Mike booked a visit for tomorrow morning.", hoursAgo: 9, times: 1 },
  { agent: "Sarah", asked: "Asked how to add a roommate to the lease.", hoursAgo: 20, times: 1, fact: ROOMMATE },
  { agent: "Joy", asked: "Asked where to pick up a package left at the office.", hoursAgo: 26, times: 1, fact: PACKAGES },
  { agent: "Mike", asked: "The heater makes a loud noise. Mike opened a repair.", hoursAgo: 30, times: 1 },
];

const LOOKING: { name: string; asked: string; hoursAgo: number }[] = [
  { name: "Jordan Sample", asked: "Looking for a two bedroom home with parking, moving in next month. Has a small dog.", hoursAgo: 1.6 },
  { name: "Riley Example", asked: "Asked about a studio near downtown and wants to visit this weekend.", hoursAgo: 12 },
];

/** The demo town's conversations, newest first. null: no such manager. */
export function demoConversations(managerId: string, now = Date.now()): Omit<Conversation, "heldBy">[] | null {
  const residents = demoResidentList(managerId, { find: null, show: "all", page: 1 }, now);
  if (!residents) return null;
  const zone = demoTown(managerId)?.town.timeZone ?? "America/Los_Angeles";
  const when = (t: number) => new Date(t).toLocaleString("en-US", { month: "short", day: "numeric", hour: "numeric", minute: "2-digit", timeZone: zone });
  const out: Omit<Conversation, "heldBy">[] = [];
  let n = 0;
  const person = (name: string, agent: string, asked: string, hoursAgo: number, times: number, fact: FactLine | null) => {
    const line = String(100 + n++).padStart(4, "0");
    const caller = `+1310555${line}`;
    const at = now - Math.round(hoursAgo * 3_600_000);
    out.push({ caller, name, phone: `+1 310 555 ${line}`, callBack: `tel:${caller}`, agent, asked, when: when(at), at, times, callId: null, fact });
  };
  TALKS.forEach((t, i) => {
    const r = residents.rows[i];
    if (r) person(r.name, t.agent, t.asked, t.hoursAgo, t.times, t.fact ?? null);
  });
  for (const l of LOOKING) person(l.name, "Sarah", l.asked, l.hoursAgo, 1, null);
  return out.sort((a, b) => b.at - a.at);
}

import type { Conversation } from "../handoff";
import { demoResidentList } from "./office";

// Made-up conversations for the demo's Conversations page (handoff.ts): demo residents and two people looking for a
// home, with numbers from the 555-01xx range kept for made-up use. Labelled as demo data on every screen.

const TALKS: { agent: string; asked: string; hoursAgo: number; times: number }[] = [
  { agent: "Mike", asked: "Water is dripping from the bathroom ceiling. Mike opened a repair and sent a plumber.", hoursAgo: 0.3, times: 2 },
  { agent: "Sarah", asked: "Wants to renew the lease for another year and asked if the rent will change.", hoursAgo: 1.1, times: 1 },
  { agent: "Joy", asked: "Asked when the pool opens again and if guests can use the gym.", hoursAgo: 2.4, times: 1 },
  { agent: "Sarah", asked: "Paid part of the rent and asked for a few more days for the rest.", hoursAgo: 3.2, times: 3 },
  { agent: "Mike", asked: "Locked out of the home. Mike told them how to reach the locksmith on call.", hoursAgo: 5, times: 1 },
  { agent: "Joy", asked: "Upset about noise from the home upstairs late at night. Wants to talk to a person.", hoursAgo: 6.5, times: 2 },
  { agent: "Mike", asked: "The dishwasher does not drain. Mike booked a visit for tomorrow morning.", hoursAgo: 9, times: 1 },
  { agent: "Sarah", asked: "Asked how to add a roommate to the lease.", hoursAgo: 20, times: 1 },
  { agent: "Joy", asked: "Asked where to pick up a package left at the office.", hoursAgo: 26, times: 1 },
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
  const when = (t: number) => new Date(t).toLocaleString("en-US", { month: "short", day: "numeric", hour: "numeric", minute: "2-digit", timeZone: "America/Los_Angeles" });
  const out: Omit<Conversation, "heldBy">[] = [];
  let n = 0;
  const person = (name: string, agent: string, asked: string, hoursAgo: number, times: number) => {
    const line = String(100 + n++).padStart(4, "0");
    const caller = `+1310555${line}`;
    const at = now - Math.round(hoursAgo * 3_600_000);
    out.push({ caller, name, phone: `+1 310 555 ${line}`, callBack: `tel:${caller}`, agent, asked, when: when(at), at, times, callId: null });
  };
  TALKS.forEach((t, i) => {
    const r = residents.rows[i];
    if (r) person(r.name, t.agent, t.asked, t.hoursAgo, t.times);
  });
  for (const l of LOOKING) person(l.name, "Sarah", l.asked, l.hoursAgo, 1);
  return out.sort((a, b) => b.at - a.at);
}

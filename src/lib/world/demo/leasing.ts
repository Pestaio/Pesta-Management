// DEMO DATA. Leasing for one property manager's town, read from each building's own story (demo/detail.ts), so the
// Leasing screen, the building card and Needs you now always agree.
import { type AvailableBuilding, type LeadView, type LeasingView, type ShowingAgent, type ShowingView } from "../model";
import { dateFormat, startOfDayIn } from "../dates";
import { demoLeasingSide, demoRules, showingChoices, type DemoShowing } from "./detail";
import { demoProperty, demoShared, demoTown } from "./portfolio";
import { buildingStaff, demoCalendar, townShowingAgents } from "./team";

const DAY = 86_400_000;
const HOUR = 3_600_000;

export function demoLeasing(managerId: string, now = Date.now()): LeasingView | null {
  const t = demoTown(managerId);
  if (!t) return null;
  const tz = t.town.timeZone ?? "UTC";
  const today = startOfDayIn(tz)(now);
  const weekday = dateFormat({ weekday: "short", month: "short", day: "numeric", timeZone: tz });
  const time = dateFormat({ hour: "numeric", minute: "2-digit", timeZone: tz });
  const when = dateFormat({ month: "short", day: "numeric", hour: "numeric", minute: "2-digit", timeZone: tz });
  const dayOf = (at: number) => Math.floor((startOfDayIn(tz)(at) - today + HOUR) / DAY);
  const dayWord = (d: number, at: number) => (d === 0 ? "Today" : d === 1 ? "Tomorrow" : d === -1 ? "Yesterday" : weekday(at));

  const agents = townShowingAgents(managerId);
  const agentId = new Map(agents.map((a) => [a.name, a.id]));
  const showings: { at: number; v: ShowingView }[] = [];
  const leads: (LeadView & { at: number })[] = [];
  const available: AvailableBuilding[] = [];
  const covers = new Map<string, number>();
  let forRent = 0;
  let movingIn = 0;
  const week = { leads: 0, showings: 0, came: 0, applied: 0 };

  for (const b of t.town.buildings) {
    const p = demoProperty(b.id);
    if (!p) continue;
    const city = b.place.city ?? "";
    if (!p.added) {
      const leasing = buildingStaff(p).leasing;
      covers.set(leasing, (covers.get(leasing) ?? 0) + 1);
    }
    const side = demoLeasingSide(p, tz, now);
    const view = (s: DemoShowing): ShowingView => {
      const d = dayOf(s.at);
      return {
        key: s.key, at: s.at, day: d, dayWord: dayWord(d, s.at), time: time(s.at), past: s.at < now,
        buildingId: b.id, address: b.address, city: b.place.city, home: s.home ? `Unit ${s.home}` : null, beds: s.beds, rent: s.rent,
        prospect: s.prospect, reach: s.reach, channel: s.channel,
        agent: s.agent ? { id: agentId.get(s.agent) ?? s.agent, name: s.agent } : null,
        state: s.state, why: s.why, applied: s.applied, facts: s.facts, factsAsked: s.factsAsked, log: s.log,
        ...(s.state === "needsAgent" ? { choices: showingChoices(managerId, city, buildingStaff(p).leasing) } : {}),
      };
    };
    for (const s of side.showings) {
      showings.push({ at: s.at, v: view(s) });
      if (s.asked > now - 7 * DAY) {
        week.leads++;
        if (s.state !== "needsAgent") week.showings++;
      }
      if (s.at > now - 7 * DAY && s.at <= now && s.state === "came") week.came++;
      if (s.applied) week.applied++;
    }
    for (const l of side.leads) {
      if (l.at > now - 7 * DAY) week.leads++;
      leads.push({ key: l.key, name: l.name, channel: l.channel, when: when(l.at), asked: l.asked, answer: l.answer, next: l.next, buildingId: b.id, address: b.address, log: l.log, at: l.at });
    }

    const open = p.units.filter((u) => u.state === "forRent");
    forRent += open.length;
    movingIn += p.units.filter((u) => u.state === "movingIn").length;
    if (open.length > 0) {
      const booked = (label: string) => side.showings.filter((s) => (s.home ?? "Home") === label && s.at >= now && s.state === "booked").length;
      available.push({
        buildingId: b.id, address: b.address, city: b.place.city, landlord: p.landlord,
        homes: open.map((u) => ({ label: p.units.length === 1 ? null : `Unit ${u.label}`, beds: p.added ? null : u.beds, rent: p.added ? null : u.rent, ready: "Ready now", showings: booked(u.label) })),
      });
    }
  }

  showings.sort((a, b) => a.at - b.at);
  const ahead = showings.map((s) => s.v).filter((s) => s.day >= 0 && s.day <= 6);

  const fmtDay = dateFormat({ month: "short", day: "numeric", timeZone: tz });
  const people: ShowingAgent[] = agents.map((a) => {
    const cal = demoCalendar(a.city, a.name);
    const link = demoShared.calendarLinks.get(a.id);
    const mine = ahead.filter((s) => s.agent?.name === a.name && s.state !== "needsAgent");
    return {
      id: a.id, name: a.name, role: "Leasing agent, in house", area: [a.city], buildings: covers.get(a.name) ?? 0,
      calendar: cal.connected ? { kind: cal.kind, state: "connected", since: null } : link ? { kind: null, state: "linkSent", since: `Link sent ${fmtDay(link.at)}` } : { kind: null, state: "none", since: null },
      today: mine.filter((s) => s.day === 0).length,
      later: mine.filter((s) => s.day > 0).length,
    };
  });
  // Agents who cannot be booked first, then the busiest.
  const calOrder = { none: 0, linkSent: 1, connected: 2 } as const;
  people.sort((a, b) => calOrder[a.calendar.state] - calOrder[b.calendar.state] || b.today + b.later - (a.today + a.later) || a.name.localeCompare(b.name));

  available.sort((a, b) => b.homes.length - a.homes.length || a.address.localeCompare(b.address));
  leads.sort((a, b) => b.at - a.at);

  return {
    managerId,
    manager: t.town.manager.name,
    forRent,
    movingIn,
    needs: ahead.filter((s) => s.state === "needsAgent" && !s.past),
    today: ahead.filter((s) => s.day === 0 && s.state !== "needsAgent"),
    later: ahead.filter((s) => s.day > 0 && s.state !== "needsAgent"),
    leads: leads.map(({ at, ...l }) => (void at, l)),
    agents: people,
    available,
    rules: demoRules(managerId),
    week,
  };
}

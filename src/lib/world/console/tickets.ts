import "server-only";
import { dateFormat } from "../dates";
import type { Ticket, TicketsView } from "../handoff";
import { copyOf, isDone, readBoth } from "./repairs";
import { consoleLinkOf, townOf, type ConsoleWorld } from "./world";
import { historyOf, pmsHistory, type HistoryMap, type PmsTask, type PmsWork } from "./work";

// The requests people filed in a client's property system (Buildium), shown beside the agents' conversations: in
// Buildium a resident files a ticket and waits until someone in the office gets to it. Every time comes from the
// request and its history in the console's copy, measured up to the day of the copy. Nothing is guessed: a request
// whose history the copy does not give says so.

const HOUR = 3_600_000;
const DAY = 24 * HOUR;
/** The period the summary covers, before the copy. */
export const TICKET_DAYS = 90;
/** Tickets listed, newest first. */
const LISTED = 50;
/** People's requests, not the office's own to-dos. */
const FILED_BY_PEOPLE = new Set(["ResidentRequest", "RentalOwnerRequest", "ContactRequest"]);

type TicketWorld = Pick<ConsoleWorld, "town" | "managers" | "managerOf" | "pmsBuildings" | "pmsUnits" | "zone">;

/** "under an hour", "5 hours", "1 day", "12 days". */
export function waitWords(ms: number): string {
  if (ms < HOUR) return "under an hour";
  if (ms < DAY) {
    const h = Math.round(ms / HOUR);
    return `${h} ${h === 1 ? "hour" : "hours"}`;
  }
  const d = Math.round(ms / DAY);
  return `${d} ${d === 1 ? "day" : "days"}`;
}

function median(xs: number[]): number | null {
  if (!xs.length) return null;
  const s = [...xs].sort((a, b) => a - b);
  const m = Math.floor(s.length / 2);
  return s.length % 2 ? s[m]! : (s[m - 1]! + s[m]!) / 2;
}

const stateOf = (t: PmsTask): Ticket["state"] => (isDone(t.status) ? "done" : t.status === "New" ? "new" : "working");

/** The client's tickets for one manager's town ("office": the whole company). null when the manager is not here. Pure. */
export function ticketsFrom(world: TicketWorld, work: PmsWork, managerId: string, now: number, history: HistoryMap | "reading" | null = null): TicketsView | null {
  // The office's answer times come from each ticket's history: read (a map), being read, or kept on the tickets.
  const known = history instanceof Map || work.tasks.some((t) => t.firstAnswer !== null || t.doneAt !== null);
  const times: TicketsView["times"] = history === "reading" ? "reading" : known ? "ready" : "missing";
  const stepsOf = (t: PmsTask) => (history instanceof Map ? historyOf(history.get(t.id), t.opened) : { firstAnswer: t.firstAnswer, doneAt: t.doneAt });
  const town = townOf(world, managerId);
  if (!town) return null;
  const mine = new Map(town.buildings.map((b) => [b.id, b]));
  const whole = managerId === "office";
  const end = work.copied ?? now;
  const since = end - TICKET_DAYS * DAY;
  const when = dateFormat({ month: "short", day: "numeric", hour: "numeric", minute: "2-digit", timeZone: world.zone ?? undefined });
  const picked: { t: PmsTask; place: string | null }[] = [];
  for (const t of work.tasks) {
    if (!t.type || !FILED_BY_PEOPLE.has(t.type) || t.opened === null || t.opened < since || t.opened > end) continue;
    const b = t.propertyId ? mine.get(world.pmsBuildings.get(t.propertyId) ?? "") : undefined;
    if (!b && !whole) continue;
    const unit = t.unitId ? world.pmsUnits.get(t.unitId) : null;
    picked.push({ t, place: b ? `${b.address}${unit ? `, Unit ${unit.replace(/^#\s*/, "")}` : ""}` : null });
  }
  const answers: number[] = [];
  const dones: number[] = [];
  let open = 0;
  let unanswered = 0;
  const rows: Ticket[] = picked
    .sort((a, b) => b.t.opened! - a.t.opened!)
    .map(({ t, place }) => {
      const opened = t.opened!;
      const state = stateOf(t);
      const h = stepsOf(t);
      const answer = h.firstAnswer !== null && h.firstAnswer <= end ? h.firstAnswer - opened : null;
      if (answer !== null) answers.push(answer);
      const doneMs = state === "done" && h.doneAt !== null && h.doneAt <= end ? h.doneAt - opened : null;
      if (doneMs !== null) dones.push(doneMs);
      if (state !== "done") {
        open++;
        if (answer === null) unanswered++;
      }
      // Without the history, only the ticket's own age is certain: never "no answer" when the answer is just unknown.
      const wait =
        times !== "ready"
          ? state === "done"
            ? "Done"
            : `Open for ${waitWords(end - opened)}`
          : answer !== null
          ? `Office first wrote after ${waitWords(answer)}`
          : state === "done"
            ? "Done with no note from the office"
            : `No answer from the office in ${waitWords(end - opened)}`;
      return {
        id: t.id,
        name: t.from?.name ?? "Someone",
        from: t.from?.kind ?? "other",
        place,
        asked: t.ask ?? t.title,
        state,
        filed: when(opened),
        at: opened,
        wait,
        doneAfter: doneMs !== null ? `Done after ${waitWords(doneMs)}` : null,
        slow: times !== "ready" ? false : answer !== null ? answer >= DAY : state !== "done",
      };
    });
  const mA = median(answers);
  const mD = median(dones);
  return {
    system: copyOf(work, world.zone, now).system,
    copied: copyOf(work, world.zone, now).copied,
    days: TICKET_DAYS,
    filed: rows.length,
    answered: answers.length,
    medianAnswer: mA === null ? null : waitWords(mA),
    open,
    unanswered: times === "ready" ? unanswered : 0,
    done: dones.length,
    medianDone: mD === null ? null : waitWords(mD),
    list: rows.slice(0, LISTED),
    times,
  };
}

/** The client's tickets, or null when it has no property system copy or it could not be read just now. */
export async function consoleTickets(orgId: string, managerId: string, now = Date.now()): Promise<TicketsView | null> {
  const got = await readBoth(orgId);
  if (!got.ok) return null;
  const link = await consoleLinkOf(orgId);
  return ticketsFrom(got.value.world, got.value.work, managerId, now, link ? pmsHistory(link, got.value.work.copied) : null);
}

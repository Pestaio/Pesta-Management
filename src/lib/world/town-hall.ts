import "server-only";
import { NEED_ORDER, type HallPart, type NeedKind, type TownHallView } from "./model";
import { isConsoleOrg } from "./console/world";
import type { Loaded, OpsSource } from "./source";

// Town Hall, the office in the middle of the board (docs/plan.md, "Town Hall"). Everything comes through the source,
// one part at a time, so a part the data does not have says why and the rest still show. Nothing is counted here
// that the source did not count: this only picks and adds up.

const part = <T, U>(r: PromiseSettledResult<Loaded<T>>, pick: (v: T) => U): HallPart<U> => {
  if (r.status === "rejected") return { ok: false, missing: "This part could not be read just now. Try again in a moment." };
  return r.value.ok ? { ok: true, value: pick(r.value.value) } : { ok: false, missing: r.value.missing };
};

export async function townHall(source: OpsSource, orgId: string, managerId: string): Promise<Loaded<TownHallView>> {
  const managers = await source.managers(orgId);
  if (!managers.ok) return managers;
  const manager = managers.value.find((m) => m.id === managerId);
  if (!manager) return { ok: false, missing: "This property manager is not in the data." };

  const [needs, results, desk, leasing, rent, console] = await Promise.allSettled([
    source.needs(orgId, managerId),
    source.agentResults(orgId, managerId),
    source.frontDesk(orgId, managerId),
    source.leasing(orgId, managerId),
    source.rent(orgId, managerId, { find: null, show: "all", page: 1 }),
    source.consoleStatus(orgId, managerId),
  ]);

  // A client's World from the voice console has no week, showings or rent in World yet: say where they are instead.
  const notHere = <T,>(what: string, r: HallPart<T>): HallPart<T> => (isConsoleOrg(orgId) && !r.ok ? { ok: false, missing: what } : r);
  const perAgent = results.status === "fulfilled" && results.value.ok ? new Map(results.value.value.agents.map((a) => [a.name as string, a])) : null;

  return {
    ok: true,
    value: {
      manager: manager.name,
      needs: part(needs, (items) => {
        const count = new Map<NeedKind, number>();
        for (const n of items) count.set(n.kind, (count.get(n.kind) ?? 0) + 1);
        return { total: items.length, kinds: NEED_ORDER.filter((k) => count.has(k)).map((kind) => ({ kind, count: count.get(kind)! })) };
      }),
      week: notHere("This client's week is in the voice console's numbers below.", part(results, (r) => ({
        span: r.span,
        requests: r.requests,
        answered: r.answered,
        waiting: r.waiting,
        afterHours: r.afterHours,
        afterHoursAnswered: r.afterHoursAnswered,
        medianReplySec: r.medianReplySec,
        workOrders: r.workOrders,
        toursBooked: r.tours.booked,
        emergencies: r.emergencies.count,
      }))),
      team: part(desk, (list) =>
        list.map((a) => {
          const r = perAgent?.get(a.name);
          return { name: a.name, role: a.role, requests: r ? r.requests : null, afterHours: r ? r.afterHours : null };
        }),
      ),
      showings: notHere("Showings are not in the voice console yet.", part(leasing, (l) => ({
        today: l.today.slice(0, 6).map((s) => ({ key: s.key, time: s.time, address: s.address, home: s.home, who: s.agent?.name ?? null, past: s.past })),
        needPerson: l.needs.length,
        leads: l.leads.length,
      }))),
      rent: notHere("Rent is not in the voice console yet.", part(rent, (r) => ({ month: r.month, due: r.due, paid: r.paid, homesOwing: r.homesOwing }))),
      console: part(console, (c) => c),
    },
  };
}

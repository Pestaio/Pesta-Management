import "server-only";
import type { IdTab, Loaded, NewOwner, NewProperty, OpsSource, Saved } from "./source";
import { NEED_ORDER, type BuildingDetail, type NeedItem, type WorldManager, type WorldTown } from "./model";
import { demoDetail, demoNeeds } from "./demo/detail";
import { DEMO_MANAGERS, DEMO_ORG, demoProperty, demoTown, findDemoProperty, managerOf } from "./demo/portfolio";
import { Journal, needOf, toRequestView, type ConsoleEvent } from "./requests/intake";
import { addOwner, addProperty, nextId } from "./demo/store";

// Made-up data for the made-up company Pesta Property Management, until the Operations contract and the 25K demo
// workbook arrive. Same shapes as the real sources, so every screen works now and nothing changes when the data does.
const WRONG_ORG = "This company has no demo data.";

/**
 * What the voice console sent while the app runs. Kept in memory, like everything added on demo data.
 * One per server process: Next bundles the intake route and the card's server function apart, so it lives on globalThis.
 */
const shared = globalThis as typeof globalThis & { __pestaWorldJournal?: Journal };
const journal = (shared.__pestaWorldJournal ??= new Journal());

export class DemoSource implements OpsSource {
  readonly name = "demo" as const;
  readonly notice = "Demo data. Everything here is made up to show how Pesta World works. What you add is kept until the app restarts.";
  readonly canWrite = true;

  async managers(orgId: string): Promise<Loaded<WorldManager[]>> {
    if (orgId !== DEMO_ORG) return { ok: false, missing: WRONG_ORG };
    return { ok: true, value: DEMO_MANAGERS };
  }

  async town(orgId: string, managerId: string): Promise<Loaded<WorldTown>> {
    if (orgId !== DEMO_ORG) return { ok: false, missing: WRONG_ORG };
    const t = demoTown(managerId);
    if (!t) return { ok: false, missing: "This property manager is not in the demo data." };
    // A fresh copy, so screens see what was added since the last read.
    const town = t.town;
    return { ok: true, value: { ...town, districts: town.districts.map((d) => ({ ...d, buildingIds: [...d.buildingIds] })), buildings: [...town.buildings] } };
  }

  async property(orgId: string, propertyId: string): Promise<Loaded<BuildingDetail>> {
    if (orgId !== DEMO_ORG) return { ok: false, missing: WRONG_ORG };
    const p = demoProperty(propertyId);
    if (!p) return { ok: false, missing: "This building is not in the demo data." };
    const zone = demoTown(managerOf(propertyId))?.town.timeZone ?? null;
    const d = demoDetail(p, zone);
    // What the console sent comes first: it is the newest.
    const live = journal.forProperty(propertyId).map((r) => toRequestView(r, zone)).reverse();
    return { ok: true, value: { ...d, requests: [...live, ...(d.requests ?? [])] } };
  }

  async needs(orgId: string, managerId: string): Promise<Loaded<NeedItem[]>> {
    if (orgId !== DEMO_ORG) return { ok: false, missing: WRONG_ORG };
    const t = demoTown(managerId);
    if (!t) return { ok: false, missing: "This property manager is not in the demo data." };
    const zone = t.town.timeZone ?? null;
    const now = Date.now();
    const items: NeedItem[] = [];
    for (const b of t.town.buildings) {
      const p = demoProperty(b.id);
      if (p) items.push(...demoNeeds(p, zone, now));
      for (const r of journal.forProperty(b.id)) {
        const n = needOf(r, { id: b.id, address: b.address }, zone, now);
        if (n) items.push(n);
      }
    }
    // Requests the console sent that match no building: every town shows them, so nobody misses one.
    for (const r of journal.unmatched()) {
      const n = needOf(r, null, zone, now);
      if (n) items.push(n);
    }
    items.sort((a, b) => NEED_ORDER.indexOf(a.kind) - NEED_ORDER.indexOf(b.kind) || b.weight - a.weight);
    return { ok: true, value: items };
  }

  async nextId(orgId: string, tab: IdTab): Promise<string> {
    if (orgId !== DEMO_ORG) throw new Error(WRONG_ORG);
    return nextId(tab);
  }

  async addOwner(orgId: string, input: NewOwner): Promise<Saved<{ id: string }>> {
    if (orgId !== DEMO_ORG) return { ok: false, problem: WRONG_ORG };
    return addOwner(input);
  }

  async addProperty(orgId: string, input: NewProperty): Promise<Saved<{ id: string }>> {
    if (orgId !== DEMO_ORG) return { ok: false, problem: WRONG_ORG };
    return addProperty(input, "Demo user");
  }

  async recordConsoleEvent(orgId: string, event: ConsoleEvent): Promise<Saved<{ matched: boolean; duplicate: boolean }>> {
    if (orgId !== DEMO_ORG) return { ok: false, problem: WRONG_ORG };
    const p = event.property ? findDemoProperty(event.property.address, event.property.zip) : null;
    const { duplicate, record } = journal.add(event, p?.building.id ?? null);
    return { ok: true, value: { matched: record.propertyId !== null, duplicate } };
  }
}

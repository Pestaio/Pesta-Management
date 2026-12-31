// What people add in the app while it runs on demo data. Kept in this server's memory: it is gone when the app
// restarts, and the screens say so. New IDs come from nextId, never from "last row + 1".
import { WINDOW_CODE, type WindowState, type WorldBuilding } from "../model";
import { streetKey } from "../import/build";
import type { IdTab, NewOwner, NewProperty, Saved } from "../source";
import { addedOwner, demoShared, demoTown, unitLabels } from "./portfolio";

const counters = demoShared.counters as Record<IdTab, number>;
const PREFIX: Record<IdTab, string> = { owners: "new-l", properties: "new-p", units: "new-u" };

export function nextId(tab: IdTab): string {
  counters[tab] += 1;
  return `${PREFIX[tab]}${counters[tab]}`;
}

const clean = (s: string) => s.replace(/\s+/g, " ").trim();
const same = (a: string, b: string) => clean(a).toLowerCase() === clean(b).toLowerCase();

export function addOwner(input: NewOwner): Saved<{ id: string }> {
  const t = demoTown(input.managerId);
  if (!t) return { ok: false, problem: "That property manager is not in the demo data." };
  const name = clean(input.name);
  if (t.town.districts.some((d) => same(d.name, name))) return { ok: false, problem: `${name} is already a landlord in this town.` };
  const id = nextId("owners");
  t.town.districts.push({ id, name, buildingIds: [] });
  return { ok: true, value: { id } };
}

export function addProperty(input: NewProperty, by: string, now = Date.now()): Saved<{ id: string }> {
  const t = demoTown(input.managerId);
  if (!t) return { ok: false, problem: "That property manager is not in the demo data." };
  const address = clean(input.address);
  const city = clean(input.city);
  if (t.town.buildings.some((b) => streetKey(b.address) === streetKey(address) && same(b.place.city ?? "", city))) return { ok: false, problem: `${address} in ${city} is already in this town.` };
  // Everything about the building is checked by now, so a new landlord is never left behind without it.
  let ownerId = input.ownerId;
  if (input.newOwner !== undefined) {
    const added = addOwner({ managerId: input.managerId, name: input.newOwner });
    if (!added.ok) return added;
    ownerId = added.value.id;
  }
  const district = t.town.districts.find((d) => d.id === ownerId);
  if (!district) return { ok: false, problem: "Pick a landlord from this town, or add a new one." };

  const id = nextId("properties");
  const labels = unitLabels(input.kind, input.homes);
  // Rented homes are occupied, the rest for rent. Nothing else is known yet, so nothing else is shown.
  const units = labels.map((label, i) => {
    nextId("units");
    const state: WindowState = i < input.rented ? "occupied" : "forRent";
    return { label, state, beds: 0, rent: 0 };
  });
  const building: WorldBuilding = {
    id,
    districtId: district.id,
    kind: input.kind,
    address,
    place: { city, state: input.state, zip: input.zip, lat: null, lng: null },
    windows: units.map((u) => WINDOW_CODE[u.state]).join(""),
    yearBuilt: input.yearBuilt,
  };
  district.buildingIds.push(id);
  t.town.buildings.push(building);
  t.byId.set(id, { building, landlord: district.name, units, added: { at: now, by } });
  addedOwner.set(id, input.managerId);
  return { ok: true, value: { id } };
}

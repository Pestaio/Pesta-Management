// DEMO DATA. Who has a portal in the demo towns. Some landlords, vendors and residents are made up as already signed in,
// so the PM's People with access shows every state; everything the PM taps is kept until the app restarts.
import { countWindows, whose, type AccessChange, type AccessPerson, type AccessState, type PeopleAccess, type PortalKind } from "../model";
import { ago, dateFormat } from "../dates";
import { demoHomes } from "./detail";
import { demoProperty, demoShared, demoTown, managerOf, seeded } from "./portfolio";
import { demoResidents, residentHere, residentHome } from "./resident";
import { areaVendor, TRADE_WORD, VENDOR_TRADES, vendorId, vendorIdParts } from "./team";

const DAY = 86_400_000;
const FOUND_MAX = 12;

const key = (kind: PortalKind, id: string) => `${kind}:${id}`;
const AFTER: Record<AccessChange, AccessState> = { invite: "invited", cancel: "none", off: "off" };

/** The made-up start: about four in ten landlords and three in ten vendors signed in some days ago. */
function seed(kind: PortalKind, id: string, managerId: string, now: number): number | null {
  if (kind === "resident") return demoResidents(managerId, now).some((r) => r.id === id) ? now - Math.floor(5 + seeded(`access:${id}`)() * 60) * DAY : null;
  const r = seeded(`access:${kind}:${id}`);
  return r() < (kind === "landlord" ? 0.42 : 0.3) ? now - Math.floor(2 + r() * 120) * DAY : null;
}

/** What the sign-in links say about people (portal-access.ts), by "portal:id". It outlasts a restart, so it wins. */
export type StoredAccess = Map<string, { state: AccessState; at: number | null }>;
const NONE: StoredAccess = new Map();

/** Where one person stands now, and since when (in words). */
export function demoAccess(kind: PortalKind, id: string, managerId: string, now: number, stored: StoredAccess = NONE): { state: AccessState; since: string | null } {
  const kept = stored.get(key(kind, id));
  if (kept) return { state: kept.state, since: kept.at === null ? null : ago(now - kept.at) };
  const changes = demoShared.access.get(key(kind, id));
  const last = changes?.[changes.length - 1];
  if (last) return { state: AFTER[last.change], since: ago(now - last.at) };
  const joined = seed(kind, id, managerId, now);
  return joined === null ? { state: "none", since: null } : { state: "active", since: ago(now - joined) };
}

/** One person, as People with access shows them, or null when they are not in this manager's town. */
export function demoAccessPerson(kind: PortalKind, id: string, managerId: string, now: number, stored: StoredAccess = NONE): (AccessPerson & { property: { address: string; city: string | null; state: string | null; zip: string | null; unit: string | null } | null }) | null {
  const t = demoTown(managerId);
  if (!t || typeof id !== "string") return null;
  const at = demoAccess(kind, id, managerId, now, stored);
  if (kind === "landlord") {
    const d = t.town.districts.find((x) => x.id === id);
    if (!d) return null;
    const n = t.town.buildings.filter((b) => b.districtId === id).length;
    return { kind, id, name: d.name, about: `${n} ${n === 1 ? "building" : "buildings"}`, ...at, property: null };
  }
  if (kind === "vendor") {
    const parts = vendorIdParts(id);
    const city = parts ? t.town.buildings.map((b) => b.place.city).find((c) => c && vendorId(c, parts.trade) === id) : null;
    if (!parts || !city) return null;
    return { kind, id, name: areaVendor(city, parts.trade)!, about: `${TRADE_WORD[parts.trade]} in ${city}`, ...at, property: null };
  }
  const h = residentHere(id);
  const home = h && h.managerId === managerId ? residentHome(h, now) : null;
  if (!h || !home) return null;
  const b = h.p.building;
  const unit = h.p.units.length === 1 ? null : home.label;
  return {
    kind, id, name: home.resident!, about: [b.address, unit ? `Unit ${unit}` : null, b.place.city].filter(Boolean).join(", "), ...at,
    property: { address: b.address, city: b.place.city, state: b.place.state, zip: b.place.zip, unit },
  };
}

/** People with access for one manager's town. `find` looks for residents by name or street address. */
export function demoPeople(managerId: string, find: string | null, portals: Record<PortalKind, boolean>, now: number, stored: StoredAccess = NONE): PeopleAccess | null {
  const t = demoTown(managerId);
  if (!t) return null;
  const zone = t.town.timeZone ?? null;
  const strip = (x: AccessPerson & { property: unknown }): AccessPerson => ({ kind: x.kind, id: x.id, name: x.name, about: x.about, state: x.state, since: x.since });

  const landlords = [...t.town.districts].sort((a, b) => a.name.localeCompare(b.name)).map((d) => strip(demoAccessPerson("landlord", d.id, managerId, now, stored)!));
  const cities = [...new Set(t.town.buildings.map((b) => b.place.city).filter((c): c is string => !!c))].sort();
  const vendors = cities.flatMap((city) => VENDOR_TRADES.map((trade) => strip(demoAccessPerson("vendor", vendorId(city, trade), managerId, now, stored)!)));

  // Residents: the made-up ones already signed in, and anyone the PM ever gave access to.
  const ids = new Set(demoResidents(managerId, now).map((r) => r.id));
  for (const k of [...demoShared.access.keys(), ...stored.keys()]) if (k.startsWith("resident:") && managerOf(k.slice(9).replace(/-h\d+$/, "")) === managerId) ids.add(k.slice(9));
  const residents = [...ids].map((id) => demoAccessPerson("resident", id, managerId, now, stored)).filter((x) => x !== null).map(strip).sort((a, b) => a.name.localeCompare(b.name));

  let lived = 0;
  for (const b of t.town.buildings) {
    const c = countWindows(b.windows);
    lived += c.occupied + c.movingIn;
  }

  let found: AccessPerson[] | null = null;
  if (find) {
    const q = find.toLowerCase();
    found = [];
    for (const b of t.town.buildings) {
      if (found.length >= FOUND_MAX) break;
      const p = demoProperty(b.id);
      if (!p || p.added) continue;
      const street = b.address.toLowerCase().includes(q);
      for (const home of demoHomes(p, zone, now)) {
        if (found.length >= FOUND_MAX) break;
        if (!home.resident || !(street || home.resident.toLowerCase().includes(q))) continue;
        const one = demoAccessPerson("resident", home.id, managerId, now, stored);
        if (one) found.push(strip(one));
      }
    }
  }

  const day = dateFormat({ month: "short", day: "numeric", hour: "numeric", minute: "2-digit", timeZone: zone ?? "UTC" });
  const changes: { at: number; who: string; what: string }[] = [];
  for (const [k, list] of demoShared.access) {
    const kind = k.slice(0, k.indexOf(":")) as PortalKind;
    for (const c of list) {
      if (c.manager !== managerId) continue;
      const what = c.change === "invite" ? `Gave ${c.name} access to the ${kind} portal.` : c.change === "cancel" ? `Took back the invite for ${c.name}.` : `Turned off ${whose(c.name)} ${kind} portal.`;
      changes.push({ at: c.at, who: c.by, what });
    }
  }
  const log = changes.sort((a, b) => b.at - a.at).slice(0, 30).map((c) => ({ when: day(c.at), who: c.who, what: c.what }));

  return { managerId, manager: t.town.manager.name, portals, landlords, vendors, residents, lived, found, log };
}

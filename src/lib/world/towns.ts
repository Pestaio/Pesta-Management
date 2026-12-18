import type { WorldTown } from "./model";

/**
 * One board stays readable up to about this size. A bigger portfolio is shown as more than one town for the same
 * property manager: Town 1, Town 2 and so on. A landlord is never split between towns, so a landlord with more
 * buildings than the limit gets a town of their own.
 */
export const TOWN_LIMIT = { landlords: 12, buildings: 400 };

export interface TownPart {
  /** 1, 2, 3 ... as people see it. */
  no: number;
  districtIds: string[];
  /** First and last landlord by name, for the town's label. */
  first: string;
  last: string;
  buildings: number;
}

/** Landlords in name order, cut into towns of about the same size, each inside the limit. */
export function splitTown(town: Pick<WorldTown, "districts">, limit = TOWN_LIMIT): TownPart[] {
  const ds = [...town.districts].sort((a, b) => a.name.localeCompare(b.name) || a.id.localeCompare(b.id));
  const total = ds.reduce((n, d) => n + d.buildingIds.length, 0);
  const count = Math.max(1, Math.ceil(ds.length / limit.landlords), Math.ceil(total / limit.buildings));
  const target = total / count;
  const parts: TownPart[] = [];
  let done = 0;
  for (const d of ds) {
    const n = d.buildingIds.length;
    const cur = parts[parts.length - 1];
    const full =
      !cur ||
      cur.districtIds.length >= limit.landlords ||
      cur.buildings + n > limit.buildings ||
      // Even out the towns: move on once this one holds its share, if there are towns still to fill.
      (parts.length < count && done + n / 2 > target * parts.length);
    if (full && !(cur && cur.districtIds.length === 0)) {
      parts.push({ no: parts.length + 1, districtIds: [], first: d.name, last: d.name, buildings: 0 });
    }
    const p = parts[parts.length - 1];
    p.districtIds.push(d.id);
    p.last = d.name;
    p.buildings += n;
    done += n;
  }
  return parts.length ? parts : [{ no: 1, districtIds: [], first: "", last: "", buildings: 0 }];
}

/** Which town to show: the one asked for, or the one holding the landlord or building in the address, or the first. */
export function pickPart(parts: TownPart[], town: Pick<WorldTown, "districts">, want: { t?: string; landlord?: string; b?: string }): TownPart {
  const n = Number(want.t);
  if (Number.isInteger(n) && n >= 1 && n <= parts.length) return parts[n - 1];
  const landlord = want.landlord ?? town.districts.find((d) => want.b !== undefined && d.buildingIds.includes(want.b))?.id;
  return (landlord && parts.find((p) => p.districtIds.includes(landlord))) || parts[0];
}

/** Just that town's landlords and buildings. */
export function townOf(town: WorldTown, part: TownPart): WorldTown {
  const ids = new Set(part.districtIds);
  const districts = town.districts.filter((d) => ids.has(d.id));
  const keep = new Set(districts.flatMap((d) => d.buildingIds));
  return { ...town, districts, buildings: town.buildings.filter((b) => keep.has(b.id)) };
}

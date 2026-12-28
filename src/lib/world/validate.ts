// Checks on what people type before anything is saved. Plain words back, one problem at a time.
import type { AfterLive, PropertyKind } from "./model";

export const STATES: Record<string, string> = {
  AL: "Alabama", AK: "Alaska", AZ: "Arizona", AR: "Arkansas", CA: "California", CO: "Colorado", CT: "Connecticut", DE: "Delaware",
  DC: "District of Columbia", FL: "Florida", GA: "Georgia", HI: "Hawaii", ID: "Idaho", IL: "Illinois", IN: "Indiana", IA: "Iowa",
  KS: "Kansas", KY: "Kentucky", LA: "Louisiana", ME: "Maine", MD: "Maryland", MA: "Massachusetts", MI: "Michigan", MN: "Minnesota",
  MS: "Mississippi", MO: "Missouri", MT: "Montana", NE: "Nebraska", NV: "Nevada", NH: "New Hampshire", NJ: "New Jersey", NM: "New Mexico",
  NY: "New York", NC: "North Carolina", ND: "North Dakota", OH: "Ohio", OK: "Oklahoma", OR: "Oregon", PA: "Pennsylvania", RI: "Rhode Island",
  SC: "South Carolina", SD: "South Dakota", TN: "Tennessee", TX: "Texas", UT: "Utah", VT: "Vermont", VA: "Virginia", WA: "Washington",
  WV: "West Virginia", WI: "Wisconsin", WY: "Wyoming",
};

/** How many homes each kind can have. */
export const HOMES_RANGE: Record<PropertyKind, [number, number]> = {
  singleFamily: [1, 1],
  smallMultifamily: [2, 4],
  townhomes: [2, 60],
  multifamily: [5, 2000],
};

export interface BuildingForm {
  address: string;
  city: string;
  state: string;
  zip: string;
  kind: string;
  homes: number;
  rented: number;
  yearBuilt: number | null;
}

export type Checked<T> = { ok: true; value: T } | { ok: false; problem: string; field: string };

const text = (v: unknown) => (typeof v === "string" ? v.replace(/\s+/g, " ").trim() : "");
const whole = (v: unknown) => (typeof v === "number" && Number.isInteger(v) ? v : NaN);

export function checkLandlordName(v: unknown): Checked<string> {
  const name = text(v);
  if (name.length < 2) return { ok: false, problem: "Type the landlord's name.", field: "name" };
  if (name.length > 80) return { ok: false, problem: "Keep the landlord's name under 80 letters.", field: "name" };
  return { ok: true, value: name };
}

export function checkBuilding(v: Partial<Record<keyof BuildingForm, unknown>>, thisYear = new Date().getFullYear()): Checked<BuildingForm & { kind: PropertyKind }> {
  const address = text(v.address);
  if (address.length < 4 || !/\d/.test(address)) return { ok: false, problem: "Type the street address with its number, like 120 Main St.", field: "address" };
  if (address.length > 120) return { ok: false, problem: "That street address is too long.", field: "address" };
  const city = text(v.city);
  if (city.length < 2 || city.length > 60) return { ok: false, problem: "Type the city.", field: "city" };
  const state = text(v.state).toUpperCase();
  if (!STATES[state]) return { ok: false, problem: "Pick the state.", field: "state" };
  const zip = text(v.zip);
  if (!/^\d{5}$/.test(zip)) return { ok: false, problem: "The ZIP code is five numbers.", field: "zip" };
  const kind = text(v.kind) as PropertyKind;
  const range = HOMES_RANGE[kind];
  if (!range) return { ok: false, problem: "Pick what kind of building it is.", field: "kind" };
  const homes = whole(v.homes);
  if (!(homes >= range[0] && homes <= range[1])) return { ok: false, problem: range[0] === range[1] ? "A single family home has one home." : `This kind of building has ${range[0]} to ${range[1].toLocaleString("en-US")} homes.`, field: "homes" };
  const rented = whole(v.rented);
  if (!(rented >= 0 && rented <= homes)) return { ok: false, problem: `Rented homes can be 0 to ${homes}.`, field: "rented" };
  let yearBuilt: number | null = null;
  if (v.yearBuilt !== null && v.yearBuilt !== undefined && v.yearBuilt !== "") {
    yearBuilt = whole(v.yearBuilt);
    if (!(yearBuilt >= 1800 && yearBuilt <= thisYear + 2)) return { ok: false, problem: `The year built is between 1800 and ${thisYear + 2}, or leave it empty.`, field: "yearBuilt" };
  }
  return { ok: true, value: { address, city, state, zip, kind, homes, rented, yearBuilt } };
}

/**
 * What a resident writes in their portal. World never keeps a card, bank or Social Security number, a password or a
 * door or gate code, so text that looks like one is sent back before anything is stored.
 */
export function checkAskText(v: unknown): Checked<string> {
  const t = text(v);
  if (t.length < 3) return { ok: false, problem: "Tell us what is going on, in a few words.", field: "text" };
  if (t.length > 600) return { ok: false, problem: "That is a lot to read. Keep it under 600 letters, and the agents will ask for more.", field: "text" };
  if (/\d{9,}/.test(t.replace(/[\s.-]/g, "")) || /\b\d{3}-\d{2}-\d{4}\b/.test(t))
    return { ok: false, problem: "That looks like a card, bank or Social Security number. Please take it out. The team never needs it here.", field: "text" };
  if (/\b(password|passcode|pass code|pin|code|combo|combination|lockbox)\b\W{0,12}(is\W{0,4})?[A-Za-z]*\d{3,}/i.test(t))
    return { ok: false, problem: "Please take out the password or code. Never send a door code, gate code or password here.", field: "text" };
  return { ok: true, value: t };
}

/**
 * A tap on "It still needs doing" after a live chat or call: the agent's first name as the portal showed it (letters,
 * a space, an apostrophe or a hyphen, up to 40) and chat or call. null for anything else.
 */
export function afterLiveOf(v: unknown): AfterLive | null {
  if (!v || typeof v !== "object") return null;
  const { agent, how } = v as Record<string, unknown>;
  if (how !== "chat" && how !== "call") return null;
  if (typeof agent !== "string" || !/^[A-Za-z][A-Za-z '-]{0,39}$/.test(agent.trim())) return null;
  return { agent: agent.trim(), how };
}

// Pure, and safe in the browser.
//
// Who gets the emergency call (docs/competitors.md, console ask 38): a short list in plain words, in place of settings
// like "Escalation i.e. Sequential Ring". Mike, the maintenance agent, calls the first person; if nobody answers in a
// few minutes, the next one; after the last, he starts again from the top. World only keeps the list: the voice console
// reads it and does the calling. World never places a call.

export const MOST_PEOPLE = 5;
export const NAME_MAX = 60;
export const WAIT_CHOICES = [2, 3, 5] as const;
export type WaitMin = (typeof WAIT_CHOICES)[number];
export type OnCallWhen = "always" | "closed";
export const WHEN_CHOICES: OnCallWhen[] = ["always", "closed"];
export const WHEN_WORDS: Record<OnCallWhen, string> = { always: "Day and night", closed: "Only when the office is closed" };

export interface OnCallPerson {
  name: string;
  /** Ten digits, a US number: "5551234567". */
  phone: string;
}

export interface OnCallList {
  /** In the order Mike calls them. */
  people: OnCallPerson[];
  /** Minutes Mike waits for an answer before calling the next person. */
  waitMin: WaitMin;
  when: OnCallWhen;
}

/** The list as the office sees it: what is saved, and who saved it when. */
export interface OnCallView {
  list: OnCallList | null;
  saved: { at: string; by: string } | null;
  /** The maintenance agent's name, as callers hear it. */
  agent: string;
  /**
   * A real client's World: who the voice console rings for an emergency today, from its own settings, read only. A
   * client changes it in the console. backups: false while the console shares only its first person.
   */
  inConsole?: { people: OnCallPerson[]; backups: boolean };
}

export const NEW_LIST: OnCallList = { people: [], waitMin: 3, when: "always" };

/** Ten digits from what someone typed: "(555) 123-4567", "555.123.4567", "+1 555 123 4567". null when it is not one. */
export function phoneDigits(typed: string): string | null {
  if (typeof typed !== "string" || typed.length > 40) return null;
  if (/[^\d\s().+-]/.test(typed)) return null;
  let d = typed.replace(/\D/g, "");
  if (d.length === 11 && d.startsWith("1")) d = d.slice(1);
  // A US number: the area code and the exchange never start with 0 or 1.
  return /^[2-9]\d{2}[2-9]\d{6}$/.test(d) ? d : null;
}

/** "(555) 123-4567". */
export function showPhone(d: string): string {
  return /^\d{10}$/.test(d) ? `(${d.slice(0, 3)}) ${d.slice(3, 6)}-${d.slice(6)}` : d;
}

/** Ten digits from a US number as the console keeps it ("+15551234567"). null when it is not one. */
export function usDigits(v: unknown): string | null {
  if (typeof v !== "string") return null;
  const d = v.replace(/\D/g, "");
  const ten = d.length === 11 && d.startsWith("1") ? d.slice(1) : d;
  return /^[2-9]\d{9}$/.test(ten) ? ten : null;
}

/** "tel:+15551234567", for a link the office taps to check the number. */
export function telLink(d: string): string {
  return `tel:+1${d}`;
}

export type Checked<T> = { ok: true; value: T } | { ok: false; problem: string };

/** A person, or what to fix, in plain words. */
export function checkPerson(name: unknown, phone: unknown): Checked<OnCallPerson> {
  const n = typeof name === "string" ? name.replace(/\s+/g, " ").trim() : "";
  if (!n) return { ok: false, problem: "Write the person's name." };
  if (n.length > NAME_MAX) return { ok: false, problem: `Keep the name under ${NAME_MAX} letters.` };
  const d = typeof phone === "string" ? phoneDigits(phone) : null;
  if (!d) return { ok: false, problem: "Write a US phone number with its area code, like (555) 123-4567." };
  return { ok: true, value: { name: n, phone: d } };
}

/** The whole list, checked before it is saved. Anything sent from a browser goes through here. */
export function checkOnCall(v: unknown): Checked<OnCallList> {
  if (!v || typeof v !== "object") return { ok: false, problem: "Add at least one person." };
  const o = v as Record<string, unknown>;
  if (!Array.isArray(o.people) || o.people.length === 0) return { ok: false, problem: "Add at least one person." };
  if (o.people.length > MOST_PEOPLE) return { ok: false, problem: `Keep it to ${MOST_PEOPLE} people at most.` };
  const people: OnCallPerson[] = [];
  for (const p of o.people) {
    const c = checkPerson((p as OnCallPerson)?.name, (p as OnCallPerson)?.phone);
    if (!c.ok) return c;
    if (people.some((x) => x.phone === c.value.phone)) return { ok: false, problem: `${showPhone(c.value.phone)} is on the list twice.` };
    people.push(c.value);
  }
  const waitMin = WAIT_CHOICES.find((w) => w === o.waitMin);
  if (!waitMin) return { ok: false, problem: "Pick how long Mike waits for an answer." };
  const when = WHEN_CHOICES.find((w) => w === o.when);
  if (!when) return { ok: false, problem: "Pick when the list is used." };
  return { ok: true, value: { people, waitMin, when } };
}

/** What the agent does, step by step, in plain words. */
export function onCallSteps(list: OnCallList, agent: string): string[] {
  if (list.people.length === 0) return [];
  const wait = `${list.waitMin} minutes`;
  const steps = list.people.map((p, i) =>
    i === 0 ? `${agent} calls ${p.name} first.` : `No answer in ${wait}? ${agent} calls ${p.name}.`,
  );
  steps.push(list.people.length === 1 ? `No answer in ${wait}? ${agent} calls ${list.people[0].name} again.` : `Still nobody? ${agent} starts again from the top.`);
  return steps;
}

/** Turn the saved text back into a list. A value World cannot read counts as no list. */
export function readOnCall(text: string): OnCallList | null {
  try {
    const c = checkOnCall(JSON.parse(text));
    return c.ok ? c.value : null;
  } catch {
    return null;
  }
}

/** The list as the voice console reads it (console ask 38): the outbox and GET /world/api/console/on-call. */
export function onCallWire(list: OnCallList) {
  return {
    call_in_order: list.people.map((p) => ({ name: p.name, phone: `+1${p.phone}` })),
    wait_minutes: list.waitMin,
    when: list.when === "always" ? "always" : "office_closed",
    after_last: "start_again",
  } as const;
}

import "server-only";

/**
 * Live talk with the agents. Joy, Sarah and Mike live in the Pesta voice console; World only opens the console's
 * own website conversation (its /embed page, the same one a client puts on their website) and shows the number to
 * call. World itself never places a call, sends a text or hears the conversation. The console answers, logs the
 * conversation and sends the request to World's intake like any other.
 *
 * Settings, on the server only (render.yaml, docs/deploy.md):
 *   PESTA_CONSOLE_URL            the console's address, e.g. https://app.pesta.io
 *   PESTA_AGENT_JOY_KEY          Joy's website key: the data-bot value of the snippet on Joy's Website page
 *   PESTA_AGENT_JOY_PHONE        the number residents can call to reach Joy
 *   (the same two for SARAH and MIKE)
 * A website key is public by design (it sits in a client's web page), but it still lives here and not in git.
 */

export type AgentName = "Joy" | "Sarah" | "Mike";

export interface LiveAgent {
  /** The agent's own name, as the console has it (Joy, Sarah and Mike for most clients). */
  name: string;
  /** What they help with, in the resident's words. */
  helps: string;
  /** Talk by voice in the page: the console's live conversation page for this agent. null when it is not connected yet. */
  talkUrl: string | null;
  /** Chat by typing in the page, answered at once: the same page in its typing mode (console ask 21). null until the console offers it. */
  chatUrl: string | null;
  /** An sms: link that texts the agent from the resident's own phone, only when the console says the agent answers texts. */
  sms: string | null;
  /** The number as people read it, and as a tel: link. null when it is not set. */
  phone: string | null;
  tel: string | null;
  urgent: boolean;
}

const AGENTS: { name: AgentName; env: string; helps: string; urgent: boolean }[] = [
  { name: "Joy", env: "JOY", helps: "Questions, pets, pool and amenities", urgent: false },
  { name: "Sarah", env: "SARAH", helps: "Rent, your lease, renewing and new homes", urgent: false },
  { name: "Mike", env: "MIKE", helps: "Repairs, lockouts and emergencies", urgent: true },
];

/** The console's origin, if it is a safe address: https, or http on this machine for testing. */
export function consoleOrigin(raw: string | undefined): string | null {
  if (!raw) return null;
  try {
    const u = new URL(raw.trim());
    const local = u.hostname === "localhost" || u.hostname === "127.0.0.1";
    if (u.protocol !== "https:" && !(local && u.protocol === "http:")) return null;
    if (u.username || u.password) return null;
    return u.origin;
  } catch {
    return null;
  }
}

/** A website key as the console signs it: letters, digits and . _ - only. Anything else is ignored. */
export function websiteKey(raw: string | undefined): string | null {
  const k = raw?.trim() ?? "";
  return /^[A-Za-z0-9._-]{8,400}$/.test(k) ? k : null;
}

/** A phone number people can read and a tel: link that dials it. Letters or anything odd and it is ignored. */
export function phoneOf(raw: string | undefined): { phone: string; tel: string } | null {
  const p = raw?.trim() ?? "";
  if (!/^\+?[0-9 ().-]{7,25}$/.test(p)) return null;
  const digits = p.replace(/[^0-9+]/g, "");
  if (digits.replace(/\D/g, "").length < 7) return null;
  return { phone: p, tel: `tel:${digits}` };
}

export function liveAgents(env: Record<string, string | undefined> = process.env): LiveAgent[] {
  const origin = consoleOrigin(env.PESTA_CONSOLE_URL);
  return AGENTS.map((a) => {
    const key = websiteKey(env[`PESTA_AGENT_${a.env}_KEY`]);
    const p = phoneOf(env[`PESTA_AGENT_${a.env}_PHONE`]);
    return {
      name: a.name,
      helps: a.helps,
      urgent: a.urgent,
      talkUrl: origin && key ? `${origin}/embed/${encodeURIComponent(key)}` : null,
      chatUrl: null,
      sms: null,
      phone: p?.phone ?? null,
      tel: p?.tel ?? null,
    };
  });
}

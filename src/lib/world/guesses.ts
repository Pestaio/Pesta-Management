// Wrong passwords, counted per address, so nobody can try password after password. Kept in memory: a restart forgets
// them, which only gives a guesser a fresh few tries. Pure apart from the shared map.

export const MAX_WRONG = 5;
export const WINDOW_MS = 15 * 60_000;
const MAX_KEPT = 10_000;

type Tries = { count: number; first: number };
const shared = globalThis as typeof globalThis & { __pestaWorldGuesses?: Map<string, Tries> };
const tries: Map<string, Tries> = (shared.__pestaWorldGuesses ??= new Map());

/** The minutes left before this address may try again, or 0 when it may try now. */
export function waitMinutes(who: string, now = Date.now()): number {
  const t = tries.get(who);
  if (!t || now - t.first >= WINDOW_MS) return 0;
  return t.count >= MAX_WRONG ? Math.max(1, Math.ceil((t.first + WINDOW_MS - now) / 60_000)) : 0;
}

export function wrongTry(who: string, now = Date.now()): void {
  const t = tries.get(who);
  if (!t || now - t.first >= WINDOW_MS) tries.set(who, { count: 1, first: now });
  else t.count += 1;
  if (tries.size > MAX_KEPT) for (const [k, v] of tries) if (now - v.first >= WINDOW_MS) tries.delete(k);
}

export function rightTry(who: string): void {
  tries.delete(who);
}

/** The address a request came from. Cloudflare, in front of Render, writes its own header over anything the sender put
 *  there, so that one is believed first: the forwarded list can begin with an address the sender made up. */
export function addressOf(forwarded: string | null, real: string | null, cloudflare: string | null = null): string {
  if (cloudflare?.trim()) return cloudflare.trim().slice(0, 100);
  const first = forwarded?.split(",")[0]?.trim();
  return (first || real?.trim() || "unknown").slice(0, 100);
}

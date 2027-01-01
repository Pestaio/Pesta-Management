import "server-only";
import { copyStore, type CopyPart } from "./copy-store";
import { callConsoleTool, NOT_READ, type ConsoleLink } from "./mcp";

// The copy changes only when Pesta copies a client's property system again. So World asks the console for the copy's
// day at most every ten minutes, and reads it all again only when it is newer. Once there is a copy to show, no page
// waits for a newer one: the last one shows at once, and the newer one takes its place when it has been read.

const CHECK_MS = 10 * 60_000;
/** With nothing to show, a read that failed is tried again after this long, not at every page. */
const RETRY_MS = 30_000;

interface Kept<T> {
  /** When the console last said this is the newest copy. 0: not asked since the restart. */
  checked: number;
  copied: number | null;
  value: T | null;
}

export type Stored = Record<string, unknown>;

/** What the console says of a client's copy: how many records of each kind, and when it was last copied. */
export interface CopyState {
  stored: Stored;
  copied: number | null;
}

const obj = (v: unknown): Record<string, unknown> | null => (v && typeof v === "object" && !Array.isArray(v) ? (v as Record<string, unknown>) : null);
const time = (v: unknown) => {
  const t = typeof v === "string" ? Date.parse(v) : NaN;
  return Number.isFinite(t) ? t : null;
};

export async function copyState(link: ConsoleLink): Promise<CopyState | typeof NOT_READ> {
  const status = await callConsoleTool<Record<string, unknown>>(link, "mirror_pms_status");
  if (!status.ok) return NOT_READ;
  return { stored: obj(status.value?.stored) ?? {}, copied: time(status.value?.updated_at) ?? time(obj(status.value?.state)?.finishedAt) };
}

export const clientKey = (link: ConsoleLink) => `${link.url} ${link.org ?? ""}`;

/** One part of every client's copy: in memory, and in World's database for the next restart. */
export class CopyKeeper<T> {
  private readonly kept = new Map<string, Kept<T>>();
  private readonly going = new Map<string, Promise<T | null | typeof NOT_READ>>();
  private readonly failed = new Map<string, number>();

  constructor(
    private readonly part: CopyPart,
    /** Reads the whole part. null: the console keeps no copy of it. */
    private readonly readAll: (link: ConsoleLink, state: CopyState) => Promise<T | null | typeof NOT_READ>,
    /** True when what the database gave has the right shape. */
    private readonly fits: (v: unknown) => v is T,
  ) {}

  /** null when the console keeps no copy, NOT_READ when it could not be read just now and nothing was read before. */
  async get(link: ConsoleLink, now = Date.now()): Promise<T | null | typeof NOT_READ> {
    const key = clientKey(link);
    const hit = this.kept.get(key);
    if (hit && now - hit.checked < CHECK_MS) return hit.value;
    if (hit?.value) {
      void this.check(link, now);
      return hit.value;
    }
    if (!hit && !this.going.has(key)) {
      if (now - (this.failed.get(key) ?? -Infinity) < RETRY_MS) return NOT_READ;
      const first = (async () => {
        const saved = await copyStore()?.read(link.url, link.org ?? "", this.part);
        if (!saved || !this.fits(saved.value)) return this.ask(link, now);
        this.kept.set(key, { checked: 0, copied: saved.copied, value: saved.value });
        return saved.value;
      })().finally(() => this.going.delete(key));
      this.going.set(key, first);
      const value = await first;
      if (this.kept.get(key)?.checked === 0) void this.check(link, now);
      return value;
    }
    return this.check(link, now);
  }

  /** Forgets everything in memory, as a restart does. */
  forget() {
    this.kept.clear();
    this.going.clear();
    this.failed.clear();
  }

  private check(link: ConsoleLink, now: number): Promise<T | null | typeof NOT_READ> {
    const key = clientKey(link);
    const going = this.going.get(key);
    if (going) return going;
    const read = this.ask(link, now).finally(() => this.going.delete(key));
    this.going.set(key, read);
    return read;
  }

  /** Asks the console for the copy's day, and reads the part when it is newer. A read that failed changes nothing. */
  private async ask(link: ConsoleLink, now: number): Promise<T | null | typeof NOT_READ> {
    const key = clientKey(link);
    const client = link.org ?? "";
    const hit = this.kept.get(key);
    const stay = () => {
      if (hit) return hit.value;
      this.failed.set(key, now);
      return NOT_READ;
    };
    try {
      const state = await copyState(link);
      if (state === NOT_READ) return stay();
      if (hit?.value && state.copied !== null && hit.copied === state.copied) {
        this.kept.set(key, { ...hit, checked: now });
        void copyStore()?.used(link.url, client);
        return hit.value;
      }
      const value = await this.readAll(link, state);
      if (value === NOT_READ) return stay();
      this.kept.set(key, { checked: now, copied: state.copied, value });
      this.failed.delete(key);
      if (value === null) void copyStore()?.drop(link.url, client, this.part);
      else if (state.copied !== null) void copyStore()?.save(link.url, client, this.part, state.copied, value);
      return value;
    } catch {
      return stay();
    }
  }
}

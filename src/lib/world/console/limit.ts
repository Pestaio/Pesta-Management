// Fair use of the voice console. World reads it for thousands of client companies at once, so one busy company (an
// office reloading its pages all day) must never slow the console down for everyone else. Each company gets a few
// reads at a time and a steady number a minute; the whole server gets a ceiling too. A read over its company's share
// waits its turn for a moment, then gives up with a plain sentence: the page shows that, never made-up numbers.

export interface LimitRules {
  /** Reads one company may have going at once. */
  perClient: number;
  /** Reads the whole server may have going at once. */
  everyone: number;
  /** Reads one company may make in a quick burst... */
  burst: number;
  /** ...and then a minute, on average. */
  perMinute: number;
  /** How long a read waits for a free place before it gives up. */
  maxWaitMs: number;
}

export const LIMITS: LimitRules = { perClient: 4, everyone: 24, burst: 30, perMinute: 90, maxWaitMs: 8_000 };
const MAX_KEPT = 20_000;

// Symbol.for: the one limiter is shared by every kind of page in the built app (see NOT_READ in mcp.ts).
export const BUSY: unique symbol = Symbol.for("pesta.world.busy");

export class Limiter {
  private readonly buckets = new Map<string, { n: number; at: number }>();
  private readonly active = new Map<string, number>();
  private all = 0;
  private waiting: (() => void)[] = [];

  constructor(
    private readonly rules: LimitRules = LIMITS,
    private readonly clock: () => number = Date.now,
  ) {}

  /** Take one read from this company's share of the minute. False when it is used up. */
  private take(client: string): boolean {
    const now = this.clock();
    const b = this.buckets.get(client) ?? { n: this.rules.burst, at: now };
    b.n = Math.min(this.rules.burst, b.n + ((now - b.at) * this.rules.perMinute) / 60_000);
    b.at = now;
    if (b.n < 1) {
      this.buckets.set(client, b);
      return false;
    }
    b.n -= 1;
    this.buckets.set(client, b);
    if (this.buckets.size > MAX_KEPT) {
      // Forget companies that have their whole share back: they start full again anyway.
      for (const [k, v] of this.buckets) if (v.n + ((now - v.at) * this.rules.perMinute) / 60_000 >= this.rules.burst) this.buckets.delete(k);
    }
    return true;
  }

  private free(client: string): boolean {
    return this.all < this.rules.everyone && (this.active.get(client) ?? 0) < this.rules.perClient;
  }

  /** Run one read for this company, or BUSY when its share is used up or no place freed up in time. */
  async run<T>(client: string, read: () => Promise<T>): Promise<T | typeof BUSY> {
    if (!this.take(client)) return BUSY;
    const until = this.clock() + this.rules.maxWaitMs;
    while (!this.free(client)) {
      const left = until - this.clock();
      if (left <= 0) return BUSY;
      await new Promise<void>((done) => {
        const timer = setTimeout(() => {
          this.waiting = this.waiting.filter((w) => w !== wake);
          done();
        }, left);
        const wake = () => {
          clearTimeout(timer);
          done();
        };
        this.waiting.push(wake);
      });
    }
    this.all++;
    this.active.set(client, (this.active.get(client) ?? 0) + 1);
    try {
      return await read();
    } finally {
      this.all--;
      const n = (this.active.get(client) ?? 1) - 1;
      if (n > 0) this.active.set(client, n);
      else this.active.delete(client);
      // Everyone waiting looks again; those still over their share go back to waiting.
      const woken = this.waiting;
      this.waiting = [];
      for (const w of woken) w();
    }
  }
}

const shared = globalThis as typeof globalThis & { __pestaWorldConsoleLimit?: Limiter };

/** The one limiter for the whole server. */
export function consoleLimiter(): Limiter {
  return (shared.__pestaWorldConsoleLimit ??= new Limiter());
}

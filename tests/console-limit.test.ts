import { describe, expect, it } from "vitest";
import { BUSY, Limiter } from "@/lib/world/console/limit";

// Fair use of the voice console across thousands of companies (src/lib/world/console/limit.ts).

const later = () => {
  let done!: () => void;
  const p = new Promise<string>((r) => (done = () => r("read")));
  return { p, done };
};

describe("console reads take turns", () => {
  it("gives each company a burst, then a steady share a minute, without touching the others", async () => {
    let now = 0;
    const l = new Limiter({ perClient: 10, everyone: 100, burst: 3, perMinute: 60, maxWaitMs: 0 }, () => now);
    const read = async () => "read";
    expect(await Promise.all([1, 2, 3].map(() => l.run("busy-co", read)))).toEqual(["read", "read", "read"]);
    expect(await l.run("busy-co", read)).toBe(BUSY);
    // Another company is not slowed down at all.
    expect(await l.run("quiet-co", read)).toBe("read");
    now += 1000; // one more a second comes back
    expect(await l.run("busy-co", read)).toBe("read");
    expect(await l.run("busy-co", read)).toBe(BUSY);
  });

  it("lets a company have only a few reads going at once; the next waits its turn", async () => {
    const l = new Limiter({ perClient: 2, everyone: 100, burst: 100, perMinute: 6000, maxWaitMs: 5_000 });
    const a = later();
    const b = later();
    const first = l.run("co", () => a.p);
    const second = l.run("co", () => b.p);
    let thirdRan = false;
    const third = l.run("co", async () => {
      thirdRan = true;
      return "third";
    });
    // Another company still gets in at once.
    expect(await l.run("other", async () => "other")).toBe("other");
    await new Promise((r) => setTimeout(r, 10));
    expect(thirdRan).toBe(false);
    a.done();
    expect(await first).toBe("read");
    expect(await third).toBe("third");
    b.done();
    expect(await second).toBe("read");
  });

  it("gives up after waiting too long, with no read made", async () => {
    const l = new Limiter({ perClient: 1, everyone: 100, burst: 100, perMinute: 6000, maxWaitMs: 30 });
    const a = later();
    const first = l.run("co", () => a.p);
    let ran = false;
    expect(
      await l.run("co", async () => {
        ran = true;
        return "x";
      }),
    ).toBe(BUSY);
    expect(ran).toBe(false);
    a.done();
    expect(await first).toBe("read");
  });

  it("frees its place even when a read fails", async () => {
    const l = new Limiter({ perClient: 1, everyone: 1, burst: 100, perMinute: 6000, maxWaitMs: 1000 });
    await expect(l.run("co", async () => Promise.reject(new Error("boom")))).rejects.toThrow("boom");
    expect(await l.run("co", async () => "ok")).toBe("ok");
  });
});

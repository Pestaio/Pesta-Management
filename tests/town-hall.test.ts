import { afterEach, describe, expect, it, vi } from "vitest";
import { DemoSource } from "@/lib/world/demo-source";
import { townHall } from "@/lib/world/town-hall";
import { consoleAnswer } from "./support/console-answer";

const src = new DemoSource();

afterEach(() => {
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});

describe("Town Hall", () => {
  it("adds up only what the office pages already count", async () => {
    const managers = await src.managers("demo-org");
    if (!managers.ok) throw new Error(managers.missing);
    const pm = managers.value[0].id;
    const hall = await townHall(src, "demo-org", pm);
    if (!hall.ok) throw new Error(hall.missing);
    const v = hall.value;
    expect(v.manager).toBe(managers.value[0].name);

    const needs = await src.needs("demo-org", pm);
    if (!needs.ok || !v.needs.ok) throw new Error("needs");
    expect(v.needs.value.total).toBe(needs.value.length);
    expect(v.needs.value.kinds.reduce((a, k) => a + k.count, 0)).toBe(needs.value.length);

    const results = await src.agentResults("demo-org", pm);
    if (!results.ok || !v.week.ok || !v.team.ok) throw new Error("week");
    expect(v.week.value.afterHours).toBe(results.value.afterHours);
    expect(v.week.value.afterHoursAnswered).toBe(results.value.afterHoursAnswered);
    expect(v.team.value.map((a) => a.name)).toEqual(results.value.agents.map((a) => a.name));
    expect(v.team.value.every((a) => a.requests !== null)).toBe(true);

    const rent = await src.rent("demo-org", pm, { find: null, show: "all", page: 1 });
    if (!rent.ok || !v.rent.ok) throw new Error("rent");
    expect(v.rent.value).toEqual({ month: rent.value.month, due: rent.value.due, paid: rent.value.paid, homesOwing: rent.value.homesOwing });

    const leasing = await src.leasing("demo-org", pm);
    if (!leasing.ok || !v.showings.ok) throw new Error("leasing");
    expect(v.showings.value.needPerson).toBe(leasing.value.needs.length);
    expect(v.showings.value.today.length).toBe(Math.min(6, leasing.value.today.length));
  });

  it("refuses a manager or company that is not there", async () => {
    expect((await townHall(src, "demo-org", "nobody")).ok).toBe(false);
    expect((await townHall(src, "other-org", "nobody")).ok).toBe(false);
  });

  it("for a client's World, reads the console and says what the console does not have", async () => {
    // Made-up settings and a made-up client only.
    vi.stubEnv("PESTA_WORLD_PASSWORD", "correct horse battery");
    vi.stubEnv("PESTA_CONSOLE_URL", "https://console.example.com");
    vi.stubEnv("PESTA_CONSOLE_MCP_KEY", "pk_staff_test-abcdefghijkl");
    vi.stubEnv("PESTA_CONSOLE_CLIENTS", "elm-homes");
    const asked: Record<string, unknown>[] = [];
    const TOOLS: Record<string, unknown> = {
      get_client: { name: "Elm Homes", office_hours: "Mon-Fri 09:00-17:00 America/Chicago", properties: ["5 Elm St, Austin, TX 78701"] },
      list_agents: [{ name: "Joy", job: "Reception", status: "live" }, { name: "Sarah", job: "Leasing", status: "paused" }, { name: "Mike", job: "After hours", status: "draft" }],
      list_calls: [{ id: "e1", at: new Date(Date.now() - 3_600_000).toISOString(), agent: "Joy", summary: "Pipe burst under the sink", urgent: true, property: "5 Elm St" }, { id: "e2", at: new Date(Date.now() - 7_200_000).toISOString(), agent: "Mike", summary: "Asked when the office opens", outcome: "resolved", filed_as: "resolved", property: "5 Elm St" }],
      call_stats: { calls: 41, minutes: 96, messages_waiting: 2, by_outcome: { resolved: 30, work_order: 6, spam: 5 } },
    };
    vi.stubGlobal("fetch", vi.fn(async (_: unknown, init?: RequestInit) => {
      const body = JSON.parse(String(init?.body));
      expect(body.params.arguments.org).toBe("elm-homes");
      if (body.params.name === "list_calls" && body.params.arguments.since) asked.push(body.params.arguments);
      return consoleAnswer(body.id, body.params.name, TOOLS[body.params.name]);
    }));
    const hall = await townHall(src, "console-elm-homes", "office");
    if (!hall.ok) throw new Error(hall.missing);
    const v = hall.value;
    expect(v.manager).toBe("Elm Homes");
    expect(v.needs.ok && v.needs.value.kinds).toEqual([{ kind: "emergency", count: 1 }]);
    expect(v.team.ok && v.team.value).toEqual([{ name: "Joy", role: "Reception", note: null, requests: 1, afterHours: expect.any(Number) }, { name: "Mike", role: "After hours", note: "Draft in the console", requests: 1, afterHours: expect.any(Number) }]);
    expect(v.console.ok && v.console.value.week).toEqual({ calls: 41, minutes: 96, waiting: 2, outcomes: [{ word: "Answered", count: 30 }, { word: "Work order", count: 6 }, { word: "Spam", count: 5 }] });
    expect(v.rent).toEqual({ ok: false, missing: "Rent is not in the voice console yet." });
    expect(v.showings).toEqual({ ok: false, missing: "Showings with a set time are not in the voice console yet. The prospects and the tours Sarah booked are in Leasing." });
    // The week is the client's own calls of the last seven days, read from the console.
    expect(asked).toHaveLength(1);
    expect(asked[0]).toMatchObject({ limit: 100 });
    if (!v.week.ok) throw new Error(v.week.missing);
    expect(v.week.value).toMatchObject({ requests: 2, answered: 2, waiting: 0, emergencies: 1, partial: false });
    expect(v.week.value.hours).toBe("Mon-Fri 09:00-17:00, Chicago time");
  });
});

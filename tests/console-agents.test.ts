import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

import { consoleTalkAgents, forgetTalkAgents, readableNumber, rentAgentFrom, talkAgentsFrom } from "@/lib/world/console/agents";
import { agentNames, whoAnswers } from "@/components/world/resident/names";

// Made-up agents shaped as the console's list_agents answers.
const ROWS = [
  { id: "a1", name: "Joy", job: "Front Desk", phone_numbers: ["+15550100001", "+15550100009"], channels: ["voice", "web_widget"] },
  { id: "a2", name: "Sarah", job: "Leasing & Sales", phone_numbers: ["+15550100002"], channels: ["voice"] },
  { id: "a3", name: "Mike", job: "Maintenance & Service", phone_numbers: ["+15550100003"], channels: ["voice"] },
  { id: "a4", name: "Abigail", job: "Front Desk", phone_numbers: [], channels: ["voice"] },
];

describe("agents from the console", () => {
  beforeEach(() => forgetTalkAgents());

  it("gives one agent per job with the number that rings it, with no setting per agent", () => {
    const a = talkAgentsFrom(ROWS, "https://console.example.com");
    expect(a.map((x) => x.name)).toEqual(["Joy", "Sarah", "Mike"]);
    expect(a[0]).toMatchObject({ phone: "+1 555 010 0001", tel: "tel:+15550100001", talkUrl: null, urgent: false });
    expect(a[2].urgent).toBe(true);
  });

  it("opens the chat only for an agent with the website channel and a clean key", () => {
    const rows = [{ ...ROWS[0], website_key: "abc123.def-456_x" }, { ...ROWS[1], website_key: "abc123.def-456_x" }];
    const [joy, sarah] = talkAgentsFrom(rows, "https://console.example.com");
    expect(joy.talkUrl).toBe("https://console.example.com/embed/abc123.def-456_x");
    expect(sarah.talkUrl).toBeNull();
    expect(talkAgentsFrom([{ ...ROWS[0], website_key: "bad key" }], "https://console.example.com")[0].talkUrl).toBeNull();
  });

  it("opens typing chat only when the console says the page takes typed messages", () => {
    const [joy] = talkAgentsFrom([{ ...ROWS[0], website_key: "abc123.def-456_x", website_chat: true }], "https://console.example.com");
    expect(joy.talkUrl).toBe("https://console.example.com/embed/abc123.def-456_x");
    expect(joy.chatUrl).toBe("https://console.example.com/embed/abc123.def-456_x?mode=chat");
    const [noChat] = talkAgentsFrom([{ ...ROWS[0], website_key: "abc123.def-456_x", website_chat: "yes" }], "https://console.example.com");
    expect(noChat.chatUrl).toBeNull();
    expect(talkAgentsFrom(ROWS, "https://console.example.com")[0].chatUrl).toBeNull();
  });

  it("offers a text only for an agent the console says answers texts", () => {
    const [joy] = talkAgentsFrom([{ ...ROWS[0], channels: ["voice", "sms"] }], null);
    expect(joy.sms).toBe("sms:+15550100001");
    expect(talkAgentsFrom(ROWS, null)[0].sms).toBeNull();
  });

  it("uses a client's own agent names and skips agents nobody can reach", () => {
    const a = talkAgentsFrom([{ name: "Rosa · Reception", job: "Front Desk", phone_numbers: ["+15550100004"], channels: ["voice"] }, ROWS[3]], null);
    expect(a.map((x) => x.name)).toEqual(["Rosa"]);
    expect(talkAgentsFrom([{ name: "Lee", job: "Collections", phone_numbers: ["+15550100005"] }], null)[0].helps).toBe("Collections");
    expect(talkAgentsFrom([{ name: "X", job: "Front Desk", phone_numbers: ["javascript:alert(1)"] }], null)).toEqual([]);
  });

  it("reads list_agents for that client, keeps it 5 minutes and keeps the last list when the console is down", async () => {
    const env = { PESTA_CONSOLE_URL: "https://console.example.com", PESTA_CONSOLE_MCP_KEY: "pk_staff_test_only_123" } as unknown as NodeJS.ProcessEnv;
    const asked: unknown[] = [];
    const ok = (async (_u: unknown, init?: RequestInit) => {
      asked.push(JSON.parse(String(init?.body)).params);
      return new Response(JSON.stringify({ jsonrpc: "2.0", id: 1, result: { structuredContent: { agents: ROWS } } }), { status: 200 });
    }) as typeof fetch;
    const down = (async () => new Response("", { status: 500 })) as typeof fetch;
    const t = 1_000_000;
    expect((await consoleTalkAgents("maple-homes", env, t, ok))?.length).toBe(3);
    expect(asked[0]).toEqual({ name: "list_agents", arguments: { org: "maple-homes" } });
    await consoleTalkAgents("maple-homes", env, t + 60_000, ok);
    expect(asked.length).toBe(1);
    expect((await consoleTalkAgents("maple-homes", env, t + 6 * 60_000, down))?.length).toBe(3);
    expect(await consoleTalkAgents("Bad Slug", env, t, ok)).toBeNull();
  });

  it("writes US numbers the way people read them", () => {
    expect(readableNumber("+13478010067")).toBe("+1 347 801 0067");
    expect(readableNumber("+442071234567")).toBe("+442071234567");
  });
});

describe("who answers what in the resident portal", () => {
  it("sends repairs and lockouts to maintenance, rent to leasing, and the rest to the front desk", () => {
    const agents = talkAgentsFrom(
      [
        { name: "Joy", job: "Front Desk", phone_numbers: ["+15550100001"] },
        { name: "Sarah", job: "Leasing & Sales", phone_numbers: ["+15550100002"] },
        { name: "Mike", job: "Maintenance", phone_numbers: ["+15550100003"] },
      ],
      null,
    );
    expect(agents.map((a) => a.helps)).toEqual(["Questions, pets, pool and amenities", "Rent, your lease, renewing and new homes", "Repairs, lockouts and emergencies"]);
    const n = agentNames(agents);
    expect((["fix", "rent", "other", "emergency"] as const).map((k) => whoAnswers(k, n))).toEqual(["Mike", "Sarah", "Joy", "Mike"]);
    // With no leasing agent, rent goes to the front desk.
    expect(whoAnswers("rent", agentNames(agents.filter((a) => a.name !== "Sarah")))).toBe("Joy");
  });
});

describe("the rent collection agent", () => {
  it("is the agent whose job is collecting rent, never leasing", () => {
    expect(rentAgentFrom([{ name: "Sarah", job: "Leasing and rent" }, { name: "Joy", job: "Front desk" }])).toEqual({ name: null });
    expect(rentAgentFrom([{ name: "Sarah", job: "Leasing" }, { name: "Rita · Collections", job: "Rent collections" }])).toEqual({ name: "Rita" });
    expect(rentAgentFrom([{ name: "Max", job: "Past due rent reminders" }])).toEqual({ name: "Max" });
    expect(rentAgentFrom([])).toEqual({ name: null });
  });
});

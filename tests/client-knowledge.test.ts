import { afterEach, describe, expect, it, vi } from "vitest";
import { factSheets, scrub, sheetBuildings } from "@/lib/world/console/knowledge";
import { DemoSource } from "@/lib/world/demo-source";
import { consoleAnswer } from "./support/console-answer";

// A made-up Rules and facts page. No real client.
const PAGE = `# House rules
Always say you are a virtual assistant.

# Knowledge: What is not published
The owner's cell is 555 0100.

# Knowledge: The buildings
The Alder, 12 Alder Way, Springfield 94110. Studios and one-bedrooms. The gate code is 1234. Laundry on each floor.

40 Pine St, Springfield, CA 94112. Four two-bedroom homes. Parking in back.

Our office is in the Alder lobby.

# Knowledge: Pets
Cats and small dogs are welcome. The lockbox at the side door opens with 9876.`;

describe("What the agents know, from the console's Rules and facts", () => {
  it("keeps only the knowledge sheets meant to be told", () => {
    const sheets = factSheets(PAGE);
    expect(sheets.map((s) => s.title)).toEqual(["The buildings", "Pets"]);
    expect(JSON.stringify(sheets)).not.toMatch(/virtual assistant|555 0100/);
  });

  it("never keeps a sentence about a code, a password or an account number", () => {
    expect(scrub("Rent is due on the 1st. The gate code is 1234. Pay online.")).toBe("Rent is due on the 1st. Pay online.");
    expect(scrub("Use the keypad by the door. Ask for Sam.")).toBe("Ask for Sam.");
    expect(scrub("Wire it to account number 000123. Thanks.")).toBe("Thanks.");
    expect(JSON.stringify(factSheets(PAGE))).not.toMatch(/1234|9876/);
  });

  it("finds each building a sheet opens a paragraph with", () => {
    expect(sheetBuildings(factSheets(PAGE))).toEqual([
      { name: "The Alder", address: "12 Alder Way", city: "Springfield", zip: "94110", about: ["Studios and one-bedrooms.", "Laundry on each floor."] },
      { name: null, address: "40 Pine St", city: "Springfield", zip: "94112", about: ["Four two-bedroom homes.", "Parking in back."] },
    ]);
  });
});

describe("A client's World with no property system copy", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.unstubAllEnvs();
  });

  it("draws the buildings the sheets describe and puts calls on them by name", async () => {
    vi.stubEnv("PESTA_WORLD_PASSWORD", "correct horse battery");
    vi.stubEnv("PESTA_CONSOLE_URL", "https://console.example.com");
    vi.stubEnv("PESTA_CONSOLE_MCP_KEY", "pk_staff_test-abcdefghijkl");
    vi.stubEnv("PESTA_CONSOLE_CLIENTS", "alder-homes");
    const at = new Date(Date.now() - 3_600_000).toISOString();
    vi.stubGlobal("fetch", vi.fn(async (_: unknown, init?: RequestInit) => {
      const body = JSON.parse(String(init?.body));
      const v: Record<string, unknown> = {
        get_client: { name: "Alder Homes", office_hours: null, properties: [] },
        list_agents: [],
        list_calls: [
          { id: "a1", at, agent: "Joy", summary: "Asked about a studio", property: "The Alder" },
          { id: "a2", at, agent: "Joy", summary: "Noisy neighbor", property: "40 Pine St, Springfield" },
          { id: "a3", at, agent: "Sarah", summary: "Asked if dogs are allowed", outcome: "resolved" },
          { id: "a4", at, agent: "Joy", summary: "Wants a call back about a deposit", outcome: "unresolved" },
        ],
        mirror_pms_status: { state: null, updated_at: null, stored: {} },
        get_rules_and_facts: { text: PAGE, characters: PAGE.length, limit: 60000, fact_sheets: [] },
      };
      return consoleAnswer(body.id, body.params.name, v[body.params.name]);
    }));
    const src = new DemoSource();
    const town = await src.town("console-alder-homes", "office");
    if (!town.ok) throw new Error(town.missing);
    expect(town.value.buildings.map((b) => [b.address, b.windows])).toEqual([["12 Alder Way", "?"], ["40 Pine St", "?"]]);
    const card = await src.property("console-alder-homes", town.value.buildings[0].id);
    if (!card.ok) throw new Error(card.missing);
    expect(card.value.notes).toEqual(["Studios and one-bedrooms.", "Laundry on each floor."]);
    expect(card.value.requests?.map((r) => r.title)).toEqual(["Asked about a studio"]);
    const pine = await src.property("console-alder-homes", town.value.buildings[1].id);
    expect(pine.ok && pine.value.requests?.length).toBe(1);
    // Settled on the call: nothing for a person. Not settled and on no building: the office has to find it.
    const needs = await src.needs("console-alder-homes", "office");
    if (!needs.ok) throw new Error(needs.missing);
    expect(needs.value.map((n) => [n.kind, n.what])).toEqual([["noBuilding", "Someone asked: Wants a call back about a deposit. Find the building in the console."]]);
  });
});

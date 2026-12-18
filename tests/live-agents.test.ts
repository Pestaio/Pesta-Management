import { describe, expect, it } from "vitest";
import { consoleOrigin, liveAgents, phoneOf, websiteKey } from "@/lib/world/live-agents";

describe("live agents", () => {
  it("connects an agent only with a safe console address and a clean key", () => {
    const [joy, sarah, mike] = liveAgents({
      PESTA_CONSOLE_URL: "https://console.example.com/some/path",
      PESTA_AGENT_JOY_KEY: "abc123.def-456_x",
      PESTA_AGENT_SARAH_KEY: "bad key with spaces",
      PESTA_AGENT_MIKE_PHONE: "+1 (555) 010-2030",
    });
    expect(joy.talkUrl).toBe("https://console.example.com/embed/abc123.def-456_x");
    expect(sarah.talkUrl).toBeNull();
    expect(mike.talkUrl).toBeNull();
    expect(mike.tel).toBe("tel:+15550102030");
    expect(mike.urgent).toBe(true);
  });

  it("refuses plain http, credentials in the address and odd phone numbers", () => {
    expect(consoleOrigin("http://console.example.com")).toBeNull();
    expect(consoleOrigin("https://user:pw@console.example.com")).toBeNull();
    expect(consoleOrigin("http://localhost:3000")).toBe("http://localhost:3000");
    expect(websiteKey("short")).toBeNull();
    expect(phoneOf("call me")).toBeNull();
    expect(phoneOf("javascript:alert(1)")).toBeNull();
  });

  it("is all off when nothing is set", () => {
    for (const a of liveAgents({})) {
      expect(a.talkUrl).toBeNull();
      expect(a.tel).toBeNull();
    }
  });
});

import { describe, expect, it } from "vitest";
import { goTo } from "@/lib/world/go-to";

// Behind Render, a route's request.url is the server's inside address (http://localhost:10000). A redirect must carry
// the path alone, so the browser stays on the site's real address.
describe("Redirects inside World", () => {
  it("send the path alone, never a full address", () => {
    expect(goTo("/world").headers.get("location")).toBe("/world");
    expect(goTo("/world", { pm: "pm-12" }).headers.get("location")).toBe("/world?pm=pm-12");
    expect(goTo("/world/sign-in", { problem: "off" }).status).toBe(307);
  });

  it("never leave the site", () => {
    expect(() => goTo("https://example.com/world")).toThrow();
    expect(() => goTo("//example.com")).toThrow();
  });
});

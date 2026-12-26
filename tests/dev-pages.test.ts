import { describe, expect, it } from "vitest";
import { devPagesOn } from "@/lib/world/dev-pages";

describe("pages for building World", () => {
  it("are hidden on a built app unless switched on", () => {
    expect(devPagesOn({ NODE_ENV: "production" })).toBe(false);
    expect(devPagesOn({ NODE_ENV: "production", WORLD_DEV_PAGES: "yes" })).toBe(false);
    expect(devPagesOn({ NODE_ENV: "production", WORLD_DEV_PAGES: "1" })).toBe(true);
    expect(devPagesOn({ NODE_ENV: "development" })).toBe(true);
    expect(devPagesOn({ NODE_ENV: "test" })).toBe(true);
  });
});

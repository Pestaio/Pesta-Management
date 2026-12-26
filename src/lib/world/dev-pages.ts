/**
 * The sketch page (/world/directions) and the board load test (/world/dev/...) are for building World, not for using
 * it. They open while developing, and on a built app only when WORLD_DEV_PAGES is "1" (for the board frame check
 * in tests/perf). Everywhere else they are not found.
 */
export function devPagesOn(env: Record<string, string | undefined> = process.env): boolean {
  return env.NODE_ENV !== "production" || env.WORLD_DEV_PAGES === "1";
}

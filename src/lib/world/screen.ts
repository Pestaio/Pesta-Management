import "server-only";
import { cookies } from "next/headers";
import type { ThemeChoice } from "@/components/world/ThemeToggle";
import type { ScreenLinks } from "@/components/world/TownHeader";
import type { WorldManager } from "./model";

export async function themeChoice(): Promise<ThemeChoice> {
  const t = (await cookies()).get("w-theme")?.value;
  return t === "light" || t === "dark" ? t : "auto";
}

/** Links for the header. base is the board path; the list sits at base/list. */
export function screenLinks(base: string, managers: WorldManager[], current: string, view: "board" | "list"): ScreenLinks {
  const q = (pm: string) => `?pm=${encodeURIComponent(pm)}`;
  const here = view === "board" ? base : `${base}/list`;
  return {
    board: `${base}${q(current)}`,
    list: `${base}/list${q(current)}`,
    managers: managers.map((m) => ({ id: m.id, name: m.name, href: `${here}${q(m.id)}` })),
  };
}

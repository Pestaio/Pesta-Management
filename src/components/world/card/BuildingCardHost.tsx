"use client";

import { useSearchParams } from "next/navigation";
import { useLayoutEffect, useMemo, useRef } from "react";
import type { WorldTown } from "@/lib/world/model";
import { BuildingCard } from "./BuildingCard";
import { closeBuilding } from "./url";

/** Shows the card for the building named in the address (?b=...), on the board and in the list alike. */
export function BuildingCardHost({ town, hqOrg }: { town: Pick<WorldTown, "districts" | "buildings" | "manager">; hqOrg?: string }) {
  const id = useSearchParams().get("b");
  const index = useMemo(() => {
    const landlordOf = new Map<string, string>();
    for (const d of town.districts) for (const b of d.buildingIds) landlordOf.set(b, d.name);
    return { byId: new Map(town.buildings.map((b) => [b.id, b])), landlordOf };
  }, [town]);
  const building = id ? index.byId.get(id) : undefined;

  // Back where you were when the card closes. Noted before the card takes the keyboard for itself.
  const opener = useRef<Element | null>(null);
  useLayoutEffect(() => {
    if (building) {
      if (!opener.current) opener.current = document.activeElement;
      return;
    }
    const el = opener.current as HTMLElement | SVGElement | null;
    opener.current = null;
    if (el && el.isConnected && "focus" in el) el.focus();
  }, [building]);

  if (!building) return null;
  return <BuildingCard building={building} landlord={index.landlordOf.get(building.id) ?? ""} manager={town.manager.name} onClose={closeBuilding} hqOrg={hqOrg} />;
}

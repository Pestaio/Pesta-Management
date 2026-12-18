"use client";

import { useSearchParams } from "next/navigation";
import { useEffect, useRef } from "react";
import { closeHall } from "../card/url";
import type { MenuLinks } from "../menu-links";
import { TownHallCard } from "./TownHallCard";

/** Shows Town Hall's card when the address asks for it (?hall=1), on the board and in the list alike. */
export function TownHallHost({ managerId, hqOrg, rooms, leasing }: { managerId: string; hqOrg?: string; rooms?: MenuLinks; leasing?: string }) {
  const open = useSearchParams().get("hall") === "1";

  // Back where you were when the card closes.
  const opener = useRef<Element | null>(null);
  useEffect(() => {
    if (open) {
      if (!opener.current) opener.current = document.activeElement;
      return;
    }
    const el = opener.current as HTMLElement | SVGElement | null;
    opener.current = null;
    if (el && el.isConnected && "focus" in el) el.focus();
  }, [open]);

  if (!open) return null;
  return <TownHallCard managerId={managerId} hqOrg={hqOrg} rooms={rooms} leasing={leasing} onClose={closeHall} />;
}

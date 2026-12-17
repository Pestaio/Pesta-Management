"use client";

import { openBuilding } from "./url";

/** The address in the list: opens the same building card the board opens. */
export function OpenBuilding({ id, address }: { id: string; address: string }) {
  return (
    <button type="button" className="wl-open" onClick={() => openBuilding(id)}>
      {address}
    </button>
  );
}

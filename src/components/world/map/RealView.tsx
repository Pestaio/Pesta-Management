"use client";

import dynamic from "next/dynamic";
import type { RealPoint, RealSettings } from "./RealMap";

// The real map is big (the map library), so it loads only on this view, never with the board.
const RealMap = dynamic(() => import("./RealMap"), { ssr: false, loading: () => <p className="wr-msg" role="status">Loading the real map</p> });

export function RealView(props: { settings: RealSettings; points: RealPoint[]; title: string; missing: string | null; unplaced?: { id: string; name: string | null; address: string }[]; canPick?: boolean }) {
  return <RealMap {...props} />;
}

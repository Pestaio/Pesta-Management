import { notFound } from "next/navigation";
import type { ReactNode } from "react";
import { devPagesOn } from "@/lib/world/dev-pages";

// A sketch from the start of World, for building it: not found on the live app. See src/lib/world/dev-pages.ts.
export default function DevOnlyLayout({ children }: { children: ReactNode }) {
  if (!devPagesOn()) notFound();
  return children;
}

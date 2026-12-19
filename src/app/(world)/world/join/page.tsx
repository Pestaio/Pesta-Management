import Link from "next/link";
import { JoinCard } from "@/components/world/join/JoinCard";

// Where a landlord, vendor or resident lands without a working sign-in on this phone, or after signing out.

export const dynamic = "force-dynamic";
export const metadata = { title: "Your portal · Pesta World", robots: { index: false } };

export default async function JoinHome({ searchParams }: { searchParams: Promise<{ out?: string }> }) {
  const { out } = await searchParams;
  return (
    <JoinCard title={out ? "You are signed out" : "Your portal"}>
      <p className="wsi-s">
        {out ? "This phone is signed out of your portal. " : ""}To open your portal, tap the link your property manager sent you. If you do not have it any more, ask them for a new one.
      </p>
      <p className="wj-small">
        Office or Pesta team? <Link href="/world/sign-in">Sign in here</Link>
      </p>
    </JoinCard>
  );
}

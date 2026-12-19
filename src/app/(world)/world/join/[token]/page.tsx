import { cookies } from "next/headers";
import Link from "next/link";
import { JoinCard } from "@/components/world/join/JoinCard";
import { OpenPortal } from "@/components/world/join/OpenPortal";
import { linkOpens, linkProblemNow, linkStore } from "@/lib/world/portal-access";
import { PORTAL_COOKIE, portalLinksOn, portalSessionOf } from "@/lib/world/sign-in";

// The one-time link a property manager sends a landlord, vendor or resident (portal-access.ts). Opening the page only
// shows who it is for; the link is used when they tap "Open my portal", so a chat app's link preview never uses it up.

export const dynamic = "force-dynamic";
export const metadata = { title: "Your portal · Pesta World", robots: { index: false, follow: false }, referrer: "no-referrer" as const };

const WHAT = { landlord: "your landlord portal: your buildings, money and questions", vendor: "your vendor portal: your jobs and bills", resident: "your resident portal: your home, rent and repairs" };

export default async function JoinPage({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  if (!portalLinksOn()) return <JoinCard title="Your portal">{<p className="wsi-s">Portal links are not switched on yet. Ask your property manager.</p>}</JoinCard>;
  const peek = await linkStore().peek(token);
  if (!peek.ok) return <JoinCard title="Your portal">{<p className="wsi-s">{peek.missing}</p>}</JoinCard>;
  const link = peek.value;

  // Already open on this phone with this same link: straight back in.
  const here = await portalSessionOf((await cookies()).get(PORTAL_COOKIE)?.value);
  if (link && here?.linkId === link.id && linkOpens(link)) {
    return (
      <JoinCard title={`Hi ${link.personName}`}>
        <p className="wsi-s">Your portal is open on this phone.</p>
        <Link className="wof-go wsi-go" href={`/world/${link.portal}`}>
          Open my portal
        </Link>
      </JoinCard>
    );
  }

  const problem = linkProblemNow(link);
  if (problem || !link) {
    return (
      <JoinCard title="This link does not open">
        <p className="wsi-s">{problem}</p>
      </JoinCard>
    );
  }
  return (
    <JoinCard title={`Hi ${link.personName}`}>
      <p className="wsi-s">This opens {WHAT[link.portal]}, on this phone. No password needed.</p>
      <OpenPortal token={token} />
      <p className="wj-small">Not {link.personName}? Do not tap. Tell your property manager.</p>
    </JoinCard>
  );
}

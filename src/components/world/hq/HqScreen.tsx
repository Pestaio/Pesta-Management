import type { ThemeChoice } from "../ThemeToggle";
import { PortalHead } from "../landlord/LandlordScreen";
import { PageHead } from "../kit/Kit";
import { SignOutEveryone } from "./SignOutEveryone";
import { signOut as signOutAction } from "@/lib/world/sign-in-actions";
import { SignOutForm } from "../sign-in/SignOutForm";

// Pesta HQ: Pesta's own team, looking after every property management company on the platform. The control center
// (ControlCenter.tsx): the Demo example World apart, then every real client counted and listed, read live from the
// voice console. Every number is counted from the client's own data; nothing is scored or guessed, and no Pesta or
// plan price is ever shown.

export function HqScreen({ theme, demo, demoCard, clients, signOut }: { theme: ThemeChoice; demo: { notice?: string } | null; demoCard?: React.ReactNode; clients: React.ReactNode; signOut?: boolean }) {
  return (
    <div className="wo">
      <PortalHead role="Pesta HQ" theme={theme} />
      {demo && (
        <p className="ws-notice">
          {demo.notice} This is Pesta HQ, for Pesta&apos;s own team. On real data only a platform admin can open it.{" "}
          {/* eslint-disable-next-line @next/next/no-html-link-for-pages -- a server route, not a page: it needs a full load */}
          <a href="/world/hq/open?org=demo-org">Back to the property manager</a>
        </p>
      )}
      <main className="wo-main wh-main wpk">
        <PageHead kicker="Pesta HQ" title="Control center" lede="Every client Pesta looks after, what needs someone now and what the agents did this week. The demo is kept apart, so it is never mixed with a client." />
        {demoCard}
        {clients}
        {signOut && <SignOutEveryone />}
        {signOut && (
          <SignOutForm action={signOutAction} className="whc-out" button="wpk-btn" label="Sign out" />
        )}
      </main>
    </div>
  );
}

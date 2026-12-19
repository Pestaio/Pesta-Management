import type { ThemeChoice } from "../ThemeToggle";
import { PortalHead } from "../landlord/LandlordScreen";
import { SignOutEveryone } from "./SignOutEveryone";
import { signOut as signOutAction } from "@/lib/world/sign-in-actions";

// Pesta HQ: Pesta's own team, looking after every property management company on the platform, in one list. Each
// company is read live from the voice console as the page loads (ConsoleClients, ClientCompany). Every number is
// counted from the company's own data; nothing is scored or guessed, and no Pesta or plan price is ever shown.

export function HqScreen({ theme, demo, clients, signOut }: { theme: ThemeChoice; demo: { notice?: string } | null; clients: React.ReactNode; signOut?: boolean }) {
  return (
    <div className="wo">
      <PortalHead role="Pesta HQ" theme={theme} />
      {demo && (
        <p className="ws-notice">
          {demo.notice} This is Pesta HQ, for Pesta&apos;s own team. On real data only a platform admin can open it. <a href="/world/hq/open?org=demo-org">Back to the property manager</a>
        </p>
      )}
      <main className="wo-main wh-main">
        <section className="wo-hero">
          <p className="wo-kicker">Pesta HQ</p>
          <h1 className="w-play">Every company</h1>
          <p className="wh-lede">Each company Pesta looks after, with who manages it, what needs someone now and what the agents did this week.</p>
        </section>
        {clients}
        {signOut && <SignOutEveryone />}
        {signOut && (
          <form action={signOutAction} className="whc-out">
            <button type="submit" className="wof-btn">Sign out</button>
          </form>
        )}
      </main>
    </div>
  );
}

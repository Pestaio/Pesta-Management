import { redirect } from "next/navigation";
import { SignInForm } from "@/components/world/sign-in/SignInForm";
import { LOGIN_PROBLEMS, pestaLoginOn, type LoginProblem } from "@/lib/world/pesta-login";
import { nextPath, signInOn } from "@/lib/world/sign-in";

// Signing in to Pesta World. A client presses one big button and uses the login they already have for the Pesta voice
// console (src/lib/world/pesta-login.ts). The Pesta team types the team password (src/lib/world/sign-in.ts).

export const dynamic = "force-dynamic";
export const metadata = { title: "Sign in · Pesta World", robots: { index: false } };

export default async function SignInPage({ searchParams }: { searchParams: Promise<{ next?: string; problem?: string }> }) {
  if (!signInOn()) redirect("/world");
  const { next, problem } = await searchParams;
  const clients = pestaLoginOn();
  const said = problem && Object.hasOwn(LOGIN_PROBLEMS, problem) ? LOGIN_PROBLEMS[problem as LoginProblem] : null;
  return (
    <main className="wsi">
      <div className="wsi-card">
        {/* The official Pesta logo, unchanged (public/brand/README.md). */}
        {/* eslint-disable-next-line @next/next/no-img-element -- fixed-size static brand files */}
        <img className="wt-logo wt-logo-std" src="/brand/pesta-logo-trimmed.png" alt="Pesta" width={91} height={32} />
        {/* eslint-disable-next-line @next/next/no-img-element -- as above */}
        <img className="wt-logo wt-logo-rev" src="/brand/pesta-logo-reversed.png" alt="Pesta" width={91} height={32} />
        <h1 className="w-play wsi-h">Pesta World</h1>
        {clients ? (
          <>
            <p className="wsi-s">Use the same email and password as your Pesta voice console.</p>
            {/* eslint-disable-next-line @next/next/no-html-link-for-pages -- a server route, not a page: it needs a full load */}
            <a className="wof-go wsi-go wsi-pesta" href="/world/sign-in/pesta">Sign in with Pesta</a>
            {said && <p className="wsi-said" role="alert">{said}</p>}
            <details className="wsi-team">
              <summary>Pesta team</summary>
              <SignInForm next={nextPath(next)} focus={false} />
            </details>
          </>
        ) : (
          <>
            <p className="wsi-s">For the Pesta team. Type the team password to come in.</p>
            {said && <p className="wsi-said" role="alert">{said}</p>}
            <SignInForm next={nextPath(next)} />
          </>
        )}
      </div>
    </main>
  );
}

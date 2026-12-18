import { redirect } from "next/navigation";
import { SignInForm } from "@/components/world/sign-in/SignInForm";
import { nextPath, signInOn } from "@/lib/world/sign-in";

// The team sign-in (src/lib/world/sign-in.ts). Without a password set there is nothing to sign in to.

export const dynamic = "force-dynamic";
export const metadata = { title: "Sign in · Pesta World", robots: { index: false } };

export default async function SignInPage({ searchParams }: { searchParams: Promise<{ next?: string }> }) {
  if (!signInOn()) redirect("/world");
  const { next } = await searchParams;
  return (
    <main className="wsi">
      <div className="wsi-card">
        {/* The official Pesta logo, unchanged (public/brand/README.md). */}
        {/* eslint-disable-next-line @next/next/no-img-element -- fixed-size static brand files */}
        <img className="wt-logo wt-logo-std" src="/brand/pesta-logo-trimmed.png" alt="Pesta" width={91} height={32} />
        {/* eslint-disable-next-line @next/next/no-img-element -- as above */}
        <img className="wt-logo wt-logo-rev" src="/brand/pesta-logo-reversed.png" alt="Pesta" width={91} height={32} />
        <h1 className="w-play wsi-h">Pesta World</h1>
        <p className="wsi-s">For the Pesta team. Type the team password to come in.</p>
        <SignInForm next={nextPath(next)} />
      </div>
    </main>
  );
}

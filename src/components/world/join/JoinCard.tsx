// The card the link pages share: the Pesta logo, a big title and a few plain words.

export function JoinCard({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <main className="wsi">
      <div className="wsi-card">
        {/* The official Pesta logo, unchanged (public/brand/README.md). */}
        {/* eslint-disable-next-line @next/next/no-img-element -- fixed-size static brand files */}
        <img className="wt-logo wt-logo-std" src="/brand/pesta-logo-trimmed.png" alt="Pesta" width={91} height={32} />
        {/* eslint-disable-next-line @next/next/no-img-element -- as above */}
        <img className="wt-logo wt-logo-rev" src="/brand/pesta-logo-reversed.png" alt="Pesta" width={91} height={32} />
        <h1 className="w-play wsi-h">{title}</h1>
        {children}
      </div>
    </main>
  );
}

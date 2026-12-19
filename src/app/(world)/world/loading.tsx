// Shown at once while a World page reads its data, so a slow voice console never leaves a white screen. A little
// building rises floor by floor and its windows light up, while a few friendly words take turns. Pure CSS, no
// script; with reduced motion it stands still, finished.

const FLOORS = [0, 1, 2, 3];
const SAY = ["Opening the front door…", "Turning on the lights…", "Saying hi to the neighbors…"];

export default function WorldLoading() {
  return (
    <div className="wl" role="status" aria-live="polite">
      <svg className="wl-art" viewBox="0 0 120 120" aria-hidden="true">
        <circle className="wl-sun" cx="102" cy="18" r="9" />
        <rect className="wl-ground" x="8" y="104" width="104" height="4" rx="2" />
        {FLOORS.map((f) => {
          const y = 84 - f * 18;
          return (
            <g key={f} className="wl-floor" style={{ animationDelay: `${f * 0.35}s` }}>
              <rect className="wl-wall" x="34" y={y} width="52" height="20" rx="3" />
              {[0, 1, 2].map((w) => (
                <rect key={w} className="wl-win" x={41 + w * 14} y={y + 5} width="10" height="10" rx="2" style={{ animationDelay: `${f * 0.35 + 0.4 + w * 0.15}s` }} />
              ))}
            </g>
          );
        })}
        <g className="wl-floor wl-top" style={{ animationDelay: "1.4s" }}>
          <path className="wl-roof" d="M30 30 L60 14 L90 30 Z" />
          <rect className="wl-pole" x="59" y="4" width="2" height="12" />
          <path className="wl-flag" d="M61 4 L71 7 L61 10 Z" />
        </g>
      </svg>
      <p className="wl-say">
        {SAY.map((s) => (
          <span key={s}>{s}</span>
        ))}
      </p>
      {/* The official Pesta logo, unchanged (public/brand/README.md). */}
      {/* eslint-disable-next-line @next/next/no-img-element -- fixed-size static brand files */}
      <img className="wt-logo wt-logo-std wl-logo" src="/brand/pesta-logo-trimmed.png" alt="Pesta" width={68} height={24} />
      {/* eslint-disable-next-line @next/next/no-img-element -- as above */}
      <img className="wt-logo wt-logo-rev wl-logo" src="/brand/pesta-logo-reversed.png" alt="Pesta" width={68} height={24} />
    </div>
  );
}

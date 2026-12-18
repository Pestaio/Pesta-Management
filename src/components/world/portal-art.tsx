// Small original drawings for the portals, in the brand colours: a home for the resident, a skyline for the landlord.
// Decoration only (aria-hidden): nothing here stands for data.

export function HomeArt() {
  return (
    <svg className="wx-art" viewBox="0 0 220 150" aria-hidden focusable="false">
      <ellipse cx="112" cy="138" rx="96" ry="9" className="wx-art-shadow" />
      {/* lawn and path */}
      <path d="M20 136 Q112 112 204 136 Z" className="wx-art-lawn" />
      <path d="M104 136 L112 112 L122 112 L134 136 Z" className="wx-art-path" />
      {/* tree */}
      <rect x="176" y="92" width="6" height="40" rx="3" className="wx-art-trunk" />
      <circle cx="179" cy="84" r="20" className="wx-art-leaf" />
      <circle cx="171" cy="78" r="9" className="wx-art-leaf-hi" />
      {/* house */}
      <rect x="58" y="62" width="110" height="64" rx="4" className="wx-art-wall" />
      <path d="M48 66 L113 22 L178 66 Z" className="wx-art-roof" />
      <rect x="140" y="30" width="12" height="22" rx="2" className="wx-art-chimney" />
      <rect x="102" y="84" width="22" height="42" rx="3" className="wx-art-door" />
      <circle cx="119" cy="106" r="1.8" className="wx-art-knob" />
      <rect x="70" y="78" width="22" height="20" rx="3" className="wx-art-win" />
      <rect x="134" y="78" width="22" height="20" rx="3" className="wx-art-win" />
      <path d="M81 78 V98 M70 88 H92 M145 78 V98 M134 88 H156" className="wx-art-frame" />
      {/* a little dog by the door */}
      <g transform="translate(80 128)">
        <ellipse cx="0" cy="-5" rx="8" ry="4.5" className="wx-art-dog" />
        <circle cx="8" cy="-9" r="4" className="wx-art-dog" />
        <rect x="-6" y="-3" width="2.5" height="5" rx="1" className="wx-art-dog" />
        <rect x="3.5" y="-3" width="2.5" height="5" rx="1" className="wx-art-dog" />
        <path d="M-8 -7 l-4 -4" className="wx-art-tail" />
      </g>
      {/* sun */}
      <circle cx="40" cy="30" r="12" className="wx-art-sun" />
    </svg>
  );
}

/** A skyline with one tower per building, taller for more homes. */
export function SkylineArt({ sizes }: { sizes: number[] }) {
  const list = sizes.length > 0 ? sizes.slice(0, 7) : [1];
  const most = Math.max(...list);
  const w = 260;
  const gap = 10;
  const bw = Math.min(46, (w - gap * (list.length + 1)) / list.length);
  const x0 = (w - (bw * list.length + gap * (list.length - 1))) / 2;
  return (
    <svg className="wx-art wx-sky" viewBox={`0 0 ${w} 150`} aria-hidden focusable="false">
      <circle cx="214" cy="34" r="14" className="wx-art-sun" />
      <path d="M0 140 H260" className="wx-sky-ground" />
      {list.map((n, i) => {
        const h = 46 + (most > 0 ? (n / most) * 78 : 0);
        const x = x0 + i * (bw + gap);
        const rows = Math.max(2, Math.floor((h - 16) / 14));
        return (
          <g key={i}>
            <rect x={x} y={140 - h} width={bw} height={h} rx="4" className={`wx-sky-b is-${i % 3}`} />
            <rect x={x - 2} y={140 - h - 4} width={bw + 4} height="6" rx="2" className="wx-sky-cap" />
            {Array.from({ length: rows }, (_, r) => (
              <g key={r}>
                <rect x={x + 6} y={140 - h + 10 + r * 14} width={bw / 2 - 9} height="7" rx="1.5" className="wx-sky-win" />
                <rect x={x + bw / 2 + 3} y={140 - h + 10 + r * 14} width={bw / 2 - 9} height="7" rx="1.5" className="wx-sky-win" />
              </g>
            ))}
          </g>
        );
      })}
    </svg>
  );
}

/** A ring that fills to pct (0 to 100). The number sits in the middle. */
export function Ring({ pct, label, tone = "good" }: { pct: number | null; label: string; tone?: "good" | "gold" | "navy" }) {
  const r = 26;
  const c = 2 * Math.PI * r;
  const p = pct === null ? 0 : Math.max(0, Math.min(100, pct));
  return (
    <svg className={`wx-ring is-${tone}`} viewBox="0 0 64 64" role="img" aria-label={label}>
      <circle cx="32" cy="32" r={r} className="wx-ring-bg" />
      <circle cx="32" cy="32" r={r} className="wx-ring-fg" strokeDasharray={`${(p / 100) * c} ${c}`} transform="rotate(-90 32 32)" />
      <text x="32" y="36.5" textAnchor="middle" className="wx-ring-t">
        {pct === null ? "?" : `${Math.round(p)}%`}
      </text>
    </svg>
  );
}

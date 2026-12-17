// Shared pieces for the three visual direction sketches. Sketch only: shapes, no portfolio data.

export type WinState = "lit" | "forRent" | "movingIn" | "down";

export const DISTRICT_TINTS = [
  { fill: "#d7e7f8", edge: "#3f78b8", roof: "#4c86c6" }, // sky
  { fill: "#dcecd6", edge: "#3f7a4c", roof: "#4e8a5b" }, // sage
  { fill: "#f6e8c8", edge: "#9a7322", roof: "#b58a2e" }, // sand
  { fill: "#d3ecea", edge: "#24726d", roof: "#2f8a84" }, // teal
  { fill: "#e1e5ee", edge: "#4c5a78", roof: "#5b6b8a" }, // slate
  { fill: "#f6dfc8", edge: "#a35d27", roof: "#c2733a" }, // apricot
] as const;

/** Small seeded generator so every sketch draws the same each time. */
export function rng(seed: number) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function winState(r: number): WinState {
  if (r < 0.8) return "lit";
  if (r < 0.88) return "forRent";
  if (r < 0.94) return "movingIn";
  return "down";
}

export const WIN_FILL: Record<WinState, string> = {
  lit: "var(--w-lit)",
  forRent: "var(--w-dark)",
  movingIn: "var(--w-dark)",
  down: "#9b7b55",
};

export function Person({ x, y, color, tool = false, visitor = false }: { x: number; y: number; color: string; tool?: boolean; visitor?: boolean }) {
  return (
    <g transform={`translate(${x} ${y})`}>
      <ellipse cx={0} cy={1} rx={4.5} ry={1.6} fill="rgba(17,26,46,.18)" />
      <rect x={-3} y={-8} width={6} height={8} rx={2.5} fill={color} stroke={visitor ? "var(--w-gold)" : "none"} strokeWidth={1.2} />
      <circle cx={0} cy={-11} r={3} fill="#f1d3b3" stroke="rgba(17,26,46,.35)" strokeWidth={0.6} />
      {tool && <path d="M3 -6 l5 -4 m-1.5 -1.5 l3 3" stroke="#6b7a99" strokeWidth={1.6} strokeLinecap="round" />}
      {visitor && <rect x={-6.5} y={-5} width={3} height={4} rx={0.8} fill="var(--w-gold)" />}
    </g>
  );
}

export function Alarm({ x, y }: { x: number; y: number }) {
  return (
    <g transform={`translate(${x} ${y})`}>
      <circle r={12} fill="none" stroke="var(--w-crit)" strokeOpacity={0.35} strokeWidth={3} className="w-pulse" />
      <circle r={7.5} fill="var(--w-crit)" />
      <path d="M0 -3.6 v4.2" stroke="#fff" strokeWidth={2} strokeLinecap="round" />
      <circle cy={3.4} r={1.1} fill="#fff" />
    </g>
  );
}

export function Coins({ x, y }: { x: number; y: number }) {
  return (
    <g transform={`translate(${x} ${y})`} className="w-rise">
      {[0, 1, 2].map((i) => (
        <g key={i} transform={`translate(${i * 5 - 5} ${-i * 7})`}>
          <circle r={4} fill="var(--w-gold)" stroke="#b97d00" strokeWidth={1} />
          <circle r={1.6} fill="none" stroke="#b97d00" strokeWidth={0.7} />
        </g>
      ))}
    </g>
  );
}

export function SignFlag({ x, y, label, tint, align = "left" }: { x: number; y: number; label: string; tint: (typeof DISTRICT_TINTS)[number]; align?: "left" | "right" }) {
  const w = label.length * 5.6 + 14;
  const bx = align === "left" ? 2 : -w - 2;
  return (
    <g transform={`translate(${x} ${y})`}>
      <path d="M0 0 v-22" stroke="#6b5a44" strokeWidth={1.6} strokeLinecap="round" />
      <rect x={bx} y={-30} width={w} height={14} rx={4} fill="var(--w-panel)" stroke={tint.edge} strokeWidth={1.4} />
      <rect x={bx} y={-30} width={4} height={14} rx={2} fill={tint.edge} />
      <text x={bx + 8} y={-20} fontSize={8.5} fontWeight={700} fill="var(--w-ink)" style={{ fontFamily: "var(--w-font-head)" }}>
        {label}
      </text>
    </g>
  );
}

export function Hud({ title }: { title: string }) {
  return (
    <div className="sk-hud">
      <div className="sk-row">
        <span className="w-play sk-brand">
          <span className="sk-logo" aria-hidden /> Pesta World
        </span>
        <span className="sk-chip" title="List view">List</span>
      </div>
      <div className="sk-row">
        <span className="sk-switch">
          <span className="sk-avatar" aria-hidden>PM</span>
          <span>
            <span className="sk-kicker">Town of</span>
            <span className="w-head sk-name">Property manager</span>
          </span>
          <span aria-hidden>▾</span>
        </span>
        <span className="sk-stars" title="Town health">☆☆☆☆☆</span>
        <span className="sk-purse">
          <span className="sk-coin" aria-hidden />
          <span className="w-num">—</span>
        </span>
      </div>
      <div className="sk-label">{title}</div>
    </div>
  );
}

export function Feed() {
  return (
    <div className="sk-feed">
      <div className="sk-agents">
        {[
          ["J", "Joy"],
          ["S", "Sarah"],
          ["M", "Mike"],
        ].map(([i, n]) => (
          <span key={n} className="sk-agent">
            <span className="sk-agent-face">{i}</span>
            {n}
          </span>
        ))}
      </div>
      <div className="sk-news">
        <span className="w-head">Town News</span> Calls, texts and emails appear here
      </div>
    </div>
  );
}

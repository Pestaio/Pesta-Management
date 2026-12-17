// Direction C: "Street Rows". Front view, like a pop-up book. Each landlord is a street; swipe sideways along it, scroll down through streets.
import { Alarm, Coins, DISTRICT_TINTS, Person, rng, WIN_FILL, winState } from "./sketch-kit";

type Kind = "house" | "block" | "tower";
const SIZE: Record<Kind, { w: number; h: number; cols: number; floors: number }> = {
  house: { w: 38, h: 30, cols: 2, floors: 1 },
  block: { w: 52, h: 58, cols: 3, floors: 4 },
  tower: { w: 40, h: 92, cols: 3, floors: 7 },
};

function Front({ x, base, kind, roof, seed }: { x: number; base: number; kind: Kind; roof: string; seed: number }) {
  const s = SIZE[kind];
  const r = rng(seed);
  const top = base - s.h;
  const cw = (s.w - 8) / s.cols;
  const fh = (s.h - 12) / s.floors;
  return (
    <g>
      <rect x={x} y={top} width={s.w} height={s.h} fill="#f3efe6" stroke="rgba(17,26,46,.3)" strokeWidth={0.8} />
      {kind === "house" ? (
        <polygon points={`${x - 4},${top} ${x + s.w / 2},${top - 16} ${x + s.w + 4},${top}`} fill={roof} />
      ) : (
        <rect x={x - 2} y={top - 5} width={s.w + 4} height={6} rx={2} fill={roof} />
      )}
      {Array.from({ length: s.floors * s.cols }, (_, i) => {
        const st = winState(r());
        const wx = x + 4 + (i % s.cols) * cw + cw * 0.2;
        const wy = top + 5 + Math.floor(i / s.cols) * fh + fh * 0.18;
        const ww = cw * 0.6;
        const wh = fh * 0.62;
        return (
          <g key={i}>
            <rect x={wx} y={wy} width={ww} height={wh} rx={1} fill={WIN_FILL[st]} />
            {st === "down" && <path d={`M${wx} ${wy} L${wx + ww} ${wy + wh} M${wx + ww} ${wy} L${wx} ${wy + wh}`} stroke="#6b5236" strokeWidth={1.2} />}
            {st === "movingIn" && <rect x={wx - 1} y={wy + wh - 2.5} width={ww + 2} height={3} fill="var(--w-gold)" />}
            {st === "forRent" && kind === "house" && <rect x={wx - 2} y={wy + wh + 1} width={ww + 4} height={5} rx={1} fill="var(--w-panel)" stroke="var(--w-navy)" strokeWidth={0.6} />}
          </g>
        );
      })}
      <rect x={x + s.w / 2 - 4} y={base - 10} width={8} height={10} rx={1.5} fill={roof} opacity={0.85} />
    </g>
  );
}

const STREETS = [
  { t: 0, name: "Landlord A", row: ["block", "house", "house", "tower", "block", "house"] as Kind[] },
  { t: 2, name: "Landlord B", row: ["house", "house", "block", "block", "house", "tower"] as Kind[] },
  { t: 1, name: "Landlord C", row: ["tower", "block", "house", "house", "block", "house"] as Kind[] },
];

export function SceneStreet() {
  const H = 138;
  return (
    <svg viewBox="0 0 360 420" className="sk-scene" role="img" aria-label="Sketch of a town drawn as street rows">
      {STREETS.map((st, i) => {
        const tint = DISTRICT_TINTS[st.t];
        const y0 = i * H + 4;
        const base = y0 + H - 22;
        let x = 14;
        const xs: number[] = [];
        for (const k of st.row) {
          xs.push(x);
          x += SIZE[k].w + 12;
        }
        return (
          <g key={st.name}>
            <rect x={4} y={y0} width={352} height={H - 8} rx={14} fill={tint.fill} />
            <rect x={4} y={base} width={352} height={14} fill="var(--w-road)" />
            <rect x={4} y={base} width={352} height={2} fill={tint.edge} opacity={0.5} />
            <g transform={`translate(12 ${y0 + 6})`}>
              <rect width={st.name.length * 6 + 70} height={18} rx={9} fill="var(--w-panel)" stroke={tint.edge} strokeWidth={1.2} />
              <circle cx={10} cy={9} r={4} fill={tint.edge} />
              <text x={19} y={12.5} fontSize={9.5} fontWeight={700} fill="var(--w-ink)" style={{ fontFamily: "var(--w-font-head)" }}>{st.name}</text>
              <text x={st.name.length * 6 + 22} y={12.5} fontSize={8.5} fill="var(--w-ink-soft)" style={{ fontFamily: "var(--w-font-num)" }}>— homes</text>
            </g>
            {st.row.map((k, j) => (
              <Front key={j} x={xs[j]} base={base} kind={k} roof={tint.roof} seed={i * 40 + j} />
            ))}
            <text x={346} y={base - 4} textAnchor="end" fontSize={14} fill={tint.edge}>›</text>
          </g>
        );
      })}
      <Person x={70} y={4 + 138 - 12} color="var(--w-wo-progress)" tool />
      <Person x={200} y={4 + 2 * 138 - 12} color="var(--w-wo-scheduled)" tool />
      <Person x={130} y={4 + 3 * 138 - 12} color="#5b6b8a" visitor />
      <Alarm x={250} y={60} />
      <Coins x={318} y={200} />
    </svg>
  );
}

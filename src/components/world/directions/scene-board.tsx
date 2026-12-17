// Direction A: "Board Town". A 3/4 isometric board. Districts are raised parcels, buildings are blocks with lit windows.
import { Alarm, Coins, DISTRICT_TINTS, Person, rng, SignFlag, WIN_FILL, winState } from "./sketch-kit";

const S = 12; // half tile width in px
const OX = 180;
const OY = 128;
type Pt = [number, number];
const P = (x: number, y: number, z = 0): Pt => [OX + (x - y) * S, OY + ((x + y) * S) / 2 - z];
const pts = (...p: Pt[]) => p.map(([a, b]) => `${a.toFixed(1)},${b.toFixed(1)}`).join(" ");

type Bldg = { x: number; y: number; w: number; d: number; h: number; kind: "house" | "block" | "tower"; d0: number; seed: number };

function IsoBox({ b, roof }: { b: Bldg; roof: string }) {
  const { x, y, w, d, h } = b;
  const X = x + w;
  const Y = y + d;
  const r = rng(b.seed);
  const wins: React.ReactNode[] = [];
  const floors = Math.max(1, Math.floor((h - 6) / 11));
  const colsL = Math.max(1, Math.round(w * 2));
  const colsR = Math.max(1, Math.round(d * 2));
  for (let f = 0; f < floors; f++) {
    const z0 = 5 + f * 11;
    for (let c = 0; c < colsL; c++) {
      const u0 = x + (c + 0.25) * (w / colsL);
      const u1 = u0 + (w / colsL) * 0.5;
      const s = winState(r());
      wins.push(<polygon key={`l${f}-${c}`} points={pts(P(u0, Y, z0), P(u1, Y, z0), P(u1, Y, z0 + 6), P(u0, Y, z0 + 6))} fill={WIN_FILL[s]} />);
    }
    for (let c = 0; c < colsR; c++) {
      const v0 = y + (c + 0.25) * (d / colsR);
      const v1 = v0 + (d / colsR) * 0.5;
      const s = winState(r());
      wins.push(<polygon key={`r${f}-${c}`} points={pts(P(X, v0, z0), P(X, v1, z0), P(X, v1, z0 + 6), P(X, v0, z0 + 6))} fill={WIN_FILL[s]} />);
    }
  }
  const top = pts(P(x, y, h), P(X, y, h), P(X, Y, h), P(x, Y, h));
  return (
    <g>
      <polygon points={pts(P(x, Y, 0), P(X, Y, 0), P(X, Y, h), P(x, Y, h))} fill="#f3efe6" stroke="rgba(17,26,46,.25)" strokeWidth={0.6} />
      <polygon points={pts(P(X, y, 0), P(X, Y, 0), P(X, Y, h), P(X, y, h))} fill="#dcd6c9" stroke="rgba(17,26,46,.25)" strokeWidth={0.6} />
      {wins}
      {b.kind === "house" ? (
        <>
          <polygon points={pts(P(x, Y, h), P(X, Y, h), P(x + w / 2, y + d / 2, h + 10))} fill={roof} />
          <polygon points={pts(P(X, y, h), P(X, Y, h), P(x + w / 2, y + d / 2, h + 10))} fill={roof} opacity={0.78} />
        </>
      ) : (
        <polygon points={top} fill={roof} stroke="rgba(17,26,46,.25)" strokeWidth={0.6} />
      )}
    </g>
  );
}

function buildDistrict(px: number, py: number, d0: number): Bldg[] {
  const r = rng(100 + d0);
  const out: Bldg[] = [];
  for (let i = 0; i < 3; i++)
    for (let j = 0; j < 3; j++) {
      if (r() < 0.22) continue;
      const k = r();
      const kind = k < 0.45 ? "house" : k < 0.85 ? "block" : "tower";
      const size = kind === "house" ? 1.1 : kind === "block" ? 1.5 : 1.2;
      const h = kind === "house" ? 15 : kind === "block" ? 28 + Math.floor(r() * 2) * 11 : 62;
      out.push({ x: px + i * 2 + (2 - size) / 2, y: py + j * 2 + (2 - size) / 2, w: size, d: size, h, kind, d0, seed: d0 * 31 + i * 7 + j });
    }
  return out;
}

export function SceneBoard() {
  const parcels = [
    { px: 0, py: 0, t: 0, name: "Landlord A" },
    { px: 7, py: 0, t: 1, name: "Landlord B" },
    { px: 0, py: 7, t: 2, name: "Landlord C" },
    { px: 7, py: 7, t: 3, name: "Landlord D" },
  ];
  const bldgs = parcels.flatMap((p, i) => buildDistrict(p.px, p.py, i)).sort((a, b) => a.x + a.y - (b.x + b.y));
  return (
    <svg viewBox="0 0 360 420" className="sk-scene" role="img" aria-label="Sketch of an isometric town board">
      <polygon points={pts(P(-1, -1), P(14, -1), P(14, 14), P(-1, 14))} fill="var(--w-road)" />
      <polygon points={pts(P(-1, 14), P(14, 14), P(14, 14, -8), P(-1, 14, -8))} fill="#c9d2e3" />
      <polygon points={pts(P(14, -1), P(14, 14), P(14, 14, -8), P(14, -1, -8))} fill="#b7c2d8" />
      {parcels.map((p) => {
        const tint = DISTRICT_TINTS[p.t];
        return <polygon key={p.name} points={pts(P(p.px, p.py), P(p.px + 6, p.py), P(p.px + 6, p.py + 6), P(p.px, p.py + 6))} fill={tint.fill} stroke={tint.edge} strokeWidth={1.2} strokeDasharray="3 3" />;
      })}
      {/* Town Hall at the crossing */}
      <g>
        <IsoBox b={{ x: 6.15, y: 6.15, w: 0.7, d: 0.7, h: 16, kind: "house", d0: 9, seed: 5 }} roof="var(--w-gold)" />
      </g>
      {bldgs.map((b, i) => (
        <IsoBox key={i} b={b} roof={DISTRICT_TINTS[b.d0].roof} />
      ))}
      {parcels.map((p) => {
        const [sx, sy] = P(p.px + 0.3, p.py + 0.3);
        return <SignFlag key={p.name} x={sx} y={sy} label={p.name} tint={DISTRICT_TINTS[p.t]} align={p.px > 3 && p.py < 3 ? "right" : "left"} />;
      })}
      <Person {...xy(P(6.5, 3.2))} color="var(--w-wo-progress)" tool />
      <Person {...xy(P(3.4, 6.5))} color="var(--w-wo-assigned)" tool />
      <Person {...xy(P(10.5, 6.5))} color="#5b6b8a" visitor />
      <Alarm {...xy(P(8.6, 9.6, 40))} />
      <Coins {...xy(P(2.6, 2.6, 44))} />
      <g transform={`translate(${P(6.5, 6.5, 30)[0]} ${P(6.5, 6.5, 30)[1]})`}>
        <rect x={-22} y={-14} width={44} height={14} rx={7} fill="var(--w-panel)" stroke="var(--w-navy)" strokeWidth={1} />
        <text y={-4} textAnchor="middle" fontSize={8} fontWeight={700} fill="var(--w-navy)" style={{ fontFamily: "var(--w-font-head)" }}>Town Hall</text>
      </g>
    </svg>
  );
}

function xy([x, y]: Pt) {
  return { x, y };
}

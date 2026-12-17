// Direction B: "Picture Map". Flat top-down, like a picture book map. Each building is a roof tile and each home is a small square on it.
import { Alarm, Coins, DISTRICT_TINTS, Person, rng, winState, type WinState } from "./sketch-kit";

const CELL: Record<WinState, { fill: string; stroke: string }> = {
  lit: { fill: "var(--w-lit)", stroke: "#c98a00" },
  forRent: { fill: "var(--w-panel)", stroke: "var(--w-navy)" },
  movingIn: { fill: "var(--w-panel)", stroke: "var(--w-gold)" },
  down: { fill: "#9b7b55", stroke: "#6b5236" },
};

function Building({ x, y, units, tint, seed }: { x: number; y: number; units: number; tint: (typeof DISTRICT_TINTS)[number]; seed: number }) {
  const cols = units <= 4 ? 2 : units <= 12 ? 4 : 6;
  const rows = Math.ceil(units / cols);
  const c = 6;
  const g = 2;
  const w = cols * (c + g) + 8;
  const h = rows * (c + g) + 14;
  const r = rng(seed);
  return (
    <g transform={`translate(${x} ${y})`}>
      <rect x={2} y={3} width={w} height={h} rx={6} fill="rgba(17,26,46,.12)" />
      <rect width={w} height={h} rx={6} fill="var(--w-panel)" stroke={tint.roof} strokeWidth={2} />
      <rect width={w} height={8} rx={4} fill={tint.roof} />
      {Array.from({ length: units }, (_, i) => {
        const s = winState(r());
        const cx = 5 + (i % cols) * (c + g);
        const cy = 11 + Math.floor(i / cols) * (c + g);
        return <rect key={i} x={cx} y={cy} width={c} height={c} rx={1.5} fill={CELL[s].fill} stroke={CELL[s].stroke} strokeWidth={1} />;
      })}
    </g>
  );
}

function Tree({ x, y }: { x: number; y: number }) {
  return (
    <g transform={`translate(${x} ${y})`}>
      <circle r={6} fill="#8fbf7a" />
      <circle r={3.5} cx={-1.5} cy={-1.5} fill="#a9d293" />
    </g>
  );
}

export function SceneMap() {
  const near = [
    { x: 8, y: 14, t: 1, name: "Landlord B", b: [[10, 14, 4], [48, 14, 12], [10, 62, 2], [48, 74, 24], [104, 18, 6]] },
    { x: 186, y: 14, t: 3, name: "Landlord D", b: [[10, 14, 36], [80, 14, 4], [80, 52, 8], [10, 96, 3], [56, 100, 2]] },
  ] as const;
  const far = [
    { x: 8, y: 220, t: 0, name: "Landlord A" },
    { x: 186, y: 220, t: 2, name: "Landlord C" },
    { x: 8, y: 318, t: 5, name: "Landlord E" },
    { x: 186, y: 318, t: 4, name: "Landlord F" },
  ];
  return (
    <svg viewBox="0 0 360 420" className="sk-scene" role="img" aria-label="Sketch of a flat picture map town">
      <rect width={360} height={420} fill="var(--w-grass)" />
      <rect x={0} y={203} width={360} height={10} fill="var(--w-road)" />
      <rect x={174} y={0} width={10} height={420} fill="var(--w-road)" />
      {near.map((d, i) => {
        const tint = DISTRICT_TINTS[d.t];
        return (
          <g key={d.name} transform={`translate(${d.x} ${d.y})`}>
            <rect width={166} height={182} rx={16} fill={tint.fill} stroke={tint.edge} strokeWidth={1.4} strokeDasharray="4 3" />
            <g transform="translate(10 -9)">
              <rect width={d.name.length * 6 + 16} height={18} rx={9} fill={tint.edge} />
              <text x={8} y={12.5} fontSize={9.5} fontWeight={700} fill="#fff" style={{ fontFamily: "var(--w-font-head)" }}>{d.name}</text>
            </g>
            {d.b.map(([bx, by, u], j) => (
              <Building key={j} x={bx} y={by} units={u} tint={tint} seed={i * 50 + j} />
            ))}
            <Tree x={150} y={160} />
            <Tree x={138} y={168} />
          </g>
        );
      })}
      {far.map((d) => {
        const tint = DISTRICT_TINTS[d.t];
        return (
          <g key={d.name} transform={`translate(${d.x} ${d.y})`}>
            <rect width={166} height={86} rx={16} fill={tint.fill} stroke={tint.edge} strokeWidth={1.4} />
            <rect x={12} y={30} width={142} height={44} rx={10} fill={tint.roof} opacity={0.9} />
            <text x={12} y={20} fontSize={10} fontWeight={700} fill="#111a2e" style={{ fontFamily: "var(--w-font-head)" }}>{d.name}</text>
            <text x={22} y={50} fontSize={9} fill="#fff" style={{ fontFamily: "var(--w-font-text)" }}>Zoomed out:</text>
            <text x={22} y={64} fontSize={9} fill="#fff" style={{ fontFamily: "var(--w-font-num)" }}>— homes · — open</text>
          </g>
        );
      })}
      <Person x={179} y={120} color="var(--w-wo-scheduled)" tool />
      <Person x={60} y={209} color="var(--w-wo-progress)" tool />
      <Person x={280} y={209} color="#5b6b8a" visitor />
      <Alarm x={240} y={40} />
      <Coins x={80} y={60} />
      <g transform="translate(179 208)">
        <circle r={13} fill="var(--w-gold)" stroke="var(--w-navy)" strokeWidth={2} />
        <text y={3.5} textAnchor="middle" fontSize={8} fontWeight={800} fill="#0b2a63" style={{ fontFamily: "var(--w-font-head)" }}>Hall</text>
      </g>
    </svg>
  );
}

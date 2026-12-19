import { memo } from "react";
import { iso, SIDEWALK, type Box, type CityBlock } from "@/lib/world/layout";
import { boxFaces, poly } from "./geometry";

// Parks between landlords: grass, a walking loop, a pond, flower beds and trees, with a few people out walking, some
// with a dog. Scenery only, like the cars: nobody here stands for a resident or anything in the data.

const Z = 1.5;

/** The walking loop of a park, in tiles: a rounded rectangle just inside the grass. */
function loop(b: CityBlock) {
  const m = SIDEWALK + 0.55;
  return { x0: b.x + m, y0: b.y + m, x1: b.x + b.w - m, y1: b.y + b.d - m };
}

/** The pond: an oval in the lower half of the park. */
function pond(b: CityBlock, n = 28): [number, number][] {
  const cx = b.x + b.w / 2;
  const cy = b.y + b.d * 0.64;
  const rx = Math.min(1.05, b.w / 2 - 1.4);
  const ry = Math.min(1.9, b.d * 0.16);
  return Array.from({ length: n }, (_, k) => {
    const a = (k / n) * Math.PI * 2;
    return [cx + Math.cos(a) * rx, cy + Math.sin(a) * ry];
  });
}

/** Tree spots in a park, in tiles. Painted with the buildings, back to front. */
export function parkTrees(b: CityBlock): [number, number][] {
  const L = loop(b);
  const midX = (L.x0 + L.x1) / 2;
  return [
    [L.x0 - 0.2, L.y0 - 0.2],
    [L.x1 + 0.2, L.y0 + 2.2],
    [L.x0 - 0.2, L.y0 + 4.4],
    [L.x1 + 0.2, L.y1 - 0.6],
    [L.x0 - 0.2, L.y1 + 0.2],
    [midX - 0.5, L.y0 + 1.4],
    [midX + 0.6, L.y0 + 3.4],
  ];
}

/** The ground of a park: drawn with the blocks. Far away it is a plain green block. */
export const ParkGround = memo(function ParkGround({ b, near }: { b: CityBlock; near: boolean }) {
  const f = boxFaces(b.x, b.y, b.w, b.d, near ? Z : 6, false);
  const i = SIDEWALK;
  const L = loop(b);
  const at = (x: number, y: number) => iso(x, y, Z);
  return (
    <g aria-hidden>
      <polygon points={f.left} className="wb-curb-l" />
      <polygon points={f.right} className="wb-curb-r" />
      <polygon points={f.top} className={near ? "wb-sidewalk" : "wb-park-far"} />
      {near && (
        <>
          <polygon points={poly(at(b.x + i, b.y + i), at(b.x + b.w - i, b.y + i), at(b.x + b.w - i, b.y + b.d - i), at(b.x + i, b.y + b.d - i))} className="wb-park-grass" />
          <polygon points={poly(at(L.x0, L.y0), at(L.x1, L.y0), at(L.x1, L.y1), at(L.x0, L.y1))} className="wb-park-path" />
          <polygon points={poly(...pond(b).map(([x, y]) => at(x, y)))} className="wb-park-pond" />
          <polygon points={poly(...pond(b, 20).map(([x, y]) => at(b.x + b.w / 2 + (x - b.x - b.w / 2) * 0.6 - 0.15, b.y + b.d * 0.64 + (y - b.y - b.d * 0.64) * 0.55 - 0.25)))} className="wb-park-shine" />
          <Flowers x={(L.x0 + L.x1) / 2} y={L.y0 + 0.6} />
          <Flowers x={L.x1 - 0.1} y={L.y1 - 2.2} />
          <Bench x={L.x0 + 0.05} y={(L.y0 + L.y1) / 2 - 0.4} />
        </>
      )}
    </g>
  );
});

const PETALS = ["wb-fl-a", "wb-fl-b", "wb-fl-c", "wb-fl-d"];

function Flowers({ x, y }: { x: number; y: number }) {
  const spots: [number, number][] = [
    [-0.25, -0.1],
    [0.15, -0.25],
    [0.3, 0.15],
    [-0.1, 0.25],
    [0.05, 0],
  ];
  return (
    <g>
      <ellipse cx={iso(x, y, Z)[0]} cy={iso(x, y, Z)[1]} rx={9} ry={4.5} className="wb-fl-bed" />
      {spots.map(([dx, dy], k) => {
        const [sx, sy] = iso(x + dx, y + dy, Z);
        return <circle key={k} cx={sx} cy={sy - 1} r={1.6} className={PETALS[k % PETALS.length]} />;
      })}
    </g>
  );
}

function Bench({ x, y }: { x: number; y: number }) {
  const f = boxFaces(x, y, 0.22, 0.8, 4, false);
  return (
    <g>
      <polygon points={f.left} className="wb-bench-d" />
      <polygon points={f.right} className="wb-bench-d" />
      <polygon points={f.top} className="wb-bench" />
    </g>
  );
}

const SHIRTS = ["wb-sh-a", "wb-sh-b", "wb-sh-c", "wb-sh-d", "wb-sh-e"];
const SKIN = ["wb-sk-a", "wb-sk-b", "wb-sk-c", "wb-sk-d"];

export function Person({ shirt, skin }: { shirt: number; skin: number }) {
  return (
    <g>
      <ellipse cx={0.6} cy={0.3} rx={2.6} ry={1.1} className="wb-shadow" />
      <rect x={-1.25} y={-4.2} width={1.1} height={4.2} rx={0.5} className="wb-legs" />
      <rect x={0.15} y={-4.2} width={1.1} height={4.2} rx={0.5} className="wb-legs" />
      <rect x={-1.9} y={-8.8} width={3.8} height={5.2} rx={1.7} className={SHIRTS[shirt % SHIRTS.length]} />
      <circle cy={-10.6} r={1.8} className={SKIN[skin % SKIN.length]} />
    </g>
  );
}

function Dog({ coat }: { coat: number }) {
  const c = coat % 2 === 0 ? "wb-dog-a" : "wb-dog-b";
  return (
    <g>
      <ellipse cx={0.4} cy={0.2} rx={2.4} ry={0.9} className="wb-shadow" />
      <rect x={-1.6} y={-1.6} width={0.7} height={1.6} rx={0.3} className={c} />
      <rect x={0.9} y={-1.6} width={0.7} height={1.6} rx={0.3} className={c} />
      <ellipse cy={-2.4} rx={2.3} ry={1.25} className={c} />
      <circle cx={2.1} cy={-3.4} r={1.15} className={c} />
      <path d="M-2.2 -2.8 l-1 -1.1" className="wb-dog-tail" />
    </g>
  );
}

function hash(n: number) {
  let h = Math.imul(n ^ 0x9e3779b9, 0x85ebca6b);
  h ^= h >>> 13;
  h = Math.imul(h, 0xc2b2ae35);
  h ^= h >>> 16;
  return (h >>> 0) / 4294967296;
}

/** People out for a walk on the park loops near the camera. moving off (or reduced motion): they stand still. */
export const Walkers = memo(function Walkers({ parks, view, moving }: { parks: CityBlock[]; view: Box; moving: boolean }) {
  return (
    <g aria-hidden>
      {parks.map((b, k) => {
        const [sx0] = iso(b.x, b.y + b.d);
        const [sx1] = iso(b.x + b.w, b.y);
        const [, sy0] = iso(b.x, b.y);
        const [, sy1] = iso(b.x + b.w, b.y + b.d);
        if (sx1 < view.x0 || sx0 > view.x1 || sy1 < view.y0 || sy0 > view.y1) return null;
        const L = loop(b);
        const pts = [iso(L.x0, L.y0, Z), iso(L.x1, L.y0, Z), iso(L.x1, L.y1, Z), iso(L.x0, L.y1, Z)];
        const d = `M${pts.map((p) => `${p[0].toFixed(1)} ${p[1].toFixed(1)}`).join(" L")} Z`;
        const lap = 2 * (L.x1 - L.x0 + L.y1 - L.y0) / 0.32; // seconds for one lap at an easy stroll
        const who = 2 + Math.floor(hash(k * 7 + 1) * 2);
        return (
          <g key={k}>
            {Array.from({ length: who }, (_, j) => {
              const r = hash(k * 31 + j * 7 + 3);
              const back = j % 2 === 1; // every other walker goes the other way round
              const start = r * lap;
              const dog = hash(k * 13 + j) < 0.5;
              const dur = lap * (0.9 + hash(k + j * 5) * 0.3);
              const still = (frac: number, dx = 0) => {
                const p = pts[Math.min(3, Math.floor(frac * 4))];
                return `translate(${p[0] + dx} ${p[1] + dx * 0.3})`;
              };
              return (
                <g key={j}>
                  {dog && (
                    <g transform={moving ? undefined : still(r, 4.5)}>
                      {moving && <animateMotion dur={`${dur}s`} begin={`${-start + 1.6}s`} repeatCount="indefinite" path={d} keyPoints={back ? "1;0" : "0;1"} keyTimes="0;1" calcMode="linear" />}
                      <Dog coat={k + j} />
                    </g>
                  )}
                  <g transform={moving ? undefined : still(r)}>
                    {moving && <animateMotion dur={`${dur}s`} begin={`${-start}s`} repeatCount="indefinite" path={d} keyPoints={back ? "1;0" : "0;1"} keyTimes="0;1" calcMode="linear" />}
                    <Person shirt={k + j * 2} skin={k * 3 + j} />
                  </g>
                </g>
              );
            })}
          </g>
        );
      })}
    </g>
  );
});

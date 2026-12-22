import "server-only";
import { asyncBufferFromUrl, parquetMetadataAsync, parquetRead, type AsyncBuffer, type FileMetaData } from "hyparquet";
import { compressors } from "hyparquet-compressors";
import type { Pool } from "pg";
import { worldPool } from "../db";
import { meters } from "./find-building";
import { houseNumber, numberMatches } from "./house-number";
import { streetKey, streetOf } from "./overpass";

/*
 * Overture Maps' open address points: each US address the counties and states publish, at its own spot (most often
 * the front door or the lot). World reads only what it needs: the files' footers once per Overture release (kept as a
 * small index of which part of each file covers which area), then the one part of one file around an address.
 * Nothing is sent to Overture: the files are public and read by byte ranges.
 */

const HOST = "https://overturemaps-us-west-2.s3.us-west-2.amazonaws.com";
const ADDRESSES = "theme=addresses/type=address/";
/** How far from where the address geocoded its own point may stand (meters). */
const AROUND = 400;
/** Two points for one address farther apart than this are two places: nothing is picked (meters). */
const SAME_PLACE = 150;
/** The release is checked again after this long. */
const RELEASE_MS = 24 * 3_600_000;
/** At most this many parts are read for one address; more means the index is not what World expects. */
const MAX_PARTS = 4;

type Fetch = (url: string, init?: RequestInit) => Promise<Response>;

export interface AddressPoint {
  number: string;
  street: string;
  lng: number;
  lat: number;
}

/** One part (row group) of a file: the area its points cover and where its rows start. */
type Part = [xmin: number, xmax: number, ymin: number, ymax: number, start: number, rows: number];
interface FileIndex {
  key: string;
  size: number;
  parts: Part[];
}

/**
 * The address's own point among Overture's: same house number and same street, within 400 meters of where the address
 * geocoded. null: none, or the matches stand in places too far apart to be one building.
 */
export function matchOverture(points: AddressPoint[], address: string, near: { lat: number; lng: number }): { lat: number; lng: number } | null {
  const number = houseNumber(address);
  const street = streetOf(address);
  if (!number || !street) return null;
  const want = streetKey(street);
  const here: [number, number] = [near.lng, near.lat];
  const hits = points
    .filter((p) => p.number && p.street && numberMatches(p.number, number) && streetKey(p.street) === want)
    .map((p) => ({ p, far: meters([p.lng, p.lat], here) }))
    .filter((h) => h.far <= AROUND)
    .sort((a, b) => a.far - b.far);
  if (!hits.length) return null;
  const first = hits[0]!.p;
  if (hits.some((h) => meters([h.p.lng, h.p.lat], [first.lng, first.lat]) > SAME_PLACE)) return null;
  return { lat: first.lat, lng: first.lng };
}

/** The area around a spot, in degrees: west, east, south, north. */
export function boxAround(at: { lat: number; lng: number }, m = AROUND): [number, number, number, number] {
  const dLat = m / 110_540;
  const dLng = m / (111_320 * Math.cos((at.lat * Math.PI) / 180));
  return [at.lng - dLng, at.lng + dLng, at.lat - dLat, at.lat + dLat];
}

/** The parts of the index whose area meets the box. */
export function partsIn(index: FileIndex[], box: [number, number, number, number]): { file: FileIndex; part: Part }[] {
  const [w, e, s, n] = box;
  const out: { file: FileIndex; part: Part }[] = [];
  for (const file of index) for (const part of file.parts) if (part[0] <= e && part[1] >= w && part[2] <= n && part[3] >= s) out.push({ file, part });
  return out;
}

/** The newest complete release in a bucket listing: names like release/2026-12-16.0/. */
export function newestRelease(names: string[]): string[] {
  return names.filter((n) => /^release\/\d{4}-\d{2}-\d{2}\.\d+\/$/.test(n)).sort((a, b) => b.localeCompare(a, "en", { numeric: true }));
}

/** Keys and sizes from an S3 ListObjectsV2 answer, the folders, and the token for the next page. */
export function readListing(xml: string): { keys: { key: string; size: number }[]; folders: string[]; next: string | null } {
  const keys = [...xml.matchAll(/<Contents>([\s\S]*?)<\/Contents>/g)].flatMap((m) => {
    const key = /<Key>([^<]+)<\/Key>/.exec(m[1]!)?.[1];
    const size = Number(/<Size>(\d+)<\/Size>/.exec(m[1]!)?.[1]);
    return key && Number.isFinite(size) ? [{ key: decodeXml(key), size }] : [];
  });
  const folders = [...xml.matchAll(/<CommonPrefixes>\s*<Prefix>([^<]+)<\/Prefix>/g)].map((m) => decodeXml(m[1]!));
  const truncated = /<IsTruncated>true<\/IsTruncated>/.test(xml);
  const next = truncated ? (/<NextContinuationToken>([^<]+)<\/NextContinuationToken>/.exec(xml)?.[1] ?? null) : null;
  return { keys, folders, next: next ? decodeXml(next) : null };
}

const decodeXml = (s: string) => s.replace(/&amp;/g, "&").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, '"').replace(/&apos;/g, "'");

/** One file's parts from its footer: the area of each part from its own statistics. */
export function indexOf(md: FileMetaData): Part[] {
  const parts: Part[] = [];
  let start = 0;
  for (const g of md.row_groups) {
    const col = (name: string) => g.columns.find((c) => c.meta_data?.path_in_schema.join(".") === name)?.meta_data?.statistics;
    const x = col("bbox.xmin"), y = col("bbox.ymin");
    const rows = Number(g.num_rows);
    const nums = [x?.min_value, x?.max_value, y?.min_value, y?.max_value].map(Number);
    // A part without its area is kept as covering everything: it is read only if nothing else is.
    parts.push(nums.every(Number.isFinite) ? [nums[0]!, nums[1]!, nums[2]!, nums[3]!, start, rows] : [-180, 180, -90, 90, start, rows]);
    start += rows;
  }
  return parts;
}

const shared = globalThis as typeof globalThis & {
  __pestaWorldOverture?: {
    release: string | null;
    checked: number;
    index: FileIndex[] | null;
    building: Promise<FileIndex[] | null> | null;
    footers: { key: string; md: FileMetaData; file: AsyncBuffer }[];
    queue: Promise<unknown>;
  };
};
const state = () => (shared.__pestaWorldOverture ??= { release: null, checked: 0, index: null, building: null, footers: [], queue: Promise.resolve() });

const TABLE = `CREATE TABLE IF NOT EXISTS world_overture_index (release text PRIMARY KEY, files jsonb NOT NULL, made_at timestamptz NOT NULL DEFAULT now())`;

async function savedIndex(pool: Pool | null, release: string): Promise<FileIndex[] | null> {
  if (!pool) return null;
  try {
    await pool.query(TABLE);
    const r = await pool.query<{ files: FileIndex[] }>("SELECT files FROM world_overture_index WHERE release = $1", [release]);
    return r.rows[0]?.files ?? null;
  } catch {
    return null;
  }
}

async function saveIndex(pool: Pool | null, release: string, files: FileIndex[]) {
  if (!pool) return;
  try {
    await pool.query(TABLE);
    await pool.query("INSERT INTO world_overture_index (release, files) VALUES ($1, $2) ON CONFLICT (release) DO UPDATE SET files = EXCLUDED.files, made_at = now()", [release, JSON.stringify(files)]);
    // Older releases are not read again.
    await pool.query("DELETE FROM world_overture_index WHERE release <> $1", [release]);
  } catch {
    // Kept in memory; built again after a restart.
  }
}

async function list(get: Fetch, prefix: string, folders: boolean): Promise<ReturnType<typeof readListing>> {
  const all: ReturnType<typeof readListing> = { keys: [], folders: [], next: null };
  let token: string | null = null;
  for (let page = 0; page < 20; page++) {
    const q = `list-type=2&prefix=${encodeURIComponent(prefix)}${folders ? "&delimiter=%2F" : ""}${token ? `&continuation-token=${encodeURIComponent(token)}` : ""}`;
    const res = await get(`${HOST}/?${q}`, { signal: AbortSignal.timeout(20_000) });
    if (!res.ok) throw new Error("listing");
    const one = readListing(await res.text());
    all.keys.push(...one.keys);
    all.folders.push(...one.folders);
    token = one.next;
    if (!token) break;
  }
  return all;
}

/** The index of the newest release with address files: from memory, else the database, else built from the footers. */
async function currentIndex(get: Fetch, pool: Pool | null): Promise<FileIndex[] | null> {
  const s = state();
  if (s.index && Date.now() - s.checked < RELEASE_MS) return s.index;
  s.building ??= (async () => {
    try {
      const releases = newestRelease((await list(get, "release/", true)).folders);
      for (const release of releases.slice(0, 2)) {
        const files = (await list(get, `${release}${ADDRESSES}`, false)).keys.filter((k) => k.key.endsWith(".parquet"));
        if (!files.length) continue;
        if (s.release === release && s.index) {
          s.checked = Date.now();
          return s.index;
        }
        let index = await savedIndex(pool, release);
        if (!index) {
          index = [];
          // Four footers at a time: each is under a megabyte.
          for (let i = 0; i < files.length; i += 4) {
            const got = await Promise.all(
              files.slice(i, i + 4).map(async (f) => {
                const md = await parquetMetadataAsync(await fileOf(get, f.key, f.size));
                return { key: f.key, size: f.size, parts: indexOf(md) };
              }),
            );
            index.push(...got);
          }
          await saveIndex(pool, release, index);
          console.info(`[overture] address index made for ${release.slice(8, -1)}: ${files.length} files`);
        }
        Object.assign(s, { release, index, checked: Date.now(), footers: [] });
        return index;
      }
      return null;
    } finally {
      s.building = null;
    }
  })();
  return s.building;
}

async function fileOf(get: Fetch, key: string, size: number): Promise<AsyncBuffer> {
  const timed: Fetch = (url, init) => get(url, { ...init, signal: AbortSignal.timeout(30_000) });
  return asyncBufferFromUrl({ url: `${HOST}/${key}`, byteLength: size, fetch: timed as typeof fetch });
}

/** A file's footer, kept for the last two files read: an address's neighbors are usually in the same file. */
async function footerOf(get: Fetch, f: FileIndex): Promise<{ md: FileMetaData; file: AsyncBuffer }> {
  const s = state();
  const kept = s.footers.find((x) => x.key === f.key);
  if (kept) return kept;
  const file = await fileOf(get, f.key, f.size);
  const md = await parquetMetadataAsync(file);
  s.footers = [{ key: f.key, md, file }, ...s.footers].slice(0, 2);
  return { md, file };
}

async function pointsIn(get: Fetch, f: FileIndex, part: Part, box: [number, number, number, number]): Promise<AddressPoint[]> {
  const { md, file } = await footerOf(get, f);
  const [w, e, so, n] = box;
  const out: AddressPoint[] = [];
  await parquetRead({
    file,
    metadata: md,
    compressors,
    columns: ["number", "street", "bbox"],
    rowStart: part[4],
    rowEnd: part[4] + part[5],
    rowFormat: "object",
    onComplete: (rows) => {
      for (const r of rows as { number?: string; street?: string; bbox?: { xmin: number; ymin: number } }[]) {
        const x = r.bbox?.xmin, y = r.bbox?.ymin;
        if (typeof x === "number" && typeof y === "number" && x >= w && x <= e && y >= so && y <= n && r.number && r.street) out.push({ number: r.number, street: r.street, lng: x, lat: y });
      }
    },
  });
  return out;
}

/**
 * The address's own point from Overture's open address data: same house number and same street, near where the address
 * geocoded. null: Overture has no such point there. "failed": the files could not be read just now.
 * One address at a time, so a big portfolio never holds more than a part of a file in memory.
 */
export async function overturePoint(address: string, near: { lat: number; lng: number }, opts: { fetch?: Fetch; env?: NodeJS.ProcessEnv } = {}): Promise<{ lat: number; lng: number } | null | "failed"> {
  const env = opts.env ?? process.env;
  if (env.WORLD_OVERTURE === "off") return null;
  if (!houseNumber(address) || !streetOf(address)) return null;
  const get = opts.fetch ?? fetch;
  const s = state();
  const run = s.queue.then(async () => {
    try {
      const index = await currentIndex(get, worldPool(env));
      if (!index) return "failed" as const;
      const box = boxAround(near);
      const parts = partsIn(index, box);
      if (parts.length > MAX_PARTS) return "failed" as const;
      const points: AddressPoint[] = [];
      for (const { file, part } of parts) points.push(...(await pointsIn(get, file, part, box)));
      return matchOverture(points, address, near);
    } catch {
      return "failed" as const;
    }
  });
  s.queue = run.catch(() => undefined);
  return run;
}

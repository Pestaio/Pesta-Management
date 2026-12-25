// Photos and short videos a resident sends an agent (Joy, Sarah or Mike) with a message, so the agent sees what they
// mean. With Mike they make a repair or an emergency a work order at once. A vendor's photo of their bill goes the same way, to the office's Vendor Bills. The phone shrinks each photo before it is sent, which also drops where it was taken.
// World keeps the file and hands the console a link (console asks 26 and 39); the agent reads it in the console. World itself
// never looks inside a photo or video, and never says what one shows.

export type MediaKind = "photo" | "video";

/** Who sent a file: a resident for an agent, or a vendor with their bill. */
export interface MediaOwner {
  kind: "resident" | "vendor";
  id: string;
}

export const MEDIA_LIMITS = {
  /** A photo after the phone shrank it. */
  photoBytes: 5_000_000,
  /** The longest side of a photo, in pixels, after the phone shrank it. */
  photoSide: 1600,
  videoBytes: 40_000_000,
  videoSeconds: 20,
  /** On one message. */
  photos: 3,
  videos: 1,
  /** Sent by one resident in one hour, used or not. */
  perHour: 15,
} as const;

/** A file as a request shows it: where to open it. Never the resident's file name. */
export interface MediaView {
  id: string;
  kind: MediaKind;
  url: string;
}

const starts = (b: Uint8Array, at: number, s: string) => s.split("").every((c, i) => b[at + i] === c.charCodeAt(0));

/**
 * What the file really is, from its first bytes, never from its name or what the browser says. Photos: JPEG, PNG or
 * WebP. Videos: MP4 or QuickTime (what phones record) or WebM. Anything else: null.
 */
export function sniffMedia(b: Uint8Array): { kind: MediaKind; type: string } | null {
  if (b.length < 16) return null;
  if (b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) return { kind: "photo", type: "image/jpeg" };
  if (b[0] === 0x89 && starts(b, 1, "PNG")) return { kind: "photo", type: "image/png" };
  if (starts(b, 0, "RIFF") && starts(b, 8, "WEBP")) return { kind: "photo", type: "image/webp" };
  if (b[0] === 0x1a && b[1] === 0x45 && b[2] === 0xdf && b[3] === 0xa3) return { kind: "video", type: "video/webm" };
  if (starts(b, 4, "ftyp")) {
    const brand = String.fromCharCode(...b.slice(8, 12));
    if (brand === "qt  ") return { kind: "video", type: "video/quicktime" };
    if (/^(isom|iso[2-6]|mp4[12]|avc1|M4V |MSNV|3gp[4-6])$/.test(brand)) return { kind: "video", type: "video/mp4" };
  }
  return null;
}

/** "2 photos and a video", for the request's line of what came with it. */
export function mediaWords(kinds: MediaKind[]): string {
  const p = kinds.filter((k) => k === "photo").length;
  const v = kinds.filter((k) => k === "video").length;
  const one = (n: number, word: string) => (n === 1 ? `a ${word}` : `${n} ${word}s`);
  return [p ? one(p, "photo") : "", v ? one(v, "video") : ""].filter(Boolean).join(" and ");
}

/** Where the console fetches a file, with its own key (console ask 26). */
export const consoleMediaPath = (id: string) => `/world/api/media/${id}`;
/** Where the office opens a file. */
export const officeMediaPath = (id: string) => `/world/media/${id}`;
/** Where the resident who sent it opens it again. */
export const residentMediaPath = (id: string, as: string | null) => `/world/resident/media/${id}${as ? `?as=${encodeURIComponent(as)}` : ""}`;

/** A file id World made: only these are looked up. */
export const MEDIA_ID = /^m-[0-9a-f-]{36}$/;

/**
 * The answer for a file, whole or the part a video player asks for (Safari plays a video only this way). Shown in the
 * page, never run: a file can't hold a script that runs on World's own address.
 */
export function mediaResponse(file: { type: string; bytes: Uint8Array }, range: string | null): Response {
  const size = file.bytes.length;
  const base = {
    "Content-Type": file.type,
    "Cache-Control": "private, max-age=3600",
    "Content-Security-Policy": "default-src 'none'; sandbox",
    "Content-Disposition": "inline",
    "Accept-Ranges": "bytes",
  };
  const m = range ? /^bytes=(\d*)-(\d*)$/.exec(range.trim()) : null;
  if (m && (m[1] || m[2])) {
    // "bytes=100-199", "bytes=100-" (to the end) or "bytes=-500" (the last 500).
    const start = m[1] ? Number(m[1]) : Math.max(0, size - Number(m[2]));
    const end = m[1] && m[2] ? Math.min(Number(m[2]), size - 1) : size - 1;
    if (start > end || start >= size) return new Response(null, { status: 416, headers: { ...base, "Content-Range": `bytes */${size}` } });
    const part = file.bytes.slice(start, end + 1);
    return new Response(part, { status: 206, headers: { ...base, "Content-Length": String(part.length), "Content-Range": `bytes ${start}-${end}/${size}` } });
  }
  return new Response(file.bytes.slice(), { status: 200, headers: { ...base, "Content-Length": String(size) } });
}

/** A file not found, not theirs, or not set up: the same plain answer, so nobody can tell which. */
export const noMedia = () => new Response("Not found", { status: 404, headers: { "Content-Type": "text/plain", "Cache-Control": "no-store" } });

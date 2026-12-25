import { afterEach, describe, expect, it, vi } from "vitest";
import { GET } from "@/app/(world)/world/api/console/outbox/route";
import { DemoSource } from "@/lib/world/demo-source";
import { mediaResponse, sniffMedia } from "@/lib/world/media";

const src = new DemoSource();
const JPEG = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, ...new Array(60).fill(7)]);
const MP4 = new Uint8Array([0, 0, 0, 24, ..."ftypisom".split("").map((c) => c.charCodeAt(0)), ...new Array(60).fill(1)]);

const residentOf = async (m: string) => {
  const r = await src.residents("demo-org");
  if (!r.ok) throw new Error(r.missing);
  return r.value.find((x) => x.managerId === m)!;
};

describe("photos and videos for the agents", () => {
  it("knows a file by its bytes, never by its name", () => {
    expect(sniffMedia(JPEG)).toEqual({ kind: "photo", type: "image/jpeg" });
    expect(sniffMedia(MP4)).toEqual({ kind: "video", type: "video/mp4" });
    expect(sniffMedia(new TextEncoder().encode("<html><script>alert(1)</script></html>"))).toBeNull();
  });

  it("answers part of a video when the player asks", async () => {
    const res = mediaResponse({ type: "video/mp4", bytes: MP4 }, "bytes=10-19");
    expect(res.status).toBe(206);
    expect(res.headers.get("content-range")).toBe(`bytes 10-19/${MP4.length}`);
    expect((await res.arrayBuffer()).byteLength).toBe(10);
    expect(mediaResponse({ type: "video/mp4", bytes: MP4 }, "bytes=999-").status).toBe(416);
    expect(mediaResponse({ type: "image/jpeg", bytes: JPEG }, null).headers.get("content-security-policy")).toContain("sandbox");
  });

  it("sends the files with the message to Mike only, shows them to the office and the resident, and gives the console a link", async () => {
    const r = await residentOf("pm-4");
    const bad = await src.saveResidentMedia("demo-org", { residentId: r.id, bytes: new TextEncoder().encode("not a photo at all, just some text") });
    expect(bad.ok).toBe(false);
    const photo = await src.saveResidentMedia("demo-org", { residentId: r.id, bytes: JPEG });
    const video = await src.saveResidentMedia("demo-org", { residentId: r.id, bytes: MP4 });
    if (!photo.ok || !video.ok) throw new Error("not saved");
    expect(photo.value.kind).toBe("photo");
    expect(video.value.kind).toBe("video");

    // Not someone else's files.
    const other = await residentOf("pm-5");
    expect((await src.residentAsk("demo-org", { residentId: other.id, about: "fix", text: "Leak", media: [photo.value.id] })).ok).toBe(false);

    // A photo can say it all: no words needed.
    const sent = await src.residentAsk("demo-org", { residentId: r.id, about: "fix", text: "", media: [photo.value.id, video.value.id] });
    if (!sent.ok) throw new Error(sent.problem);
    expect(sent.value.done).toBe("Sent to Mike with your photo and a video. He opens a work order and sends someone to fix it. Every step shows here, under My requests.");
    // Sent once only.
    expect((await src.residentAsk("demo-org", { residentId: r.id, about: "fix", text: "Again", media: [photo.value.id] })).ok).toBe(false);

    const portal = await src.residentPortal("demo-org", r.id);
    if (!portal.ok) throw new Error(portal.missing);
    const mine = portal.value.open.find((q) => q.files?.length)!;
    expect(mine.title).toBeTruthy();
    expect(mine.files!.map((f) => f.kind)).toEqual(["photo", "video"]);
    expect(mine.files![0].url).toBe(`/world/resident/media/${photo.value.id}`);
    expect(mine.title).toBe("Repair, see the photo");
    expect(mine.next).toBe("Waiting for Mike to open the work order.");

    const file = await src.media("demo-org", photo.value.id);
    expect(file.ok && file.value.owner).toEqual({ kind: "resident", id: r.id });
    expect((await src.media("other-org", photo.value.id)).ok).toBe(false);

    process.env.PESTA_WORLD_INTAKE_SECRET = "k".repeat(40);
    process.env.PESTA_WORLD_PASSWORD = "a test password only";
    process.env.PESTA_WORLD_INTAKE_ORG = "demo-org";
    const res = await GET(new Request("http://x/world/api/console/outbox?since=2000-01-01T00:00:00Z", { headers: { authorization: `Bearer ${"k".repeat(40)}` } }));
    const ask = ((await res.json()).assignments as Record<string, unknown>[]).find((a) => a.kind === "resident_request" && (a.media as unknown[] | undefined)?.length);
    expect(ask).toMatchObject({ about: "fix", text: "Sent a photo and a video.", open_work_order: true, problem: null, media: [{ kind: "photo", content_type: "image/jpeg", url: `/world/api/media/${photo.value.id}` }, { kind: "video", content_type: "video/mp4" }] });
  });

  it("lets a resident show Sarah or Joy a photo too, without a work order", async () => {
    const r = await residentOf("pm-5");
    const photo = await src.saveResidentMedia("demo-org", { residentId: r.id, bytes: JPEG });
    if (!photo.ok) throw new Error("not saved");
    const sent = await src.residentAsk("demo-org", { residentId: r.id, about: "other", text: "", media: [photo.value.id] });
    if (!sent.ok) throw new Error(sent.problem);
    expect(sent.value.done).toBe("Sent to Joy with your photo. The answer shows here, under My requests.");
    // What needs fixing is for Mike only.
    expect((await src.residentAsk("demo-org", { residentId: r.id, about: "rent", text: "About rent", problem: "leak" })).ok).toBe(false);

    const portal = await src.residentPortal("demo-org", r.id);
    if (!portal.ok) throw new Error(portal.missing);
    const mine = portal.value.open.find((q) => q.files?.some((f) => f.id === photo.value.id))!;
    expect(mine.title).toBe("See the photo");
    expect(mine.next).toBe("Waiting for Joy to answer.");
  });

  afterEach(() => vi.useRealTimers());

  it("opens a work order from the photo at once, named by what the resident tapped, and Mike starts on it", async () => {
    const r = await residentOf("pm-3");
    const photo = await src.saveResidentMedia("demo-org", { residentId: r.id, bytes: JPEG });
    if (!photo.ok) throw new Error("not saved");
    // Only a tap from the list, and only for a repair or an emergency.
    expect((await src.residentAsk("demo-org", { residentId: r.id, about: "fix", text: "", media: [photo.value.id], problem: "nope" as "leak" })).ok).toBe(false);
    expect((await src.residentAsk("demo-org", { residentId: r.id, about: "rent", text: "About rent", problem: "leak" })).ok).toBe(false);

    const sent = await src.residentAsk("demo-org", { residentId: r.id, about: "emergency", text: "", media: [photo.value.id], problem: "leak" });
    if (!sent.ok) throw new Error(sent.problem);
    expect(sent.value.done).toContain("He opens an emergency work order for water leak and sends help now.");
    const first = await src.residentPortal("demo-org", r.id);
    if (!first.ok) throw new Error(first.missing);
    const q = first.value.open.find((x) => x.files?.length)!;
    expect(q.title).toBe("Emergency: Water leak");
    expect(q.next).toBe("Waiting for Mike to open the work order.");
    expect(JSON.stringify(first.value)).not.toContain("call back");

    // Ten minutes on: Mike opened it, paged the plumber, and help is on the way.
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(Date.now() + 10 * 60_000);
    const later = await src.residentPortal("demo-org", r.id);
    if (!later.ok) throw new Error(later.missing);
    const on = later.value.open.find((x) => x.files?.length)!;
    expect(on.status).toBe("inProgress");
    expect(on.steps.map((e) => e.what).join(" ")).toContain("opened an emergency work order: water leak");
    expect(on.steps.some((e) => e.what.startsWith("Paged the on call plumbing tech at "))).toBe(true);
    expect(on.next).toMatch(/^Waiting for .+ to arrive\.$/);

    process.env.PESTA_WORLD_INTAKE_SECRET = "k".repeat(40);
    process.env.PESTA_WORLD_PASSWORD = "a test password only";
    process.env.PESTA_WORLD_INTAKE_ORG = "demo-org";
    const res = await GET(new Request("http://x/world/api/console/outbox?since=2000-01-01T00:00:00Z", { headers: { authorization: `Bearer ${"k".repeat(40)}` } }));
    const ask = ((await res.json()).assignments as Record<string, unknown>[]).find((a) => a.kind === "resident_request" && a.problem === "Water leak");
    expect(ask).toMatchObject({ about: "emergency", text: "Sent a photo.", open_work_order: true, trade: "plumbing" });
  });
});

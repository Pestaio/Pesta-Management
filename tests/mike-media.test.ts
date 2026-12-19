import { describe, expect, it } from "vitest";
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

describe("photos and videos for Mike", () => {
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

    // Not for Sarah or Joy, and not someone else's files.
    expect((await src.residentAsk("demo-org", { residentId: r.id, about: "rent", text: "About my rent", media: [photo.value.id] })).ok).toBe(false);
    const other = await residentOf("pm-5");
    expect((await src.residentAsk("demo-org", { residentId: other.id, about: "fix", text: "Leak", media: [photo.value.id] })).ok).toBe(false);

    // A photo can say it all: no words needed.
    const sent = await src.residentAsk("demo-org", { residentId: r.id, about: "fix", text: "", media: [photo.value.id, video.value.id] });
    if (!sent.ok) throw new Error(sent.problem);
    expect(sent.value.done).toBe("Sent to Mike with a photo and a video. He looks at them to see what is wrong. Every step shows here, under My requests.");
    // Sent once only.
    expect((await src.residentAsk("demo-org", { residentId: r.id, about: "fix", text: "Again", media: [photo.value.id] })).ok).toBe(false);

    const portal = await src.residentPortal("demo-org", r.id);
    if (!portal.ok) throw new Error(portal.missing);
    const mine = portal.value.open.find((q) => q.files?.length)!;
    expect(mine.title).toBeTruthy();
    expect(mine.files!.map((f) => f.kind)).toEqual(["photo", "video"]);
    expect(mine.files![0].url).toBe(`/world/resident/media/${photo.value.id}`);
    expect(mine.next).toBe("Waiting for Mike to look at the files and open a work order.");

    const file = await src.media("demo-org", photo.value.id);
    expect(file.ok && file.value.owner).toEqual({ kind: "resident", id: r.id });
    expect((await src.media("other-org", photo.value.id)).ok).toBe(false);

    process.env.PESTA_WORLD_INTAKE_SECRET = "k".repeat(40);
    process.env.PESTA_WORLD_PASSWORD = "a test password only";
    process.env.PESTA_WORLD_INTAKE_ORG = "demo-org";
    const res = await GET(new Request("http://x/world/api/console/outbox?since=2000-01-01T00:00:00Z", { headers: { authorization: `Bearer ${"k".repeat(40)}` } }));
    const ask = ((await res.json()).assignments as Record<string, unknown>[]).find((a) => a.kind === "resident_request" && (a.media as unknown[] | undefined)?.length);
    expect(ask).toMatchObject({ about: "fix", text: "Sent a photo and a video.", media: [{ kind: "photo", content_type: "image/jpeg", url: `/world/api/media/${photo.value.id}` }, { kind: "video", content_type: "video/mp4" }] });
  });
});

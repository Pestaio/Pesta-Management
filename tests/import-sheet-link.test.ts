import { describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

const { readSheetLink, sheetId } = await import("@/lib/world/import/sheet-link");

const LINK = "https://docs.google.com/spreadsheets/d/1AbCdEfGhIjKlMnOpQrStUvWxYz0123456789/edit#gid=42";
const reply = (body: BodyInit, type: string, status = 200) => new Response(body, { status, headers: { "content-type": type } });

describe("a Google Sheet link", () => {
  it("knows a sheet link and its tab", () => {
    expect(sheetId(LINK)).toEqual({ id: "1AbCdEfGhIjKlMnOpQrStUvWxYz0123456789", gid: "42" });
    expect(sheetId("https://example.com/spreadsheets/d/1AbCdEfGhIjKlMnOpQrStUvWxYz")).toBeNull();
  });

  it("reads the whole workbook when Google hands it over", async () => {
    const seen: string[] = [];
    const r = await readSheetLink(LINK, (async (u: string) => {
      seen.push(u);
      return reply(new Uint8Array([80, 75, 3, 4]), "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet");
    }) as typeof fetch);
    expect(seen).toEqual(["https://docs.google.com/spreadsheets/d/1AbCdEfGhIjKlMnOpQrStUvWxYz0123456789/export?format=xlsx"]);
    expect(r).toEqual({ ok: true, value: { kind: "xlsx", name: "Google Sheet.xlsx", base64: "UEsDBA==" } });
  });

  it("falls back to the linked tab as CSV, and says so in plain words when the sheet is closed", async () => {
    const csv = await readSheetLink(LINK, (async (u: string) =>
      u.includes("export") ? reply("<html>sign in</html>", "text/html") : reply("Tenant,Unit\nPat Lane,101\n", "text/csv")) as typeof fetch);
    expect(csv).toEqual({ ok: true, value: { kind: "csv", name: "Google Sheet.csv", text: "Tenant,Unit\nPat Lane,101\n" } });
    const shut = await readSheetLink(LINK, (async () => reply("<html>sign in</html>", "text/html")) as typeof fetch);
    expect(shut.ok).toBe(false);
    expect((await readSheetLink("not a link")).ok).toBe(false);
  });
});

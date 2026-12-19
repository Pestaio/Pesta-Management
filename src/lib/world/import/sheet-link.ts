import "server-only";

// A Google Sheet the client shared with "anyone with the link": the whole workbook, every tab, as an Excel file.
// When Google will not hand over the workbook, the one tab in the link as CSV. Read on the server only because the
// browser cannot fetch Google's files itself; the importer reads the bytes in the browser as it reads a picked file.

export type SheetFile = { kind: "xlsx"; name: string; base64: string } | { kind: "csv"; name: string; text: string };

const MAX = 25 * 1024 * 1024;

export function sheetId(link: string): { id: string; gid: string | null } | null {
  const m = link.trim().match(/^https:\/\/docs\.google\.com\/spreadsheets\/d\/([a-zA-Z0-9_-]{20,})/);
  if (!m) return null;
  return { id: m[1], gid: link.match(/[#&?]gid=(\d+)/)?.[1] ?? null };
}

export async function readSheetLink(link: string, fetcher: typeof fetch = fetch): Promise<{ ok: true; value: SheetFile } | { ok: false; problem: string }> {
  const at = sheetId(link);
  if (!at) return { ok: false, problem: "That is not a Google Sheets link. Copy the link from the Share button in the sheet." };
  const base = `https://docs.google.com/spreadsheets/d/${at.id}`;
  const shut = "Google would not hand over this sheet. In the sheet, choose Share, then Anyone with the link, then try again.";
  try {
    const res = await fetcher(`${base}/export?format=xlsx`, { redirect: "follow", signal: AbortSignal.timeout(20_000) });
    const type = res.headers.get("content-type") ?? "";
    if (res.ok && /spreadsheetml|octet-stream/.test(type)) {
      const buf = await res.arrayBuffer();
      if (buf.byteLength > MAX) return { ok: false, problem: "This sheet is too big to read from a link. Download it as an Excel file and drop that in instead." };
      return { ok: true, value: { kind: "xlsx", name: "Google Sheet.xlsx", base64: Buffer.from(buf).toString("base64") } };
    }
    const csv = await fetcher(`${base}/gviz/tq?tqx=out:csv${at.gid ? `&gid=${at.gid}` : ""}`, { redirect: "follow", signal: AbortSignal.timeout(20_000) });
    const text = await csv.text();
    if (!csv.ok || /<html/i.test(text.slice(0, 300))) return { ok: false, problem: shut };
    if (text.length > MAX) return { ok: false, problem: "This sheet is too big to read from a link. Download it as an Excel file and drop that in instead." };
    return { ok: true, value: { kind: "csv", name: "Google Sheet.csv", text } };
  } catch {
    return { ok: false, problem: "The sheet could not be read just now. Try again in a minute." };
  }
}

// Pure, and safe in the browser.

/** Quoted fields, doubled quotes, commas and line breaks inside quotes. keepEmpty: empty lines stay, so a row's place is its line. Pure. */
export function parseCsv(text: string, sep = ",", keepEmpty = false): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let field = "";
  let quoted = false;
  const src = text.replace(/^\uFEFF/, "");
  for (let i = 0; i < src.length; i++) {
    const c = src[i];
    if (quoted) {
      if (c === '"') {
        if (src[i + 1] === '"') {
          field += '"';
          i++;
        } else quoted = false;
      } else field += c;
    } else if (c === '"') quoted = true;
    else if (c === sep) {
      row.push(field);
      field = "";
    } else if (c === "\n" || c === "\r") {
      if (c === "\r" && src[i + 1] === "\n") i++;
      row.push(field);
      field = "";
      if (keepEmpty || row.some((f) => f.trim() !== "")) rows.push(row);
      row = [];
    } else field += c;
  }
  row.push(field);
  if (row.some((f) => f.trim() !== "")) rows.push(row);
  return rows;
}

/** Comma, semicolon or tab, whichever splits the first lines most evenly. */
export function guessSeparator(text: string): string {
  const head = text.replace(/^\uFEFF/, "").split(/\r?\n/).filter((l) => l.trim()).slice(0, 10);
  let best = ",";
  let bestScore = 0;
  for (const sep of [",", ";", "\t"]) {
    const counts = head.map((l) => parseCsv(l, sep)[0]?.length ?? 0);
    const most = Math.max(0, ...counts);
    const score = most > 1 ? counts.filter((c) => c === most).length * most : 0;
    if (score > bestScore) {
      best = sep;
      bestScore = score;
    }
  }
  return best;
}

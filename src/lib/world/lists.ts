import type { Paged } from "./model";

// The office's lists, paged and searched the same way whatever the data comes from (demo data or a client's own).

/** Rows on one page: short enough for a phone. */
export const PAGE_SIZE = 25;

export function paged<T>(all: T[], page: number): Paged<T> {
  const pages = Math.max(1, Math.ceil(all.length / PAGE_SIZE));
  const p = Math.min(Math.max(1, Math.floor(page) || 1), pages);
  return { rows: all.slice((p - 1) * PAGE_SIZE, p * PAGE_SIZE), matching: all.length, page: p, pages };
}

/** Every word of the search must be somewhere in the row's text. */
export function matcher(find: string | null): (text: string) => boolean {
  const words = (find ?? "").toLowerCase().split(/\s+/).filter(Boolean);
  return (text) => {
    const t = text.toLowerCase();
    return words.every((w) => t.includes(w));
  };
}

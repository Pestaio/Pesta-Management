import { notFound } from "next/navigation";

export const metadata = { title: "Page not found · Pesta World", robots: { index: false } };

// Any World address that is not a page (an old link, a typo) shows World's own "not found" page, not a bare 404.
export default function WorldMissingPage() {
  notFound();
}

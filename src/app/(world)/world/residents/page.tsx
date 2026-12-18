import { OfficePage, type OfficeParams } from "../office-page";

export const dynamic = "force-dynamic";
export const metadata = { title: "Residents · Pesta World", robots: { index: false } };

export default async function ResidentsPage({ searchParams }: { searchParams: Promise<OfficeParams> }) {
  return <OfficePage view="residents" params={await searchParams} />;
}

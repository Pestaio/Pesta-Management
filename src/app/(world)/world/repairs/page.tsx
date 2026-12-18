import { OfficePage, type OfficeParams } from "../office-page";

export const dynamic = "force-dynamic";
export const metadata = { title: "Repairs · Pesta World", robots: { index: false } };

export default async function RepairsPage({ searchParams }: { searchParams: Promise<OfficeParams> }) {
  return <OfficePage view="repairs" params={await searchParams} />;
}

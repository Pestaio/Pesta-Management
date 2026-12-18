import { OfficePage, type OfficeParams } from "../office-page";

export const dynamic = "force-dynamic";
export const metadata = { title: "Rent · Pesta World", robots: { index: false } };

export default async function RentPage({ searchParams }: { searchParams: Promise<OfficeParams> }) {
  return <OfficePage view="rent" params={await searchParams} />;
}

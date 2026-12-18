import { OfficePage, type OfficeParams } from "../office-page";

export const dynamic = "force-dynamic";
export const metadata = { title: "Vendors · Pesta World", robots: { index: false } };

export default async function VendorsPage({ searchParams }: { searchParams: Promise<OfficeParams> }) {
  return <OfficePage view="vendors" params={await searchParams} />;
}

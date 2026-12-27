import { TownPage } from "../town-page";

export const metadata = { title: "Landlords · Pesta World", robots: { index: false } };

export default async function WorldLandlordsPage({ searchParams }: { searchParams: Promise<{ pm?: string }> }) {
  const { pm } = await searchParams;
  return <TownPage pm={pm} view="landlords" />;
}

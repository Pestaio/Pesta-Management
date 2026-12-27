import { TownPage } from "../town-page";

export const metadata = { title: "Properties · Pesta World", robots: { index: false } };

export default async function WorldListPage({ searchParams }: { searchParams: Promise<{ pm?: string }> }) {
  const { pm } = await searchParams;
  return <TownPage pm={pm} view="list" />;
}

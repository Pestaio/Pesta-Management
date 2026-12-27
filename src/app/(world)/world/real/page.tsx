import { TownPage } from "../town-page";

export const metadata = { title: "Real map · Pesta World", robots: { index: false } };

export default async function WorldRealPage({ searchParams }: { searchParams: Promise<{ pm?: string }> }) {
  const { pm } = await searchParams;
  return <TownPage pm={pm} view="real" />;
}

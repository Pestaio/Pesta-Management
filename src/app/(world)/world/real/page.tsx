import { TownPage } from "../town-page";

export default async function WorldRealPage({ searchParams }: { searchParams: Promise<{ pm?: string }> }) {
  const { pm } = await searchParams;
  return <TownPage pm={pm} view="real" />;
}

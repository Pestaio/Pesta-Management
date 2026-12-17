import { TownPage } from "../town-page";

export default async function WorldMapPage({ searchParams }: { searchParams: Promise<{ pm?: string }> }) {
  const { pm } = await searchParams;
  return <TownPage pm={pm} view="map" />;
}

import { TownPage } from "./town-page";

export default async function WorldBoardPage({ searchParams }: { searchParams: Promise<{ pm?: string }> }) {
  const { pm } = await searchParams;
  return <TownPage pm={pm} view="board" />;
}

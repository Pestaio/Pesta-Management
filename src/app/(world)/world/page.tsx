import { TownPage } from "./town-page";

export const metadata = { title: "Town board · Pesta World", robots: { index: false } };

export default async function WorldBoardPage({ searchParams }: { searchParams: Promise<{ pm?: string; t?: string; landlord?: string; b?: string }> }) {
  const { pm, t, landlord, b } = await searchParams;
  return <TownPage pm={pm} view="board" want={{ t, landlord, b }} />;
}

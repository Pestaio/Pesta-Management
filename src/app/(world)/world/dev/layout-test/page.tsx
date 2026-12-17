import { TestPage } from "./test-page";

export default async function Page({ searchParams }: { searchParams: Promise<{ pm?: string; n?: string }> }) {
  const { pm, n } = await searchParams;
  return <TestPage pm={pm} n={n} view="board" />;
}

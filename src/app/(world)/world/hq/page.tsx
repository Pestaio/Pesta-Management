import { HqScreen } from "@/components/world/hq/HqScreen";
import { Missing } from "@/components/world/Missing";
import type { HqCompany } from "@/lib/world/model";
import { themeChoice } from "@/lib/world/screen";
import { getSource } from "@/lib/world/source";
import { hqViewer } from "@/lib/world/viewer";

// Pesta HQ (docs/portals.md): Pesta's own team, looking after every property management company. Only a platform admin
// gets in; on demo data, which has no sign-ins, anyone may look, and the screen says so.

export const dynamic = "force-dynamic";
export const metadata = { title: "Pesta HQ · Pesta World", robots: { index: false } };

export default async function HqPage() {
  const viewer = await hqViewer();
  if (!viewer) return <Missing title="Pesta HQ" detail="Pesta HQ is for the Pesta team only." />;
  const theme = await themeChoice();
  const source = await getSource();
  const list = await source.companies();
  if (!list.ok) return <Missing title="Pesta HQ" detail={list.missing} />;
  const companies: HqCompany[] = [];
  for (const c of list.value) {
    const one = await source.hqCompany(c.orgId);
    if (!one.ok) return <Missing title={`Pesta HQ: ${c.name}`} detail={one.missing} />;
    companies.push(one.value);
  }
  return <HqScreen companies={companies} theme={theme} demo={viewer.demo ? { notice: source.notice } : null} />;
}

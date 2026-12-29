import { redirect } from "next/navigation";
import { isConsoleOrg } from "@/lib/world/console/world";
import { Suspense } from "react";
import { BuildingCardHost } from "@/components/world/card/BuildingCardHost";
import { menuLinks } from "@/components/world/menu-links";
import { Missing } from "@/components/world/Missing";
import { readFind, readPage, type ListPlace } from "@/components/world/office/OfficeParts";
import { RentScreen, RepairsScreen, ResidentsScreen, VendorsScreen } from "@/components/world/office/OfficeScreens";
import { TownHeader, type OfficeView } from "@/components/world/TownHeader";
import { WorldShell } from "@/components/world/WorldShell";
import { getCurrentUser } from "@/lib/world/current-user";
import { screenLinks, themeChoice } from "@/lib/world/screen";
import { getSource } from "@/lib/world/source";
import { officeCompany } from "@/lib/world/office-company";
import { NO_COPY } from "@/lib/world/console/repairs";

// The office's lists (docs/plan.md, "The office's lists"): Residents, Repairs, Rent and Vendors, the pages anyone who
// used other property management software looks for first. One manager's town at a time, read through the source,
// searched and paged on the server. Only the office.

export const TITLES: Record<OfficeView, string> = { residents: "Residents", repairs: "Repairs", rent: "Rent", vendors: "Vendors" };

export interface OfficeParams {
  pm?: string;
  find?: string;
  show?: string;
  page?: string;
}

export async function OfficePage({ view, params }: { view: OfficeView; params: OfficeParams }) {
  const title = TITLES[view];
  const user = await getCurrentUser();
  if (user.portal) return <Missing title={title} detail="This is for the office only." />;
  // A real client's World has Repairs and Vendors from its own property system. Residents and Rent wait for the voice
  // console to give tenants and leases (its menu does not show them yet): its board instead.
  if (isConsoleOrg(user.orgId) && (view === "residents" || view === "rent")) redirect("/world");
  const source = await getSource();
  const managers = await source.managers(user.orgId);
  if (!managers.ok) return <Missing title={title} detail={managers.missing} />;
  const current = managers.value.find((m) => m.id === params.pm) ?? managers.value.find((m) => m.id === user.staffId) ?? managers.value[0];
  if (!current) return <Missing title={title} detail="The data has no staff with the property manager role." />;
  const q = { find: readFind(params.find), show: typeof params.show === "string" ? params.show : "all", page: readPage(params.page) };
  const at: ListPlace = { path: `/world/${view}`, pm: current.id, ...q };
  const town = await source.town(user.orgId, current.id);
  if (!town.ok) return <Missing title={title} detail={town.missing} />;
  let body: React.ReactNode;
  if (view === "residents") {
    const d = await source.residentList(user.orgId, current.id, q);
    body = d.ok ? <ResidentsScreen data={d.value} at={{ ...at, page: d.value.page }} /> : <Missing title={title} detail={d.missing} />;
  } else if (view === "repairs") {
    const d = await source.repairList(user.orgId, current.id, q);
    body = d.ok ? <RepairsScreen data={d.value} at={{ ...at, page: d.value.page }} /> : <Missing title={title} detail={d.missing} retry={d.missing !== NO_COPY} />;
  } else if (view === "rent") {
    const d = await source.rent(user.orgId, current.id, q);
    body = d.ok ? <RentScreen data={d.value} at={{ ...at, page: d.value.page }} /> : <Missing title={title} detail={d.missing} />;
  } else {
    const d = await source.vendorList(user.orgId, current.id, q);
    body = d.ok ? <VendorsScreen data={d.value} at={{ ...at, show: d.value.trades.includes(q.show) ? q.show : "all", page: d.value.page }} /> : <Missing title={title} detail={d.missing} retry={d.missing !== NO_COPY} />;
  }
  const theme = await themeChoice();
  const links = screenLinks("/world", managers.value, current.id, view);
  // A real client's World: its own name and menu, no demo notice, and nothing added from here.
  const company = await officeCompany(user.orgId);
  return (
    <WorldShell
      links={menuLinks(current.id)}
      theme={theme}
      company={company}
      add={source.canWrite && !company ? { managerId: current.id, landlords: [...town.value.districts].sort((a, b) => a.name.localeCompare(b.name)).map((d) => ({ id: d.id, name: d.name })) } : undefined}
    >
      <div className="ws ws-office">
        <TownHeader town={town.value} view={view} links={links} theme={theme} menu />
        {source.notice && !company && <p className="ws-notice">{source.notice}</p>}
        <main className="ws-main">
          {body}
          <Suspense fallback={null}>
            <BuildingCardHost town={{ districts: town.value.districts, buildings: town.value.buildings, manager: town.value.manager }} />
          </Suspense>
        </main>
      </div>
    </WorldShell>
  );
}

import { isConsoleOrg } from "@/lib/world/console/world";
import { Missing } from "@/components/world/Missing";
import { PeopleScreen, type PeopleTab } from "@/components/world/people/PeopleScreen";
import { getCurrentUser } from "@/lib/world/current-user";
import { themeChoice } from "@/lib/world/screen";
import { getSource } from "@/lib/world/source";
import { mayKeepLinks } from "@/lib/world/portal-access";
import { portalLinksOn } from "@/lib/world/sign-in";

// People with access (docs/portals.md, "Access"): the property manager gives landlords, vendors and residents their own
// portal, takes back an invite, or turns access off. Only the office: a landlord, vendor or resident never gets here.

export const dynamic = "force-dynamic";
export const metadata = { title: "People with access · Pesta World", robots: { index: false } };

const TABS: PeopleTab[] = ["landlords", "vendors", "residents"];
const PORTAL_OF = { landlords: "landlord", vendors: "vendor", residents: "resident" } as const;

export default async function PeoplePage({ searchParams }: { searchParams: Promise<{ pm?: string; who?: string; find?: string }> }) {
  const { pm, who, find } = await searchParams;
  const user = await getCurrentUser();
  if (user.portal) return <Missing title="People with access" detail="This is for the office only." />;
  const source = await getSource();
  const managers = await source.managers(user.orgId);
  if (!managers.ok) return <Missing title="People with access" detail={managers.missing} />;
  const current = managers.value.find((m) => m.id === pm) ?? managers.value.find((m) => m.id === user.staffId) ?? managers.value[0];
  if (!current) return <Missing title="People with access" detail="The data has no staff with the property manager role." />;

  const asked = TABS.includes(who as PeopleTab) ? (who as PeopleTab) : null;
  const q = typeof find === "string" ? find.replace(/\s+/g, " ").trim().slice(0, 60) : "";
  const people = await source.people(user.orgId, current.id, asked === "residents" && q ? q : null);
  if (!people.ok) return <Missing title="People with access" detail={people.missing} />;
  // Opens on the first list that is open: in a client's World, vendors, while landlords and residents wait.
  const open = TABS.find((k) => !people.value.waiting?.[PORTAL_OF[k]]) ?? "landlords";
  const tab = asked ?? open;
  const pmq = `?pm=${encodeURIComponent(current.id)}`;
  return (
    <PeopleScreen
      people={people.value}
      tab={tab}
      find={q}
      base={`/world/people${pmq}`}
      townHref={`/world${pmq}`}
      theme={await themeChoice()}
      notice={source.name === "demo" && !isConsoleOrg(user.orgId) ? (source.notice ?? null) : null}
      links={portalLinksOn() && mayKeepLinks(user.orgId)}
    />
  );
}

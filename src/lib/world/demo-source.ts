import "server-only";
import type { Loaded, OpsSource } from "./source";
import type { BuildingDetail, WorldManager, WorldTown } from "./model";
import { demoDetail } from "./demo/detail";
import { DEMO_MANAGERS, DEMO_ORG, demoProperty, demoTown } from "./demo/portfolio";

// Made-up data for the made-up company Pesta Property Management, until the Operations contract and the 25K demo
// workbook arrive. Same shapes as the real sources, so every screen works now and nothing changes when the data does.
const WRONG_ORG = "This company has no demo data.";

export class DemoSource implements OpsSource {
  readonly name = "demo" as const;
  readonly notice = "Demo data. Everything here is made up to show how Pesta World works.";

  async managers(orgId: string): Promise<Loaded<WorldManager[]>> {
    if (orgId !== DEMO_ORG) return { ok: false, missing: WRONG_ORG };
    return { ok: true, value: DEMO_MANAGERS };
  }

  async town(orgId: string, managerId: string): Promise<Loaded<WorldTown>> {
    if (orgId !== DEMO_ORG) return { ok: false, missing: WRONG_ORG };
    const t = demoTown(managerId);
    return t ? { ok: true, value: t.town } : { ok: false, missing: "This property manager is not in the demo data." };
  }

  async property(orgId: string, propertyId: string): Promise<Loaded<BuildingDetail>> {
    if (orgId !== DEMO_ORG) return { ok: false, missing: WRONG_ORG };
    const p = demoProperty(propertyId);
    if (!p) return { ok: false, missing: "This building is not in the demo data." };
    const zone = demoTown(p.building.id.split("-p")[0])?.town.timeZone ?? null;
    return { ok: true, value: demoDetail(p, zone) };
  }
}

import "server-only";
import { existsSync } from "node:fs";
import path from "node:path";
import type { Loaded, OpsSource } from "./source";
import type { BuildingDetail, WorldManager, WorldTown } from "./model";

// Reads fixtures/demo/*.json, written by scripts/demo-to-json.ts from the 25K demo workbook.
// The mapping from sheet rows to the town is written once the contract files are in contracts/pesta-ops/.

const DEMO_DIR = path.join(process.cwd(), "fixtures", "demo");
const NOT_LOADED = "The demo data is not loaded yet. It needs the Operations contract files from the console.";

export class FixtureSource implements OpsSource {
  readonly name = "fixture" as const;

  private ready(): boolean {
    return existsSync(path.join(DEMO_DIR, "Properties.json"));
  }

  async managers(orgId: string): Promise<Loaded<WorldManager[]>> {
    void orgId;
    if (!this.ready()) return { ok: false, missing: NOT_LOADED };
    return { ok: false, missing: NOT_LOADED };
  }

  async town(orgId: string, managerId: string): Promise<Loaded<WorldTown>> {
    void orgId;
    void managerId;
    if (!this.ready()) return { ok: false, missing: NOT_LOADED };
    return { ok: false, missing: NOT_LOADED };
  }

  async property(orgId: string, propertyId: string): Promise<Loaded<BuildingDetail>> {
    void orgId;
    void propertyId;
    return { ok: false, missing: NOT_LOADED };
  }
}

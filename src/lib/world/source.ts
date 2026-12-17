import "server-only";
import type { BuildingDetail, WorldManager, WorldTown } from "./model";

// The one door to data. The UI never calls Google or any API directly.
//   DemoSource:    made-up data for Pesta Property Management, until the contract files arrive (now)
//   FixtureSource: the template and the 25K demo JSON, writes in memory (now)
//   SheetSource:   a real Operations sheet over Sheets API v4, server only (next)
//   ConsoleSource: the console's own API and database (at merge)
// Every call takes orgId, so nothing has to be re-plumbed when real logins arrive.
//
// Reads for property, unit and feed, and every write, are added with the generated contract types
// (src/contracts/ops.ts), because their shapes are the sheet's own records.

/** A read either has the data or says plainly why not. Never a made-up stand-in. */
export type Loaded<T> = { ok: true; value: T } | { ok: false; missing: string };

export interface OpsSource {
  readonly name: "demo" | "fixture" | "sheet" | "console";
  /** Said on every screen when set, for example that the data is made up. */
  readonly notice?: string;
  managers(orgId: string): Promise<Loaded<WorldManager[]>>;
  town(orgId: string, managerId: string): Promise<Loaded<WorldTown>>;
  /** One building's card details. */
  property(orgId: string, propertyId: string): Promise<Loaded<BuildingDetail>>;
}

export async function getSource(): Promise<OpsSource> {
  const { FixtureSource } = await import("./fixture-source");
  const fixture = new FixtureSource();
  if (fixture.ready()) return fixture;
  const { DemoSource } = await import("./demo-source");
  return new DemoSource();
}

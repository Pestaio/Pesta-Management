import type { MediaKind, MediaOwner } from "./media";
import "server-only";
import { consoleLeasing } from "./console/leasing";
import { existsSync } from "node:fs";
import path from "node:path";
import type { IdTab, Loaded, NewOwner, NewProperty, OpsSource, Saved } from "./source";
import type { ConsoleEvent } from "./requests/intake";
import type { OutboxItem } from "./requests/outbox";
import { consoleClientPage, consoleClientProfile } from "./console/clients";
import { consoleManagers, consoleNeeds, consoleProperty, consoleTown, consoleWorldStatus, isConsoleOrg } from "./console/world";
import type { CallWords, ClientLeasingView, ConsoleClientPage, ConsoleClientProfile, HqClientCompany, HqHub, HqHubFilter, HqHubSort, HqReason, ConsoleClientCard } from "./model";
import type { ReportData } from "./reports";
import type { OnCallView } from "./on-call";
import { consoleCompany } from "./console/company";
import { consoleCard, consoleHub } from "./console/hub";
import { readSheetLink, type SheetFile } from "./import/sheet-link";
import { consoleCallWords } from "./console/call";
import type { AccessState, LeasingView, HqCompany, OwnerPortal, PeopleAccess, PortalKind, ResidentPortal, VendorPortal } from "./model";
import type { AgentResults, ConsolePull, ConsoleStatus, RentView, RepairList, ResidentList, VendorList, BuildingDetail, NeedItem, WorldManager, WorldTown } from "./model";

// Reads fixtures/demo/*.json, written by scripts/demo-to-json.ts from the 25K demo workbook.
// The mapping from sheet rows to the town is written once the contract files are in contracts/pesta-ops/.

const DEMO_DIR = path.join(process.cwd(), "fixtures", "demo");
const NOT_LOADED = "The demo data is not loaded yet. It needs the Operations contract files from the console.";

export class FixtureSource implements OpsSource {
  readonly name = "fixture" as const;

  /** True once scripts/demo-to-json.ts has written the 25K demo. Until then the made-up DemoSource is used. */
  ready(): boolean {
    return existsSync(path.join(DEMO_DIR, "Properties.json"));
  }

  async managers(orgId: string): Promise<Loaded<WorldManager[]>> {
    if (isConsoleOrg(orgId)) return consoleManagers(orgId);
    void orgId;
    if (!this.ready()) return { ok: false, missing: NOT_LOADED };
    return { ok: false, missing: NOT_LOADED };
  }

  async town(orgId: string, managerId: string): Promise<Loaded<WorldTown>> {
    if (isConsoleOrg(orgId)) return consoleTown(orgId, managerId);
    void orgId;
    void managerId;
    if (!this.ready()) return { ok: false, missing: NOT_LOADED };
    return { ok: false, missing: NOT_LOADED };
  }

  async property(orgId: string, propertyId: string): Promise<Loaded<BuildingDetail>> {
    if (isConsoleOrg(orgId)) return consoleProperty(orgId, propertyId);
    void orgId;
    void propertyId;
    return { ok: false, missing: NOT_LOADED };
  }

  async needs(orgId: string, managerId: string): Promise<Loaded<NeedItem[]>> {
    if (isConsoleOrg(orgId)) return consoleNeeds(orgId, managerId);
    void orgId;
    void managerId;
    return { ok: false, missing: NOT_LOADED };
  }

  readonly canWrite = false;
  async nextId(orgId: string, tab: IdTab): Promise<string> {
    void orgId;
    throw new Error(`No IDs for ${tab} until the demo data is loaded`);
  }
  async addOwner(orgId: string, input: NewOwner): Promise<Saved<{ id: string }>> {
    void orgId;
    void input;
    return { ok: false, problem: NOT_LOADED };
  }
  async addProperty(orgId: string, input: NewProperty): Promise<Saved<{ id: string }>> {
    void orgId;
    void input;
    return { ok: false, problem: NOT_LOADED };
  }
  async recordConsoleEvent(orgId: string, event: ConsoleEvent): Promise<Saved<{ matched: boolean; duplicate: boolean }>> {
    void orgId;
    void event;
    return { ok: false, problem: NOT_LOADED };
  }
  async assignJob(orgId: string, input: unknown): Promise<Saved<{ name: string }>> {
    void orgId;
    void input;
    return { ok: false, problem: NOT_LOADED };
  }
  async billAction(orgId: string, input: unknown): Promise<Saved<{ done: string }>> {
    void orgId;
    void input;
    return { ok: false, problem: NOT_LOADED };
  }
  async approveBills(orgId: string, input: unknown): Promise<Saved<{ approved: number; amount: number; skipped: number }>> {
    void orgId;
    void input;
    return { ok: false, problem: NOT_LOADED };
  }
  async ownerPortal(orgId: string, ownerId: string): Promise<Loaded<OwnerPortal>> {
    void orgId;
    void ownerId;
    return { ok: false, missing: NOT_LOADED };
  }
  async ownerAnswer(orgId: string, input: unknown): Promise<Saved<{ done: string }>> {
    void orgId;
    void input;
    return { ok: false, problem: NOT_LOADED };
  }
  async vendors(orgId: string): Promise<Loaded<{ id: string; name: string; trade: string; city: string; managerId: string }[]>> {
    void orgId;
    return { ok: false, missing: NOT_LOADED };
  }
  async vendorPortal(orgId: string, vendorId: string): Promise<Loaded<VendorPortal>> {
    void orgId;
    void vendorId;
    return { ok: false, missing: NOT_LOADED };
  }
  async vendorStep(orgId: string, input: unknown): Promise<Saved<{ done: string }>> {
    void orgId;
    void input;
    return { ok: false, problem: NOT_LOADED };
  }
  async residentPortal(orgId: string, residentId: string): Promise<Loaded<ResidentPortal>> {
    void orgId;
    void residentId;
    return { ok: false, missing: NOT_LOADED };
  }
  async residents(orgId: string): Promise<Loaded<{ id: string; name: string; home: string; city: string | null; note: string; managerId: string }[]>> {
    void orgId;
    return { ok: false, missing: NOT_LOADED };
  }
  async residentAsk(orgId: string, input: unknown): Promise<Saved<{ done: string }>> {
    void orgId;
    void input;
    return { ok: false, problem: NOT_LOADED };
  }
  async residentAddMore(orgId: string, input: unknown): Promise<Saved<{ done: string }>> {
    void orgId;
    void input;
    return { ok: false, problem: NOT_LOADED };
  }
  async saveResidentMedia(orgId: string, input: unknown): Promise<Saved<{ id: string; kind: MediaKind }>> {
    void orgId;
    void input;
    return { ok: false, problem: NOT_LOADED };
  }
  async saveVendorMedia(orgId: string, input: unknown): Promise<Saved<{ id: string }>> {
    void orgId;
    void input;
    return { ok: false, problem: NOT_LOADED };
  }
  async media(orgId: string, id: string): Promise<Loaded<{ type: string; bytes: Uint8Array; owner: MediaOwner }>> {
    void orgId;
    void id;
    return { ok: false, missing: NOT_LOADED };
  }
  async companies(): Promise<Loaded<{ orgId: string; name: string }[]>> {
    return { ok: false, missing: NOT_LOADED };
  }
  async hqCompany(orgId: string): Promise<Loaded<HqCompany>> {
    void orgId;
    return { ok: false, missing: NOT_LOADED };
  }
  async portalsOn(orgId: string): Promise<Loaded<Record<PortalKind, boolean>>> {
    void orgId;
    return { ok: false, missing: NOT_LOADED };
  }
  async setPortal(orgId: string, input: unknown): Promise<Saved<{ done: string }>> {
    void orgId;
    void input;
    return { ok: false, problem: NOT_LOADED };
  }
  async people(orgId: string, managerId: string, find: string | null): Promise<Loaded<PeopleAccess>> {
    void orgId;
    void managerId;
    void find;
    return { ok: false, missing: NOT_LOADED };
  }
  async setAccess(orgId: string, input: unknown): Promise<Saved<{ done: string; name: string }>> {
    void orgId;
    void input;
    return { ok: false, problem: NOT_LOADED };
  }
  async accessOf(orgId: string, portal: PortalKind, id: string): Promise<Loaded<AccessState>> {
    void orgId;
    void portal;
    void id;
    return { ok: false, missing: NOT_LOADED };
  }
  async clientCall(orgId: string, callId: string): Promise<Loaded<CallWords>> {
    if (isConsoleOrg(orgId)) return consoleCallWords(orgId, callId);
    return { ok: false, missing: NOT_LOADED };
  }
  async clientLeasing(orgId: string, managerId: string): Promise<Loaded<ClientLeasingView>> {
    if (isConsoleOrg(orgId)) return consoleLeasing(orgId, managerId);
    return { ok: false, missing: NOT_LOADED };
  }

  async leasing(orgId: string, managerId: string): Promise<Loaded<LeasingView>> {
    void orgId;
    void managerId;
    return { ok: false, missing: NOT_LOADED };
  }
  async showingAction(orgId: string, input: unknown): Promise<Saved<{ done: string }>> {
    void orgId;
    void input;
    return { ok: false, problem: NOT_LOADED };
  }
  async calendarLink(orgId: string, input: unknown): Promise<Saved<{ done: string }>> {
    void orgId;
    void input;
    return { ok: false, problem: NOT_LOADED };
  }
  async setLeasingRules(orgId: string, input: unknown): Promise<Saved<{ done: string }>> {
    void orgId;
    void input;
    return { ok: false, problem: NOT_LOADED };
  }
  async residentList(orgId: string, managerId: string, q: unknown): Promise<Loaded<ResidentList>> {
    void orgId;
    void managerId;
    void q;
    return { ok: false, missing: NOT_LOADED };
  }
  async onCall(orgId: string, managerId: string): Promise<Loaded<OnCallView>> {
    void orgId;
    void managerId;
    return { ok: false, missing: NOT_LOADED };
  }
  async conversations(orgId: string, managerId: string): Promise<Loaded<never>> {
    void orgId;
    void managerId;
    return { ok: false, missing: NOT_LOADED };
  }
  async setHandoff(orgId: string, input: unknown): Promise<Saved<never>> {
    void orgId;
    void input;
    return { ok: false, problem: NOT_LOADED };
  }
  async handoffs(orgId: string): Promise<Loaded<never[]>> {
    void orgId;
    return { ok: false, missing: NOT_LOADED };
  }
  async fixFact(orgId: string, input: unknown): Promise<Saved<never>> {
    void orgId;
    void input;
    return { ok: false, problem: NOT_LOADED };
  }
  async factFixes(orgId: string): Promise<Loaded<never[]>> {
    void orgId;
    return { ok: false, missing: NOT_LOADED };
  }
  async onCallLists(orgId: string): Promise<Loaded<never[]>> {
    void orgId;
    return { ok: false, missing: NOT_LOADED };
  }
  async setOnCall(orgId: string, input: unknown): Promise<Saved<{ done: string; view: OnCallView }>> {
    void orgId;
    void input;
    return { ok: false, problem: NOT_LOADED };
  }
  async reportData(orgId: string, managerId: string): Promise<Loaded<ReportData>> {
    void orgId;
    void managerId;
    return { ok: false, missing: NOT_LOADED };
  }
  async repairList(orgId: string, managerId: string, q: unknown): Promise<Loaded<RepairList>> {
    void orgId;
    void managerId;
    void q;
    return { ok: false, missing: NOT_LOADED };
  }
  async rent(orgId: string, managerId: string, q: unknown): Promise<Loaded<RentView>> {
    void orgId;
    void managerId;
    void q;
    return { ok: false, missing: NOT_LOADED };
  }
  async nudgeVendor(orgId: string, input: unknown): Promise<Saved<{ done: string }>> {
    void orgId;
    void input;
    return { ok: false, problem: NOT_LOADED };
  }
  async vendorAlerts(orgId: string, input: unknown): Promise<Saved<{ done: string }>> {
    void orgId;
    void input;
    return { ok: false, problem: NOT_LOADED };
  }
  async remindRent(orgId: string, input: unknown): Promise<Saved<{ done: string; asked: number }>> {
    void orgId;
    void input;
    return { ok: false, problem: NOT_LOADED };
  }
  async vendorList(orgId: string, managerId: string, q: unknown): Promise<Loaded<VendorList>> {
    void orgId;
    void managerId;
    void q;
    return { ok: false, missing: NOT_LOADED };
  }
  async agentResults(orgId: string, managerId: string): Promise<Loaded<AgentResults>> {
    void orgId;
    void managerId;
    return { ok: false, missing: NOT_LOADED };
  }
  async outbox(orgId: string, since: number): Promise<Loaded<OutboxItem[]>> {
    void orgId;
    void since;
    return { ok: false, missing: NOT_LOADED };
  }
  async consoleStatus(orgId: string, managerId: string): Promise<Loaded<ConsoleStatus>> {
    if (isConsoleOrg(orgId)) return consoleWorldStatus(orgId, managerId);
    void orgId;
    void managerId;
    return { ok: false, missing: NOT_LOADED };
  }
  async pullConsole(orgId: string): Promise<Saved<ConsolePull>> {
    void orgId;
    return { ok: false, problem: NOT_LOADED };
  }

  // Real clients, read live from the console: the same whichever data World runs on (console/clients.ts).
  async consoleClients(q: { query?: string; page?: number } = {}): Promise<Loaded<ConsoleClientPage>> {
    return { ok: true, value: await consoleClientPage(q) };
  }

  async consoleClient(slug: string): Promise<Loaded<ConsoleClientProfile>> {
    return consoleClientProfile(slug);
  }

  async consoleCompany(slug: string): Promise<HqClientCompany> {
    return consoleCompany(slug);
  }

  async consoleHub(q: { query?: string; filter?: HqHubFilter; sort?: HqHubSort; page?: number }): Promise<HqHub> {
    return consoleHub(q);
  }

  async consoleCard(slug: string): Promise<{ card: ConsoleClientCard; reasons: HqReason[] }> {
    return consoleCard(slug);
  }

  async importSheet(link: string): Promise<Loaded<SheetFile>> {
    const r = await readSheetLink(link);
    return r.ok ? r : { ok: false, missing: r.problem };
  }
}

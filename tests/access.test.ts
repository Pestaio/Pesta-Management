import { describe, expect, it } from "vitest";
import { answerAsLandlord, askAsResident, changeAccess, switchPortal } from "@/lib/world/actions";
import { DemoSource } from "@/lib/world/demo-source";
import { whose, type AccessPerson, type PeopleAccess } from "@/lib/world/model";
import { toWire } from "@/lib/world/requests/outbox";
import { portalClosed } from "@/lib/world/viewer";

const src = new DemoSource();
const people = async (pm: string, find: string | null = null): Promise<PeopleAccess> => {
  const r = await src.people("demo-org", pm, find);
  if (!r.ok) throw new Error(r.missing);
  return r.value;
};
const find = (list: AccessPerson[], id: string) => list.find((p) => p.id === id)!;

describe("People with access", () => {
  it("lists every landlord and area vendor in the town, and the residents who have a portal", async () => {
    const p = await people("pm-5");
    expect(p.manager).toBe("Owen Castillo");
    expect(p.landlords.length).toBe(20);
    expect(p.vendors.length % 8).toBe(0);
    expect(p.vendors.length).toBeGreaterThan(0);
    for (const x of [...p.landlords, ...p.vendors, ...p.residents]) expect(["none", "invited", "active", "off"]).toContain(x.state);
    expect(p.landlords.some((x) => x.state === "active")).toBe(true);
    expect(p.landlords.some((x) => x.state === "none")).toBe(true);
    expect(p.residents.length).toBeGreaterThanOrEqual(5);
    expect(p.lived).toBeGreaterThan(0);
    expect(p.lived).toBeLessThanOrEqual(5000);
    expect(p.found).toBeNull();
    // Words only: never a raw ID on screen.
    for (const x of [...p.landlords, ...p.vendors, ...p.residents]) expect(`${x.name} ${x.about}`).not.toMatch(/pm-\d|-p\d+|v-[a-z]/);
  });

  it("finds residents by street or name, at most 12, only in this town", async () => {
    const one = (await people("pm-2")).residents[0];
    const street = one.about.split(",")[0];
    const byStreet = (await people("pm-2", street)).found!;
    expect(byStreet.length).toBeGreaterThan(0);
    expect(byStreet.length).toBeLessThanOrEqual(12);
    expect(byStreet.every((x) => x.kind === "resident" && x.about.startsWith(street))).toBe(true);
    const byName = (await people("pm-2", one.name)).found!;
    expect(byName.some((x) => x.id === one.id)).toBe(true);
    expect((await people("pm-2", "x")).found).toBeNull();
  });

  it("gives access, takes back the invite, and logs it with a notice for the console", async () => {
    const before = (await people("pm-3")).landlords.find((x) => x.state === "none")!;
    const gave = await changeAccess("pm-3", "landlord", before.id, "invite");
    expect(gave.ok && gave.value.done).toContain(`The agents send ${before.name} an invite`);
    expect(find((await people("pm-3")).landlords, before.id).state).toBe("invited");
    expect(await changeAccess("pm-3", "landlord", before.id, "invite")).toEqual({ ok: false, problem: `An invite for ${before.name} is already on its way.` });
    expect((await changeAccess("pm-3", "landlord", before.id, "off")).ok).toBe(false);
    expect((await changeAccess("pm-3", "landlord", before.id, "cancel")).ok).toBe(true);
    expect(find((await people("pm-3")).landlords, before.id).state).toBe("none");

    const log = (await people("pm-3")).log.map((e) => e.what);
    expect(log[0]).toBe(`Took back the invite for ${before.name}.`);
    expect(log[1]).toContain(`Gave ${before.name} access to the landlord portal`);

    const out = await src.outbox("demo-org", 0);
    const mine = out.ok ? out.value.filter((a) => a.kind === "portalAccess" && a.person.id === before.id).map(toWire) : [];
    expect(mine.map((w) => "change" in w && w.change)).toEqual(["invite", "cancel"]);
    expect(mine[0]).toMatchObject({ kind: "portal_access", portal: "landlord", person: { id: before.id, name: before.name }, property: null, changed_by: "Demo user" });
    expect(JSON.stringify(mine)).not.toMatch(/token|code|password/i);
  });

  it("turning access off stops that one person at once, and only them", async () => {
    const town = await people("pm-4");
    const on = town.landlords.find((x) => x.state === "active")!;
    const other = town.landlords.find((x) => x.state === "active" && x.id !== on.id)!;
    const off = await changeAccess("pm-4", "landlord", on.id, "off");
    expect(off.ok && off.value.done).toBe(`${whose(on.name)} access is off. Nothing they tap in the portal goes through now.`);
    const words = "Your access to the landlord portal is turned off. Your property manager can tell you more.";
    expect(await portalClosed("demo-org", "landlord", on.id)).toBe(words);
    expect(await answerAsLandlord(on.id, "any-ask", "yes")).toEqual({ ok: false, problem: words });
    expect(await portalClosed("demo-org", "landlord", other.id)).toBeNull();
    // Given again, the new invite opens the door again.
    expect((await changeAccess("pm-4", "landlord", on.id, "invite")).ok).toBe(true);
    expect(await portalClosed("demo-org", "landlord", on.id)).toBeNull();
  });

  it("works for residents too, with their home on the notice", async () => {
    const r = (await people("pm-1")).residents.find((x) => x.state === "active")!;
    expect((await changeAccess("pm-1", "resident", r.id, "off")).ok).toBe(true);
    expect(await askAsResident(r.id, "fix", "The heater makes a loud noise")).toEqual({
      ok: false,
      problem: "Your access to the resident portal is turned off. You can still call or text the office as before.",
    });
    const out = await src.outbox("demo-org", 0);
    const last = out.ok ? out.value.filter((a) => a.kind === "portalAccess" && a.person.id === r.id).at(-1) : null;
    expect(last && last.kind === "portalAccess" && last.property?.address).toBeTruthy();
  });

  it("Pesta HQ counts who has each portal from the same records", async () => {
    const hq = async () => {
      const r = await src.hqCompany("demo-org");
      if (!r.ok) throw new Error(r.missing);
      return r.value.people;
    };
    const before = await hq();
    expect(before.landlord.active).toBeGreaterThan(0);
    expect(before.resident.active).toBeGreaterThanOrEqual(20);
    const someone = (await people("pm-1")).landlords.find((x) => x.state === "none")!;
    expect((await changeAccess("pm-1", "landlord", someone.id, "invite")).ok).toBe(true);
    expect((await hq()).landlord.invited).toBe(before.landlord.invited + 1);
  });

  it("only for people in this town, and not while Pesta HQ has the portal off", async () => {
    const pm1 = (await people("pm-1")).landlords[0];
    expect(await changeAccess("pm-5", "landlord", pm1.id, "invite")).toEqual({ ok: false, problem: "That person is not in this town." });
    expect((await changeAccess("pm-9", "landlord", pm1.id, "invite")).ok).toBe(false);

    const vendor = (await people("pm-2")).vendors.find((x) => x.state === "none")!;
    expect((await switchPortal("demo-org", "vendor", false)).ok).toBe(true);
    const refused = await changeAccess("pm-2", "vendor", vendor.id, "invite");
    expect(!refused.ok && refused.problem).toContain("Pesta HQ has turned the vendor portal off");
    expect((await switchPortal("demo-org", "vendor", true)).ok).toBe(true);
    expect((await changeAccess("pm-2", "vendor", vendor.id, "invite")).ok).toBe(true);
  });
});

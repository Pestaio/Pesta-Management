import type { Loaded } from "@/lib/world/source";
import type { RentRoll, RentView } from "@/lib/world/model";

/** The demo's Rent is money collected (RentView); only a real client's World gives a rent roll. */
export async function rentView(got: Promise<Loaded<RentView | RentRoll>>): Promise<Loaded<RentView>> {
  const r = await got;
  if (r.ok && "kind" in r.value) throw new Error("expected collected rent, got a rent roll");
  return r as Loaded<RentView>;
}

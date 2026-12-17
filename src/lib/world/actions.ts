"use server";

import { getCurrentUser } from "./current-user";
import type { BuildingDetail } from "./model";
import { getSource, type Loaded } from "./source";

// Server functions the screens call. Each one finds the person's organization itself: the browser never says which
// organization it is, so it cannot ask for another one's data.

export async function loadBuilding(propertyId: string): Promise<Loaded<BuildingDetail>> {
  if (typeof propertyId !== "string" || propertyId.length === 0 || propertyId.length > 200) return { ok: false, missing: "That building is not in the data." };
  const user = await getCurrentUser();
  const source = await getSource();
  return source.property(user.orgId, propertyId);
}

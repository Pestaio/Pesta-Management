import "server-only";
import { consoleCompanyName, isConsoleOrg } from "./console/world";
import { clientViewer } from "./viewer";

/** A real client company's World, read live from the voice console. The menu shows only the places its data fills,
 *  and says whose World it is: "own" when the client itself is signed in, otherwise the Pesta team is visiting. */
export interface OfficeCompany {
  /** Only to tell companies apart between tabs (WorldShell). Never shown. */
  id: string;
  name: string;
  own: boolean;
}

/** null for the demo company, which has every place in the menu. */
export async function officeCompany(orgId: string): Promise<OfficeCompany | null> {
  if (!isConsoleOrg(orgId)) return null;
  return { id: orgId, name: (await consoleCompanyName(orgId)) ?? "This company", own: Boolean(await clientViewer()) };
}

import type { Column, TabName } from "@/contracts/ops";

// What the importer can fill: the Pesta Operations schema's portfolio tabs (src/contracts/ops.ts), and the words
// exports and home made sheets use for each column. Pure, and safe in the browser.
//
// A field is either a schema column, or a link: how a row points at its building, home or landlord in plain text
// ("Sunset Apartments", "Unit 4B"), turned into the schema's ids when the console keeps it.

export const IMPORT_TABS = ["Owners", "Properties", "Units", "Residents", "Leases", "Vendors"] as const satisfies readonly TabName[];
export type ImportTab = (typeof IMPORT_TABS)[number];

/** Plain words for each tab, for screens. */
export const TAB_WORD: Record<ImportTab, { one: string; many: string }> = {
  Owners: { one: "landlord", many: "landlords" },
  Properties: { one: "building", many: "buildings" },
  Units: { one: "home", many: "homes" },
  Residents: { one: "resident", many: "residents" },
  Leases: { one: "lease", many: "leases" },
  Vendors: { one: "vendor", many: "vendors" },
};

/** Links: how a row names its building, home or landlord. Also the parts a whole name or address is split into. */
export type LinkKey = "building" | "home" | "landlord" | "fullName" | "fullAddress";

export type FieldKey = { [T in ImportTab]: `${T}.${Column<T>}` }[ImportTab] | `link.${LinkKey}`;

export interface Field {
  key: FieldKey;
  /** The tab it fills; links fill whichever tab the row is about. */
  tab: ImportTab | null;
  /** Words on screen, for the column question. */
  word: string;
  /** Header words that mean this field, already in normal form (see norm). */
  words: string[];
  /** Words that mean it only in a file mainly about this tab ("Name", "Phone", "Status"). */
  plain?: string[];
  /** For a link: the tab whose files read its plain words this way. */
  plainFor?: ImportTab;
  kind: "text" | "long" | "phone" | "email" | "date" | "money" | "number" | "yesno" | "list";
  list?: "Property type" | "Unit status" | "Resident status" | "Lease status" | "Lease type" | "Trade" | "Resident type" | "Contact preference";
}

/** Lower case, letters and digits only, single spaces: "Unit #" and "unit" read alike. */
export const norm = (s: string) =>
  s
    .toLowerCase()
    .replace(/#/g, " number ")
    .replace(/&/g, " and ")
    .replace(/[^a-z0-9]+/g, " ")
    .replace(/\b(no|num|nbr)\b/g, "number")
    .replace(/\s+/g, " ")
    .trim();

const W = (...w: string[]) => w.map(norm);
const ID_WORDS = (thing: string[]) => thing.flatMap((t) => [`${t} id`, `${t} code`, `${t} number`]).map(norm);

export const FIELDS: Field[] = [
  // Links, read in any file.
  { key: "link.building", tab: null, word: "Building (name)", words: W("property", "property name", "building", "building name", "community", "community name", "rental", "rental name", "complex", "property title", "site", "properties", "buildings", "rentals", "properties owned", "property list", "owned properties"), kind: "text" },
  { key: "link.home", tab: null, word: "Home (unit number)", words: W("unit", "unit number", "unit name", "apt", "apartment", "apt number", "apartment number", "suite", "space", "door", "unit address"), kind: "text" },
  { key: "link.landlord", tab: null, word: "Landlord (name)", words: W("owner", "owners", "owner name", "landlord", "landlord name", "property owner", "rental owner", "rental owners"), kind: "text" },
  { key: "link.fullAddress", tab: null, word: "Address (whole)", words: W("address", "full address", "property address", "street address", "location"), kind: "text" },

  // Landlords
  { key: "Owners.Old system ID", tab: "Owners", word: "Landlord id in the old system", words: ID_WORDS(["owner", "landlord", "rental owner"]), plain: W("id"), kind: "text" },
  { key: "Owners.Owner name", tab: "Owners", word: "Landlord name", words: W("owner full name", "owner display name"), plain: W("name", "full name", "display name"), kind: "text" },
  { key: "Owners.Entity / LLC", tab: "Owners", word: "Company or LLC", words: W("entity", "entity llc", "llc", "owning entity", "legal name", "owner company", "company name"), plain: W("company"), kind: "text" },
  { key: "Owners.Contact person", tab: "Owners", word: "Contact person", words: W("contact person", "owner contact"), plain: W("contact", "contact name"), kind: "text" },
  { key: "Owners.Phone", tab: "Owners", word: "Landlord phone", words: W("owner phone", "landlord phone", "owner phone number"), plain: W("phone", "phone number", "phone numbers", "mobile", "cell", "cell phone", "mobile phone", "primary phone", "home phone", "work phone", "telephone"), kind: "phone" },
  { key: "Owners.Email", tab: "Owners", word: "Landlord email", words: W("owner email", "landlord email", "owner email address"), plain: W("email", "emails", "email address", "e mail"), kind: "email" },
  { key: "Owners.Mailing address", tab: "Owners", word: "Mailing address", words: W("mailing address", "owner address", "remit address", "remittance address"), plain: W("address", "full address"), kind: "text" },
  { key: "Owners.Approval limit ($)", tab: "Owners", word: "Approves repairs up to", words: W("approval limit", "owner approval limit", "repair limit", "maintenance limit", "spending limit"), kind: "money" },
  { key: "Owners.Notes", tab: "Owners", word: "Notes", words: W("owner notes"), plain: W("notes", "note", "comments"), kind: "long" },

  // Buildings
  { key: "Properties.Old system ID", tab: "Properties", word: "Building id in the old system", words: ID_WORDS(["property", "building", "rental", "community"]), plain: W("id"), kind: "text" },
  { key: "Properties.Property code", tab: "Properties", word: "Building code", words: W("property code", "property abbreviation", "short name", "abbreviation"), plain: W("code"), kind: "text" },
  { key: "Properties.Property name", tab: "Properties", word: "Building name", words: [], plain: W("name", "property", "property name", "building", "building name"), kind: "text" },
  { key: "Properties.Street address", tab: "Properties", word: "Street", words: W("address 1", "address line 1", "street", "address1", "street 1", "property street", "property street address", "property address 1"), plain: W("street address", "address"), kind: "text" },
  { key: "Properties.City", tab: "Properties", word: "City", words: W("city", "property city", "town"), kind: "text" },
  { key: "Properties.State", tab: "Properties", word: "State", words: W("state", "st", "property state", "province"), kind: "text" },
  { key: "Properties.ZIP", tab: "Properties", word: "ZIP code", words: W("zip", "zip code", "zipcode", "postal code", "postcode", "property zip", "property zip code"), kind: "text" },
  { key: "Properties.Type", tab: "Properties", word: "Building type", words: W("property type", "building type", "rental type", "property subtype"), plain: W("type"), kind: "list", list: "Property type" },
  { key: "Properties.Year built", tab: "Properties", word: "Year built", words: W("year built", "built"), kind: "number" },
  { key: "Properties.Pet policy", tab: "Properties", word: "Pet policy", words: W("pet policy", "pets policy"), kind: "long" },
  { key: "Properties.Parking", tab: "Properties", word: "Parking", words: W("parking"), kind: "long" },
  { key: "Properties.Amenities", tab: "Properties", word: "Amenities", words: W("property amenities", "community amenities"), plain: W("amenities"), kind: "long" },
  { key: "Properties.Office hours", tab: "Properties", word: "Office hours", words: W("office hours"), kind: "text" },
  { key: "Properties.Notes", tab: "Properties", word: "Notes", words: W("property notes", "building notes"), plain: W("notes", "note", "comments"), kind: "long" },

  // Homes
  { key: "Units.Old system ID", tab: "Units", word: "Home id in the old system", words: ID_WORDS(["unit"]), plain: W("id"), kind: "text" },
  { key: "Units.Floor plan / unit type", tab: "Units", word: "Floor plan", words: W("floor plan", "floorplan", "unit type", "layout", "floor plan name", "unit style"), kind: "text" },
  { key: "Units.Bedrooms", tab: "Units", word: "Bedrooms", words: W("bedrooms", "beds", "bed", "bd", "br", "bedroom", "number of bedrooms"), kind: "number" },
  { key: "Units.Bathrooms", tab: "Units", word: "Bathrooms", words: W("bathrooms", "baths", "bath", "ba", "bathroom", "number of bathrooms"), kind: "number" },
  { key: "Units.Square feet", tab: "Units", word: "Square feet", words: W("square feet", "sq ft", "sqft", "square footage", "sq feet", "size sq ft", "area", "unit size"), kind: "number" },
  { key: "Units.Floor", tab: "Units", word: "Floor", words: W("floor", "level", "story"), kind: "text" },
  { key: "Units.Market rent ($)", tab: "Units", word: "Market rent", words: W("market rent", "asking rent", "advertised rent", "list price", "listing price", "marketed rent", "market rate"), plain: W("rent", "rent amount"), kind: "money" },
  { key: "Units.Status", tab: "Units", word: "Home status", words: W("unit status", "occupancy status", "occupancy", "vacancy status"), plain: W("status"), kind: "list", list: "Unit status" },
  { key: "Units.Available date", tab: "Units", word: "Available on", words: W("available date", "date available", "available on", "ready date", "available from", "availability date"), plain: W("available"), kind: "date" },
  { key: "Units.Features", tab: "Units", word: "Features", words: W("features", "unit features", "unit amenities"), plain: W("amenities"), kind: "long" },
  { key: "Units.Notes", tab: "Units", word: "Notes", words: W("unit notes"), plain: W("notes", "note", "comments"), kind: "long" },

  // Residents
  { key: "Residents.Old system ID", tab: "Residents", word: "Resident id in the old system", words: ID_WORDS(["tenant", "resident", "occupant", "person"]), plain: W("id"), kind: "text" },
  { key: "link.fullName", tab: null, word: "Name (whole)", words: W("tenant", "tenants", "tenant name", "resident", "residents", "resident name", "occupant", "occupant name", "lessee", "renter", "primary tenant", "tenant full name", "resident full name"), plain: W("name", "full name", "display name"), plainFor: "Residents", kind: "text" },
  { key: "Residents.First name", tab: "Residents", word: "First name", words: W("first name", "first", "given name", "tenant first name", "resident first name", "firstname"), kind: "text" },
  { key: "Residents.Last name", tab: "Residents", word: "Last name", words: W("last name", "last", "surname", "family name", "tenant last name", "resident last name", "lastname"), kind: "text" },
  { key: "Residents.Phone", tab: "Residents", word: "Resident phone", words: W("tenant phone", "resident phone", "tenant phone number", "tenant mobile", "tenant cell"), plain: W("phone", "phone number", "phone numbers", "mobile", "cell", "cell phone", "mobile phone", "primary phone", "home phone", "work phone", "telephone"), kind: "phone" },
  { key: "Residents.Email", tab: "Residents", word: "Resident email", words: W("tenant email", "resident email", "tenant email address", "tenant emails"), plain: W("email", "emails", "email address", "e mail"), kind: "email" },
  { key: "Residents.Resident status", tab: "Residents", word: "Resident status", words: W("tenant status", "resident status", "occupant status"), plain: W("status"), kind: "list", list: "Resident status" },
  { key: "Residents.Resident type", tab: "Residents", word: "Resident type", words: W("tenant type", "resident type", "occupant type", "role"), kind: "list", list: "Resident type" },
  { key: "Residents.Move-in date", tab: "Residents", word: "Move in", words: W("move in", "move in date", "moved in", "movein", "move in on"), kind: "date" },
  { key: "Residents.Move-out date", tab: "Residents", word: "Move out", words: W("move out", "move out date", "moved out", "moveout", "move out on", "notice move out"), kind: "date" },
  { key: "Residents.Preferred contact", tab: "Residents", word: "Best way to reach", words: W("preferred contact", "contact preference", "preferred contact method"), kind: "list", list: "Contact preference" },
  { key: "Residents.Language", tab: "Residents", word: "Language", words: W("language", "preferred language", "primary language"), kind: "text" },
  { key: "Residents.Emergency contact", tab: "Residents", word: "Emergency contact", words: W("emergency contact", "emergency contact name", "emergency contact phone"), kind: "long" },
  { key: "Residents.Pets", tab: "Residents", word: "Pets", words: W("pets", "pet", "pet details", "animals"), kind: "long" },
  { key: "Residents.Vehicle and plate", tab: "Residents", word: "Car and plate", words: W("vehicle", "vehicles", "license plate", "plate", "vehicle and plate", "car"), kind: "long" },

  // Leases
  { key: "Leases.Old system ID", tab: "Leases", word: "Lease id in the old system", words: ID_WORDS(["lease"]), kind: "text" },
  { key: "Leases.Start date", tab: "Leases", word: "Lease starts", words: W("lease from", "lease start", "lease start date", "lease begin", "lease begins", "start date", "lease starts"), kind: "date" },
  { key: "Leases.End date", tab: "Leases", word: "Lease ends", words: W("lease to", "lease end", "lease end date", "lease ends", "lease expiration", "lease expiration date", "lease expires", "end date", "expiration"), kind: "date" },
  { key: "Leases.Monthly rent ($)", tab: "Leases", word: "Monthly rent", words: W("rent", "monthly rent", "current rent", "rent amount", "lease rent", "contract rent", "actual rent", "tenant rent"), kind: "money" },
  { key: "Leases.Deposit held ($)", tab: "Leases", word: "Deposit held", words: W("deposit", "deposits", "security deposit", "deposit held", "deposits held", "deposit amount"), kind: "money" },
  { key: "Leases.Status", tab: "Leases", word: "Lease status", words: W("lease status"), plain: W("status"), kind: "list", list: "Lease status" },
  { key: "Leases.Lease type", tab: "Leases", word: "Lease type", words: W("lease type", "lease term", "term type"), kind: "list", list: "Lease type" },
  { key: "Leases.Rent due day", tab: "Leases", word: "Rent due day", words: W("rent due day", "due day", "rent due"), kind: "number" },

  // Vendors
  { key: "Vendors.Old system ID", tab: "Vendors", word: "Vendor id in the old system", words: ID_WORDS(["vendor"]), plain: W("id"), kind: "text" },
  { key: "Vendors.Company", tab: "Vendors", word: "Vendor company", words: W("vendor", "vendor name", "vendor company", "business name", "company name"), plain: W("name", "company", "display name"), kind: "text" },
  { key: "Vendors.Trade", tab: "Vendors", word: "Trade", words: W("trade", "trades", "vendor type", "vendor category", "specialty", "service type", "services"), plain: W("category", "type", "service"), kind: "list", list: "Trade" },
  { key: "Vendors.Contact", tab: "Vendors", word: "Contact person", words: W("vendor contact", "contact person"), plain: W("contact", "contact name"), kind: "text" },
  { key: "Vendors.Phone", tab: "Vendors", word: "Vendor phone", words: W("vendor phone", "vendor phone number"), plain: W("phone", "phone number", "phone numbers", "mobile", "cell", "cell phone", "mobile phone", "primary phone", "work phone", "office phone", "telephone"), kind: "phone" },
  { key: "Vendors.Email", tab: "Vendors", word: "Vendor email", words: W("vendor email", "vendor email address"), plain: W("email", "emails", "email address", "e mail"), kind: "email" },
  { key: "Vendors.Takes after-hours calls", tab: "Vendors", word: "Takes after hours calls", words: W("after hours", "takes after hours calls", "24 7", "emergency service", "emergency"), kind: "yesno" },
  { key: "Vendors.Rate", tab: "Vendors", word: "Rate", words: W("rate", "hourly rate", "rates"), kind: "text" },
  { key: "Vendors.Insurance expires", tab: "Vendors", word: "Insurance ends", words: W("insurance expires", "insurance expiration", "insurance expiration date", "liability insurance expiration", "insurance exp", "coi expiration", "general liability expiration"), kind: "date" },
  { key: "Vendors.License number", tab: "Vendors", word: "Business license", words: W("license number", "license", "contractor license", "business license", "license number"), kind: "text" },
  { key: "Vendors.Notes", tab: "Vendors", word: "Notes", words: W("vendor notes"), plain: W("notes", "note", "comments"), kind: "long" },
];

export const FIELD = new Map(FIELDS.map((f) => [f.key, f]));

/** Headers whose columns are never read, whatever they hold. */
const NEVER = [
  /\b(ssn|ssns|ss number|social security|social sec|sin number|itin|tax id number|taxpayer id|tin|ein)\b/,
  /\b(bank|routing|aba|iban|swift|account number|acct|ach)\b/,
  /\b(card|credit card|debit card|cvv|cvc|card number|cc number)\b/,
  /\b(password|passcode|passwords|pin|login)\b/,
  /\b(gate|door|lock|lockbox|lock box|garage|alarm|entry|access|keypad|key|mailbox) (code|codes|pin|combo|combination)\b/,
  /\b(keypad|lockbox|combo|combination)\b/,
  /\bdriver s licen[cs]e|drivers licen[cs]e|driver licen[cs]e|dl number\b/,
  /\b(date of birth|birth date|birthdate|dob)\b/,
];

/** True for a header the importer never reads: Social Security, bank, card, passwords, door and gate codes. */
export function neverKept(header: string): boolean {
  const h = norm(header);
  return NEVER.some((r) => r.test(h));
}

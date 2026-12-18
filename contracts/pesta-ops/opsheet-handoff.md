# Handoff: a game-style property management app on the Pesta Operations sheet

Paste this into the new repo's first chat. It is everything the new app needs to know about the backend that already exists.

## The idea in one paragraph
A property manager gets a "land". Each building they manage is a tile they place on it, with its address, owner, units and residents.
Collecting rent, seeing maintenance being handled, emergencies, leads and tours all show up as things happening on the board, like a
light board game (Monopoly-like, made for clarity, not for play). The real operation runs underneath: Pesta's AI agents (Joy at the
front desk, Sarah for leasing, Mike for maintenance) answer calls, texts and emails 24/7. What they take on calls is written to the same
records the board shows; see "What reaches the sheet today" below for what does not yet.

## The one rule that makes both apps work together today: the sheet is the shared database
Every client's records live in one Google Sheet built from the Pesta Operations template. The Pesta console's agents already work from it:
- **Reads during calls:** they recognize residents by phone, quote vacant units and find a caller's tour. They answer from a copy kept in
  the console's database, read again from the sheet when it is older than 10 minutes, and updated by every write.
- **Writes after each request taken on a call:** a new lead or tour goes to Leads. A work order goes to Work Orders. An urgent one also
  goes to Emergencies, with the time the on-call phone was paged. A message or complaint goes to Complaints and Messages. If Google is
  down, the write is kept and tried again by the console's cron; nothing is lost, but it can arrive a few minutes late.
- **Every finished call:** one line in Activity Log and one in Calls (Pesta).

### What reaches the sheet today
- **Calls answered on Retell (phone, and website calls through Retell):** everything above. Calls on the console's other engines
  have their requests written, labelled "Phone", but no Activity Log or Calls (Pesta) line yet.
- **Emails:** a request that arrives by email does NOT reach the sheet. The office gets it in the console and by its usual
  notification, but no row is written (the email path runs with no property system). Do not show emailed requests on the board as if
  the sheet had them.
- **Texts and website chats:** the requests they take are written, but labelled with the channel the console can tell (a chat can show
  as "Phone"), and a chat or text gets no Activity Log or Calls (Pesta) line: those are written when a call ends.

The new app reads and writes **the same sheet** through the Google Sheets API. No merge is needed for the two to work together: change a
work order's Status on the board, and the agents know it at the next refresh. When a call comes in, the board shows it.
Later, when the apps merge, the console's database takes the sheet's place behind the same data model.

## Files to copy into the new repo
From `pesta-console-app` (the console repo):
- `docs/templates/operations-schema.json`: **the data model.** It covers every table, column and type, the primary keys, the references
  between tables (Units.Property ID → Properties.Property ID and so on), every dropdown list (statuses, urgency, channels), the import map
  from AppFolio, Yardi, Buildium, Rentvine and Knock, and the column aliases. Build the app's types from this file and never hardcode a
  status word.
- `docs/templates/Pesta-Property-Operations-Template.xlsx`: an empty book with example rows (3 properties, 9 units, 6 residents).
- `docs/templates/Pesta-Property-Operations-25K-Demo.xlsx`: 25,000 doors, 100 landlords, 3,811 properties, 5 property managers.
  Use it to check the board stays fast at real size.
- `scripts/fixtures/opsheet-template.json`: the template's rows as JSON, ready for tests and storybook-style screens.
- `src/lib/opsheet/core.ts`: pure helpers worth reusing. They cover writing a cell safely (text marked as text so a formula is never
  run), dates in the sheet's own zone, ID formats, phone matching, matching a spoken building name to a property, and emergency and
  ticket types.

## The data model, as the board sees it
| On the board | Tab | Key | Notes |
|---|---|---|---|
| The player (a property manager) | Staff (Role = Property manager) | Staff ID `ST-001` | Each landlord has a Portfolio manager; each property has a Property manager |
| Landlords | Owners, Management Contracts, Plans | `OW-0001`, `MC-0001`, `PL-STD` | A contract says which properties and on what terms |
| Building tiles | Properties | `PR-00001` | Address, owner, manager, entry and access, shutoffs, policies |
| Doors on a tile | Units | `UN-000001` | Status: Occupied, Notice-Unrented, Notice-Rented, Vacant-Unrented, Vacant-Rented, Down, Model |
| People in a door | Residents, Leases | `RE-000001`, `LE-000001` | Lease Status: Current, Notice, Month-to-month, Future, Past, Eviction |
| Rent collected | Rent Ledger | `RL-0000001` | Charges and payments; balance per lease = charges minus payments |
| Maintenance | Work Orders, Vendors | `WO-000001`, `VE-0001` | Status: New, Assigned, Scheduled, In progress, Waiting on parts, Waiting on owner approval, Completed, Closed, Cancelled |
| Alarms on a tile | Emergencies | `EM-000001` | A timeline: Reported, On-call paged at, Acknowledged at, Vendor dispatched at, On site at, Stabilized at, Resolved at |
| Visitors walking in | Leads, Applications | `LD-000001`, `AP-000001` | Status: New, Contacted, Tour booked, Toured, Applied, Approved, Lease signed, Lost |
| Speech bubbles | Complaints and Messages | `TK-000001` | Type: Noise, Neighbor, Parking, Billing, Package, Amenity, Staff, Safety, Lease question, Move-out, Other |
| The event feed | Activity Log | `AC-0000001` | Every call, text, email, walk-in, payment and update, with the IDs it touched |
| Calendar of duties | Compliance, Inspections, Documents | `CO-000001`, `IN-000001`, `DO-000001` | Licenses, inspections and certificates with due dates |
| The night watch | On-Call | `OC-001` | Who is rung, when, and their backup |

Header row is row 1, records start on row 2, and the first column is always the ID. Columns marked `"type": "calculated"` in the schema
are formulas the sheet fills itself (Days open, Response check and others): **never write to them**, or the formula breaks.

## Reading and writing the sheet from the new app
- Google Sheets API v4, OAuth scope `https://www.googleapis.com/auth/drive.file`. Pesta can open only sheets Pesta made, nothing else in
  the Drive. A sheet the user made themselves needs the Google Picker to grant access.
- **Read:** `values:batchGet` with one range per column you need (`'Units'!L2:L`), `valueRenderOption=UNFORMATTED_VALUE`,
  `dateTimeRenderOption=FORMATTED_STRING`. Read the header row first and find columns by name, never by letter: clients move columns.
- **Write a new record:** `values/'Tab'!A1:append?valueInputOption=USER_ENTERED&insertDataOption=OVERWRITE`. Send text as `'text` (the
  leading apostrophe keeps it text) and dates as `2026-12-17 14:05:00`. Send null for every column you do not set, and for every
  calculated column.
- **Change a record:** read the header row, find the ID column by its name, find the record's row by its ID (rows move when someone
  sorts), then `values:batchUpdate`.
- **New IDs:** the console hands them out from a database counter so two writers never collide. Until the apps merge, the new app should
  write with its own prefix range or ask the console for an ID. Do not compute "last row + 1".
- **Limits:** 60 requests a minute per user, 300 per project. One Google Sheet holds 10 million cells: about 25,000 to 30,000 doors at
  this depth. Past that, split the books (one per property manager or per landlord) or move to the console database.

## What must never go in the sheet
Social Security numbers, bank or card numbers, passwords, door or gate codes. The template has a "never in this sheet" list on the
Switch to Pesta tab.

## Where it lives in the console (for when the apps merge)
- `src/lib/opsheet/index.ts`: sync (the copy the agents read), IDs, every write, and the call-end Activity Log line.
- `src/lib/pms-adapters/opsheet.ts`: the agents' reads (resident lookup, vacancy, tours).
- `src/lib/opsheet/connect.ts`: making the sheet in the client's Drive (staff, Integrations → "Make the sheet").
- `scripts/opsheet-test.ts`: the whole path against a fake Google and a throwaway local database. Run it after any change.
- Org setting: `org.pms = "sheet"`. The connection is stored encrypted as a PMS ConnectedAccount labelled `opsheet:<google account>`.

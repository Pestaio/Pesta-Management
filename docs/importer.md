# Bring your portfolio: the importer plan

Written 2026-12-19. Status: step 1 built (Pesta HQ, a client's page, Bring in their portfolio), and the package for step 2
(2026-12-23). Decided 2026-12-19: the portfolio lives in the console's database (B).

## The goal

Any client, with 5 homes or 50,000, hands Pesta their portfolio in whatever they have: a Google Sheet, a CSV or Excel
file, exports from AppFolio, Buildium, Yardi, Rentvine, Knock, EliseAI or anything else, or a live connection. A few
minutes later their World is full: every building, home, resident, landlord, vendor and lease. Then:
- Mike finds the resident who calls, logs the request and moves it along.
- Residents, landlords and vendors get their portal access.
- A call from outside to the client's numbers in the console is matched to the resident and logs the maintenance.

It must be easy enough for a 10 year old, on a phone, with no setup per client, for 10,000 clients.

## What we have today (checked 2026-12-19)

| Piece | Today |
|---|---|
| One shared format for a whole portfolio | **Yes.** The Pesta Operations schema (`contracts/pesta-ops/operations-schema.json`), owned by the console, read only here. Tabs for Owners, Properties, Units, Residents, Leases, Vendors, Work Orders and more, each column named, and an `importFrom` list of which AppFolio, Yardi, Buildium, Rentvine or Knock report fills each tab. |
| Buildium | **Live copy in the console**: buildings, homes, tenants, leases, vendors, work orders. Not landlords (rental owners). `export_pms` does not hand tenants or leases to World yet (console asks 17 and 22). |
| AppFolio | **Partly**, in the console: building, vendor and work order reports only. No tenants, no landlords. |
| Rentvine | Tenant lookup and work orders in the console, not checked on a real account yet. |
| Yardi, Entrata, Rent Manager, EliseAI | **Nothing.** Knock brings leads and tours only, no residents. |
| Files | The console takes work orders from CSV only. No Excel anywhere. No column matching step. |
| Vendors sheet | The console reads up to 200 vendors from a Google Sheet. |
| The client's Operations Google Sheet | The console reads Properties, Units, Staff, On-Call, Leads, Residents, Leases and Work Orders from it, and matches callers to its Residents by phone. It does **not** read Owners or Vendors. Filling it is done by hand. |
| Caller matched to a resident | In the console, during the call, for Buildium, AppFolio, Rentvine and the Operations sheet. Before the call is answered: Buildium only. |
| Maintenance logged from a call | **Yes**, in the console: a Buildium task, a Rentvine work order, a row on the sheet's Work Orders tab, or the staff queue. World shows it. |
| Residents, landlords, vendors in a client's World | **No.** Client Worlds have buildings and requests only. Nobody to search, nobody to give access to. |
| World's own import | **None.** |

So the hard part is still to come: getting the people in. Calls, requests and the agents already work.

## How it works for the person importing

One button: **Bring your portfolio**. In Pesta HQ on each client's row, and in the client's own World.

1. **Give it what you have.** Drop files (CSV, Excel, a ZIP of exports), paste a Google Sheet link, or pick a system to
   connect. Many files at once is fine: one export per kind is normal.
2. **Pesta recognizes it.** Each file is matched to what it is by its column names: "AppFolio Tenant Directory",
   "Buildium Rent roll", "Yardi Vendor list". Anything else is read as a plain list and its columns matched by meaning.
3. **Check the columns.** Pesta matches columns itself. Only what it could not match is asked, one plain question each:
   "Which column is the phone number?" with the column's first values shown. The answer is remembered for that kind of
   file, so the next client with the same export answers nothing.
4. **See it before it goes in.** Big numbers: "312 buildings, 4,120 homes, 5,030 residents, 180 landlords, 64 vendors".
   Then what needs a look, in plain words: "18 residents have no home number", "6 homes appear twice". Fix it in the
   file and drop it again, or bring the rest in and fix later.
5. **Bring it in.** One tap. A bar while it works, safe to leave the page. Then: "Done. Open their World."
6. **Do it again any time.** A new export updates what changed and adds what is new. Nothing is doubled: every row keeps
   the id it had in the old system (the schema's "Old system ID"). One tap takes a whole import back out.

## Rules it keeps

- **Never kept**, even if the file has them: Social Security numbers, bank or card numbers, passwords, door or gate codes.
  Columns with those names are dropped before anything is read, and values that look like them are blanked inside
  notes. The preview says what was left out.
- Column names and status words come only from the Operations schema (`src/contracts/ops.ts`).
- New ids never come from "last row + 1".
- **Every building has its landlord.** The link is read however the files give it: a landlord column (name or the old
  system's landlord id) in a buildings file or a rent roll, or a landlords file that lists its buildings. Links are made
  once every file is read, so file order never matters. The preview counts buildings with their landlord and lists
  any building with none, any building named with two landlords, and any landlord with no building.
- Nothing is made up: a missing phone stays missing and shows as missing.
- No real client's name or data in World's code, tests or git. Tests use made up files only.
- Big files are read in pieces, never all at once in memory. Up to 50 MB a file to start.

## Built in this order

1. **The engine and the preview** (World only, no outside change). Read CSV, Excel and Google Sheet links. Recognize
   the exports the schema's `importFrom` names (AppFolio, Buildium, Yardi, Rentvine, Knock), match columns by meaning,
   drop the never-kept columns, check rows, and show the preview. Nothing is saved yet, so we can try it on real
   exports from clients right away and see what breaks. Tests with made up files of 50,000 rows.
   Built: `src/lib/world/import/` (fields, read, match, clean, build, sheet-link), the page
   `/world/hq/client/<slug>/import` and `src/components/world/hq/Importer.tsx`. Files are read in the browser; a Google
   Sheet link is fetched by the server (team only) as the whole workbook, or the linked tab as CSV when Google will not
   hand the workbook over, and never kept. Answers to "what is this file" and "what does this column mean" are kept
   on that computer for files with the same columns.
2. **Save it** where we decide below. Built so far (2026-12-23): the importer's last step, "Bring it in", packages the
   checked portfolio (`src/lib/world/import/send.ts`) in the shape console ask 31 describes, and offers it as two
   downloads made on that computer: an Excel file with one tab per kind of record in the schema's columns
   (`src/lib/world/import/xlsx.ts`, no library), and the package itself for the console. When the console's endpoint
   exists, the one-tap send uses the same package. Client Worlds then fill: Residents, Landlords, Vendors and People with access work
   for real clients as they do in the demo.
3. **Mike finds people.** Search by name, phone, building or home in the client's World. Requests link to the resident.
   Portal invites go out through the console, as for the demo.
4. **Updates and undo.** Re-import by Old system ID; take an import back out.
5. **Live connections** for more systems, in the console: AppFolio's full reports, then Yardi, Entrata and Rent Manager,
   possibly through an aggregator (the console's `docs/pms-integrations.md` suggests one). Files keep working for
   everything else, EliseAI included.

## The decision: where the portfolio lives (decided: B, the console's database)

The agents live in the console. Whatever we import, **the console must see the residents**, or Mike cannot match a
caller. World can only read from the console today, never write to it. So:

**A. The client's Pesta Operations Google Sheet** (one per client, in Pesta's Google Drive).
World writes the import into it; the console already reads Residents from it and matches callers by phone; World reads
it back. Works with the console's code as it is for residents, homes and leases. Needs: a Google service account for
World (a key in Render, never in git), and the console to also read the Owners and Vendors tabs. A sheet slows down
past roughly 100,000 rows, so the very biggest portfolios would need B later.

**B. The console's own database** (recommended for the long run).
World does steps 1 to 5 and sends the finished, checked records to a new console import endpoint. One home for all
data, fast at any size, and it moves into the console with the merge as planned. Needs: the console team to add that
endpoint (a console ask), so step 2 waits for it.

**C. World's own database.**
Fastest to build, all in World. But the console would not see the residents until it learns to read them from World, so
Mike could not match callers. Not recommended alone.

**Decided 2026-12-19: B.** Step 1 is built now. Saving (step 2) waits for the console's import endpoint
(`docs/console-asks.md` item 31). A is not used unless we decide again.

## What the console is asked for (docs/console-asks.md item 31)

- An import endpoint that takes checked Operations records (Owners, Properties, Units, Residents, Leases, Vendors) for
  one client, updates by Old system ID, and can take one import back out. (B)
- Read the Owners and Vendors tabs of the Operations sheet. (A)
- Match the caller before the call is answered for every client, not only Buildium.
- `export_pms` gives tenants, leases and owners (asks 17 and 22), so Buildium clients need no file at all.

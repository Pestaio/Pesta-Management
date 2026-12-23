# Pesta World: plan

## Where things live
- This repo (`Pestaio/Pesta-Management`) holds Pesta World.
- `Pestaio/app-pesta-io` is the console. Read and copy from it only. Same versions: Next.js 16.3.3, React 19.2.8,
  TypeScript 5 (strict), Tailwind 4.

## Steps
1. **Scaffold and contract.** Done: app scaffold, folders, brand tokens, fonts. Contract in on 2026-12-18:
   `contracts/pesta-ops/` holds the console's schema, handoff and `core.ts` (read only, see its README), and
   `npm run gen:types` writes `src/contracts/ops.ts` (every tab, column, type and dropdown list; the Plans tab is left out).
   `tests/ops-contract.test.ts` fails when ops.ts and the schema drift apart. Not done: `scripts/demo-to-json.ts` for the
   25K workbook (git ignored output).
2. **Data.** `src/lib/world/source.ts` defines `OpsSource` (reads: `managers`, `town`, `company`, `property`, `unit`, `feed`;
   writes: `addOwner`, `addProperty`, `addUnits`, `updateWorkOrder`, `assignWorkOrder`, `recordPayment`; plus `nextId`).
   `FixtureSource` reads the template and demo JSON and writes to an in-memory store with a counter for IDs.
   `getCurrentUser()` is a stub. Every call takes `orgId`. Mapping tests (Vitest): a PM's town holds exactly their
   properties, districts match owners, window states match unit statuses, balances match the ledger.
3. **One PM's town** in Board Town (picked 2026-12-17): districts, buildings, windows, PM switcher, list view.
   Engine done and tested on generated test shapes at full size (760 buildings, 20 landlords) at
   `/world/dev/layout-test` (dev only). Waiting: the row to town mapping in `src/lib/world/map/`, which needs the contract.
   Look: simple, professional, modern (asked for on 2026-12-17). Calm tints, white walls, no outlines, soft shadows.
3b. **Map view** (asked for on 2026-12-17): every building on a real map of the United States, for one manager or the
   whole company ("All managers"). Built: state shapes (US Census based, Albers USA with Alaska and Hawaii insets) drawn
   on the server, dots sized by homes that merge when close and split as you zoom, a "Where the homes are" list by state,
   and a card per building. Position comes from the data: exact Latitude and Longitude when present, otherwise the ZIP
   code's center (said on the card), otherwise listed under "no location in the data". Never a guess.
   Needs from the data: City, State, ZIP code, and later Latitude and Longitude (docs/console-asks.md item 4).
   Weight: 110 KB gzipped HTML for a 3,800 building company map, 41 KB of map JavaScript.
3c. **Street map (Mapbox)** (asked for on 2026-12-17): a "States | Streets" switch on the Map view, and "See the street"
   on a building card. Streets opens a Mapbox map on what the states map showed (or on the picked buildings), with the
   same dots grouped by Mapbox, sized by homes. A ring instead of a filled dot means the building sits at its ZIP code's
   center. Light and dark follow the app's theme. Mapbox's code (about 530 KB gzipped) loads only when Streets is
   opened, so the first screen and the board budget do not change. Latitude and longitude go to the page only when
   the street map is on (adds about 17 KB gzipped to a 3,800 building company map).
   Without a key the Streets tab says "Street map is not set up yet". Keys: see `.env.example`.
   Geocoding: `src/lib/world/geo/geocode.ts` (server only, Mapbox Geocoding v6, permanent results, one address or
   batches of 1,000). Only a confident match on the address itself counts. It is ready for "Add a building" (step 5)
   and for filling Latitude and Longitude, but nothing calls it yet: where positions are stored is the console's call
   (docs/console-asks.md items 4 and 5).
3d. **Demo data** (asked for on 2026-12-17, until the contract files arrive): `src/lib/world/demo/` makes up a whole
   portfolio for "Pesta Property Management": 5 managers. The first is Pesta Property Management itself, sized like a real
   company for testing (asked for on 2026-12-18): 10 landlords with 3 apartment buildings of 200 homes each, and one friend
   of the office with a single family house, so 11 landlords, 31 properties and 6,001 homes in one town. The other four
   have 20 landlords and 762 properties each (they can be dropped once nobody needs a big portfolio to test with). All have residents, leases, open work orders, emergencies, this month's rent and recent
   activity by the agents (Joy: maintenance calls, Sarah: leasing and leads, Mike: emergencies). Seeded, so it is the same
   every time; dates count back from today. `getSource()` uses it until `fixtures/demo/` exists, and every screen then says
   "Demo data. Everything here is made up to show how Pesta World works."
4. **Building card.** Done: one card for the board and the list, opened by `?b=` in the address.
5. **Add a building, add a landlord.** Done: a guided card in four steps (where, whose, what, check), and a one-field card for
   a landlord. New IDs from `nextId`. On demo data what is added is kept until the app restarts.
5b. **Requests and the voice console plug-in** (asked for on 2026-12-17). Done: every request, from the resident portal
   (chat, voice note, photos) or from outside (call, text, email, website chat), is logged step by step on the building
   card, with the team (in-house staff, the agents, and the area vendors who often serve other landlords' buildings too).
   The console posts each step to `/world/api/console` (`src/lib/world/requests/intake.ts`). The console's side is in
   `docs/console-asks.md` item 6. Next: an inbox at Town Hall for requests no building matched yet.
5c. **Needs you now** (asked for on 2026-12-17: "even a kid needs to be able to manage a huge portfolio"). Done: one big
   button with a count, opening four numbered tiles (emergencies, jobs nobody has, waiting for a landlord, rent not paid)
   and one group at a time, one sentence and one Open button per item. Console requests join and leave the list as their
   steps arrive. `OpsSource.needs(orgId, managerId)`. At national scale the real sources must answer this from an index
   (open work orders, open emergencies, balances), never by reading every building.
   One tap assign: done. Each job nobody has shows "Give it to <best choice>" (area vendor, or the building's tech for
   handyman work) and "Someone else". The pick is logged and waits in the outbox for the console (`docs/console-asks.md` 7).
5d. **Vendor progress and bills** (asked for on 2026-12-17; keep it simple). Built on the Operations template, which already
   has Work Orders (Status, Cost, Billed to, Completed, Owner approval needed), Vendors (Rate, Insurance status, Payment
   terms, Gets 1099) and the Activity Log ("Work order update", "Owner update").
   - Progress: the vendor answers the agents; each answer is a step on the request (booked, started, needs a part,
     finished with photos). Nothing new to learn on screen: it is the same log.
   - Bills: one per job. Received, then Approved (by the office up to the landlord's approval limit, above it by the
     landlord), then Paid (marked in World, paid in the PMS or bank).
     **Built** (2026-12-17): Needs you now has "Bills to OK" and "Bills to pay", and bills over the limit sit in
     "Waiting for a landlord". Each item is one big button: "OK the bill", "<Landlord> said yes", "It's paid". The card
     has a Vendor Bills section (what is left to pay, what was paid, and each bill's next step). Every tap is logged on
     the job's request; a paid bill goes in the outbox for the agents to tell the vendor. Net 30 due dates. The console's
     `bill` step lands the same way. Rules live in `src/lib/world/bills.ts`. Not yet: payment method, disputes, the
     report, proof photos.
     **OK all bills** (2026-12-17): one wide button over Bills to OK, then a question with the count and the total
     ("OK 157 bills for $52,995?"), then one tap. Each bill gets the same check and log as a single tap; bills that
     moved on meanwhile are skipped and counted. Only bills within the landlord's limit are ever in that list.
   - Report: jobs finished, bills received and paid, per landlord, added to the Activity Report and the landlord's view.
   - Safety: a vendor whose insurance has expired (Vendors, Insurance status) is not offered in one tap assign.
     **Built** on demo data (made-up end dates), with the vendor portal.
   - Needs from the console: `docs/console-asks.md` item 8 (the bill step, proof photos, a Vendor Bills tab).
6. **Life:** workers, alarms, visitors, coins, Town News, agents at Town Hall, and "Play a day" to replay the demo's activity.
7. **Company view:** every PM's town as an island.
7b. **Portals** (asked for on 2026-12-17): Pesta HQ, property manager, landlord, vendor and resident, each made for its
   own user and scoped on the server to that person's records. Design and build order in `docs/portals.md`; the
   console's side in `docs/console-asks.md` item 9.
   - Built: the **landlord portal** (`/world/landlord`, demo "View as" until sign-ins): Needs your OK (yes or call me
     first on repair costs and bills over the limit), this month's money, buildings, repairs with logs, vendor bills.
   - Built: the **vendor portal** (`/world/vendor`, demo "View as" until sign-ins): new jobs (take it or can't do it),
     today, pick a visit time, one big next step per job, send the bill, bills with their step, insurance and license.
   - Built: the **resident portal** (`/world/resident`, demo "View as" until sign-ins): ask for something (to Joy),
     emergency (911 first, then Mike), my requests with their steps, my rent with the PM's own payment page when
     linked, my home, lease and who helps. Never other residents, costs, bills or the landlord.
   - Built: **Pesta HQ** (`/world/hq`, platform admin only; demo user on demo data): first things first (emergencies
     by company), each company as an island with its needs, rent and the agents' week, each property manager's health
     with a read-only Look into their World, and turning a portal off or on for a company, logged.
   - Built: **People with access** (`/world/people`, from the town's header): the PM gives each landlord, area vendor
     and resident their portal, takes back an invite or turns access off (at once, checked on every page and tap).
     Logged, and sent to the console as `portal_access`; the console makes the invite and the agents send it.
8. **SheetSource**, read-only first. Header row first, columns by name, never write calculated columns, text written with a
   leading apostrophe. Anything that needs a new ID shows "Coming soon" until the console offers an ID endpoint.

## Checks
- `npm test`: layout, palette and (later) mapping tests.
- Frame budget: `WORLD_DEV_PAGES=1 npm run build`, `WORLD_DEV_PAGES=1 npx next start -p 3200`,
  then `node tests/perf/board-frames.mjs http://localhost:3200`. Pans a phone sized board at 4x CPU slowdown and
  fails when the 95th percentile frame is over about 20 ms.

## Rendering
- SVG drawn by React for the board, one client component. Canvas only if the 25K render test misses the frame budget.
- Level of detail: zoomed out, a district is one block with totals; mid zoom, buildings; close, windows.
- Only what is on screen is drawn (culling by a simple grid index of building bounds).
- Live updates through one hook, `useTownFeed`, polling `feed(since)` every 20 seconds for now.
- One board holds at most 12 landlords and 400 buildings (`src/lib/world/towns.ts`). A bigger portfolio is shown as
  Town 1, Town 2 and so on for the same property manager, landlords in name order, never split between towns. A link to a
  landlord or a building opens the town that holds it.
- Picking a landlord (on the board, or from the Landlords page) fades every other landlord and lists theirs beside the board.

## Navigation
- Every office screen has the same main menu on the left (a Menu button on phones): Town board, Landlords, Properties,
  Map, People with access, the add buttons, the three portals and Pesta HQ. Pesta HQ's read-only look keeps its own header.

## Town health stars
Up to 5 stars from four real measures, each shown with how it was counted: occupancy, average days a work order stays
open, minutes to acknowledge an emergency, rent collected this month against rent due. A measure with no data is shown
as missing and is left out of the stars, never guessed.

## Seeing the portfolio at a glance (2026-12-18)
- Each landlord on a board has a strong color of its own (`src/lib/world/palette.ts`): lots, sidewalks, roofs and the
  filled name sign. A board holds at most 12 landlords, one hue each, never pink or magenta.
- Alerts pop up over buildings from the same list as Needs now (`src/components/world/board/alerts.ts`), asked again
  every 20 seconds: red for an emergency, gold with a count for what waits on the office, a navy coin for rent owed.
  The whole town shows emergencies only, with a count on each landlord's sign; zooming in shows the rest. "Right now"
  over the board totals them and shows or hides each kind.

## Building health, fire and flood (2026-12-18)
- Every building has one of four health levels, worked out from the same list as Needs now
  (`src/components/world/board/health.ts`): Emergency (an emergency is open), Behind (too much waits on the office:
  at least 3, or 1 in 20 homes, or more than 5% of homes with a home down), Needs care (something waits), Good. Each
  level shows its reasons in plain words. There is no score and no reward: the level changes as soon as the office
  acts, because Needs now tells the board right after each action.
- Fire, flood and gas are read from the emergency's own words (`hazardOf` in `alerts.ts`). The board then shows the
  hazard on the building itself (flames and smoke, water spreading round the lot, a gas cloud pin), a banner over the
  board that stays until the emergency is closed, the count in the browser tab, and the emergency first on the
  building card with the last step from the log. World notifies nobody itself; console item 13 asks for that.
- Landlord signs carry a health dot and a waiting count. The landlord panel lists that landlord's buildings worst first.

## Phones (2026-12-18)
Property managers do everything from a phone as well: the header shrinks to one row, the board fills the screen,
Right now scrolls as one row, alerts show one line with Open, and Needs now, the building card and the landlord panel
open as sheets from the bottom with big buttons. One tap assign and approve work the same on a phone.

## Prospects and showings with Sarah (built 2026-12-18, demo data)
Outside callers reach Sarah to ask what is open, the rent, what it takes to qualify, and to book a showing. The console
holds every calendar and does the booking (docs/console-asks.md item 12). World shows it and keeps the office's choices:
- **Leasing** in the main menu (`/world/leasing`): homes for rent, showings today and the week, and who asked.
  First come the showings Sarah could not book (the showing agent has no calendar connected): one tap gives each one to
  a showing agent with a calendar, same city first. A showing that went by gets "Came" or "Did not come".
- **Who shows homes**: two leasing agents per city, each with their calendar (Google Calendar, Outlook, Apple Calendar,
  Calendly) or none. "Ask them to connect a calendar" asks the console to send them a link.
- **What Sarah says it takes to rent**: income (2, 2.5 or 3 times the rent), deposit (half, one or two months) and pets.
  Three choices each, one tap, Save. Sarah answers from these.
- The same showings sit in Needs you now ("Showings nobody can do") and on the building card (Showings). Acting in one
  place updates the others. Showings are not pinned on the board, to keep it calm.
- From the console: a `showing` step and an `applied` step in the intake. To the console: outbox items `showing`,
  `calendar_link` and `leasing_rules`.

## The office's lists: Residents, Repairs, Rent, Vendors (built 2026-12-18, demo data)

Anyone coming from Buildium, AppFolio or Yardi looks for these pages first, so the main menu has them next to the board.
All four share one shape, learned once: a title and one plain sentence, a search box, big chips that filter, the rows,
and Back and Next. Rows read like a table on a laptop and stack as cards on a phone. Tapping an address opens the
building card on the same page.

- Residents (`/world/residents`): everyone who lives in the town or is about to. Chips: Everyone, Owe rent, Lease ends
  soon (60 days), Repair open, Moving in. Each row opens that resident's portal.
- Repairs (`/world/repairs`): every work order and emergency. Chips: All open, Emergencies, Nobody on it, Waiting for
  landlord, Being fixed, Waiting on parts, Done. Giving a job to someone stays one tap in Needs you now.
- Rent (`/world/rent`): this month's total, each landlord's share with a bar, and everyone who still owes, biggest first.
  World shows what came in; payments happen on the company's own payment page.
- Vendors (`/world/vendors`): the area vendors, their jobs now and unpaid bills, with chips per trade. Each row opens
  the vendor's portal.

Reads: `OpsSource.residentList`, `repairList`, `rent`, `vendorList`, each with `orgId`, the manager and a `ListQuery`
(search words, one chip, page). Searched, filtered and paged on the server, 25 rows a page, so thousands of homes stay one
short page. Demo answers come from `src/lib/world/demo/office.ts`, which reads each building once from the same demo data
as the board and the portals, so the numbers agree everywhere. Tests: `tests/office.test.ts`.

## Agent results (built 2026-12-18, demo data)

The proof page, second in the main menu (`/world/results`). Pesta wins first on the calls and messages nobody answers:
after hours, weekends and leasing prospects. So the page leads with one sentence: while your office was closed, your
agents answered this many calls and messages. Then four tiles (answered after hours, how fast, tours booked by Sarah,
emergencies sent to help by Mike), Sarah's leasing steps (asked, tour booked, came, applied), every day as bars in and
after office hours (with a table view), who did it (each agent marked as a virtual assistant) and how people reached them.

Every number is counted from each request's own times (`OpsSource.agentResults`, `src/lib/world/demo/results.ts`);
none is typed in. The demo office hours are weekdays 8 AM to 6 PM and the page says they are made up; real hours come
from the console (docs/console-asks.md item 14). Chart shades are the brand navy and gold, stepped to pass the colour
checks in light and dark. Tests: `tests/results.test.ts`.

Why this page: a company can start by forwarding its calls to the agents, the way one client does today, and see every
call logged here. They move the rest of their work over one piece at a time.

## World and the voice console together, over MCP (built 2026-12-18)

The console already has an MCP server (`/api/mcp`, JSON-RPC over one POST, a console API key as Bearer). World is a
client of it, on the server only and read only (`src/lib/world/console/`):
- `mcp.ts` calls one tool and turns every failure into one plain sentence, never the key.
- `calls.ts` turns each call from `list_calls` into the same steps the console's intake posts (received, answered, a
  work order, a booked tour as a note), through `parseEvent`, so codes and card numbers are taken out the same way. The
  caller's phone number is not kept.
- `bridge.ts` gives the status (`get_client`, `call_stats` for 7 days) and the pull (`list_calls` since the last pull,
  up to 500 calls a time). A call already in World's log is counted, not added again.

On screen: "Live from your voice console" on Agent results, kept apart from the demo numbers: connected or not (and how
to connect), the console's own week, and "Bring in new calls". A call whose address World knows lands on that building's
card and in Needs you now; one without lands in every town's Needs you now, so nobody misses it.

This is how a company starts: forward the calls to the agents, connect World, and every call shows up here. They move
the rest over one piece at a time. Settings: docs/deploy.md "Connect World to the voice console". Tests:
`tests/console-mcp.test.ts`.

## Team sign-in and real clients in Pesta HQ (built 2026-12-18)

The sign-in comes first so real data is never on an open page. One team password in the server's settings, a signed
cookie for 12 hours, checked in `src/proxy.ts` for every World page (`src/lib/world/sign-in.ts`). It is a bridge: when
World moves into the console it uses the console's logins and roles instead.

With the sign-in on and a read only staff key, Pesta HQ lists the clients picked in the settings and shows each one live
from the console (`src/lib/world/console/clients.ts`, `/world/hq/client/<id>`): who they are, office hours, emergency
contact by name, properties, the workforce and whether each agent is live, the phone lines, the week, and the latest 25
calls. Nothing is stored; names come from the console, never from World's code. Agents still in draft show as "Not live
yet", so the team can spot one that should be answering. Next: the client's own login, then their buildings on the board
once their properties are in the console or imported from their old software. Tests: `tests/sign-in.test.ts`.

## A client's World from the console (built 2026-12-18)

Each client picked in `PESTA_CONSOLE_CLIENTS` opens as its own read-only World from Pesta HQ (`/world/hq/look?org=console-<id>`),
behind the team sign-in. `src/lib/world/console/world.ts` reads get_client, list_agents and list_calls and builds the town
in memory (kept 60 s, never written): properties become buildings under one district, "Landlords not in the console yet";
calls become requests through `callEvents`, matched by street address; only live agents join each building's team.
- The console puts lists under a name (`{ calls: [...] }`, `{ agents: [...] }`); `listOf` in `mcp.ts` reads them. The test
  fakes now answer exactly as the console's `/api/mcp` route does (`tests/support/console-answer.ts`).
- The console does not give a building's homes, so its windows are `HOMES_NOT_KNOWN`: the board draws the smallest
  building and every count of homes (header, landlord panel, lists, card, screen reader labels) says "Not known".
- Still missing from the console: homes per building, landlords, building type. Ask for them in console-asks.md before
  the client Worlds can show occupancy.

### Moving a client's knowledge into their World (started 2026-12-18)

The focus now: each client's properties, tenants and everything Pesta already knows about them come into their World
first; then the leasing department, so a client can run leasing wholly in World with their showing calendar connected.
- Properties and homes, from the client's own property system. The console keeps a read-only copy of a client's
  Buildium (`mirror_pms`). `src/lib/world/console/pms.ts` reads it with `mirror_pms_status` and `export_pms` (properties
  and units, 500 a page, kept ten minutes): each active property is a building with its address, type and year built,
  and each unit is a window, lived in or listed for rent. A unit that is empty and not listed has no window state, so it
  draws as not known. The building card lists its homes: number, status, beds, baths, size and market rent.
  Properties in the console's own list that the copy does not have still join, with homes not known.
- In a client's World the board leaves out the rent chip ("All rent paid" would be a guess): rent is not in the console.
- Tenants, leases and owners are in the console's copy but `export_pms` does not give them: console ask 17.
- What the agents know, from the console's Rules and facts page (`get_rules_and_facts`, read only;
  `src/lib/world/console/knowledge.ts`). Only the "Knowledge:" sheets are read: the house rules are the agents'
  instructions and a sheet about what is not published is private, so neither is shown. Every sentence that speaks of a
  code, password, keypad, lockbox, alarm, Social Security number or bank or card number is dropped whole. A sheet about
  the buildings gives a building for each paragraph that opens with an address ("The Alder, 12 Alder Way, Springfield
  94110."). For a client with no property system copy these are their buildings (homes not known); for either, the
  building card shows "What the agents know about it", sentence by sentence.
- A call lands on a building by its street address or by the building's name, as callers say it.
- A call the agent settled (`resolved`) is closed in World, so it no longer sits in Needs you now. An emergency stays
  open until the office closes it.


### Leasing in a client's World (started 2026-12-18)

Each client World has a Leasing room (`/world/hq/leasing?org=console-<id>`, read only from Pesta HQ for now; links from
the HQ banner and from Town Hall). `src/lib/world/console/leasing.ts` builds it from what the console already has:
- Prospects: every call in the last 100 that came from someone looking for a home (caller type prospect, a booking, or
  a call filed as booked or lead; spam and no contact left out), newest first, with the agent, the building and the
  summary. The summary keeps whole sentences only, and a phone number or email in it reads "(number in the console)".
- Stage: "Tour booked" when Sarah booked one (the day as the caller said it, until console ask 15 gives a timestamp),
  "Visit to schedule" when the console's waiting list (`list_messages`) holds a visit for that call, else "Asked".
- Homes listed for rent, from the property system copy, each opening its building card.
- What Sarah tells callers: the knowledge sheets about renting, pets, fees, tours and moving in.
- Showing calendar: whether a calendar is connected in the console (`get_client_details`), since when, the ways to
  connect one (Google books live, Calendly sends a link, Outlook and others asked of the console) and a link to the
  console's own page to change it. World holds no calendar sign-in.
- Still to come so a client can run leasing wholly in World: their own sign-in, and the office's moves kept in World
  (stage, notes, who shows it, came or not), sent to the console's outbox as in console ask 12. Times of tours need
  console ask 15.

### Client sign-in (built 2026-12-18)

A client signs in with the login they already have for the voice console: one big "Sign in with Pesta" button on the
sign-in page, and the team password moves under "Pesta team" (`src/lib/world/pesta-login.ts`, routes under
`/world/sign-in/pesta`). It is the console's own OAuth sign-in for apps, read only, used just to learn the company: the
key is used once for `get_client` and revoked at once. Only a company in `PESTA_CONSOLE_CLIENTS` gets in.
- The session names the company (`<until>.<slug>.<signature>`); which company never comes from the address.
- A client opens only `/world/mine` (their board and list, Town Hall, building cards) and `/world/mine/leasing`; the
  proxy sends every other page there. They never count as Pesta HQ, and the read actions let them load only their own
  company (`mayLookAt`). Changes and the demo "View as" are refused for them.
- Next: the office's leasing moves kept in World (stage, notes, who shows it, came or not), then console ask 18 so the
  console's approval page is one tap. Tests: `tests/pesta-login.test.ts`.

### Leasing moves (built 2026-12-18)

The client's own office writes down what happened with each prospect, on their Leasing page: one "Update" button opens
"What happened?" with the next sensible steps as big buttons, "Who shows the home" and "Add a note".
- Since 2026-12-18 the stages are the Operations sheet's own Lead status words from `src/contracts/ops.ts`: Contacted,
  Tour booked, Toured, Applied, Approved, Lease signed, Lost (New is left out: every prospect already talked to an
  agent). A missed tour is not a Lead status, so "Did not come" (offered after Tour booked) writes a note. The console's
  own read shows as Tour booked or Contacted, with a "Wants a visit" tag while a visit waits for a time. Moves saved
  with the earlier words (tourBooked, toured and so on) are read as the sheet's word; a saved "noShow" reads as that note.
- `src/lib/world/leasing-moves.ts` (pure): the stages, the checks (no card, bank or Social Security numbers, codes or
  passwords in notes; just a name for who shows it), and adding the moves up per prospect. The office's stage shows in
  place of the console's once set; "Leases signed" joins the numbers at the top.
- `src/lib/world/moves-store.ts`: moves are only ever added, each with a random id, in Postgres (`DATABASE_URL`, table
  `world_leasing_moves`, made on first use). Without a database, saving says it is not switched on: a real client's
  moves are never kept in memory, where a restart would lose them.
- Only the company itself (signed in with their Pesta login) can save, and only for their company; Pesta HQ sees the
  moves read only. Who in the office made each move is not known yet (console ask 18 asks for the person).
- Next: the console reads these moves so Sarah knows (console ask 19), and a showing time with a calendar once ask 15
  gives tours a timestamp. Tests: `tests/leasing-moves.test.ts` (the store's part runs with `WORLD_TEST_DATABASE_URL`).

## Town Hall: the office (built 2026-12-18)

**Removed on 2026-12-18 (owner: "that town hall is useless").** It only repeated what the menu and the alerts in
the top right corner already give. The board is now just the landlords' blocks and parks; Repairs, Rent, Leasing,
Residents, Vendors and Agent results are in the menu. What follows is kept as a record.
Its leftover code (the card's data methods, the week counted from console calls and its styles) was taken out
in the launch cleanup on 2026-12-19; `src/lib/world/console/hours.ts` stays, tested in `tests/console-hours.test.ts`.

Town Hall was a drawing. It is now the office in the middle of the board, and the first thing to open each morning.
Tap it on the board (or "Town Hall" in the menu, from any page) and its card opens (`?hall=1`, so Back closes it):
- Needs you now, by group, with a button that opens the list.
- While the office was closed: after-hours requests this week and how many the agents answered, then requests,
  answered, half answered within, work orders, tours booked and emergencies, with a link to Agent results.
- The voice console's own last seven days (calls, minutes, waiting for a person, how calls were filed), when connected.
- At the front desk: each agent, their job, and what they did this week.
- Showings today, who shows each, and the showings and people still waiting. Rent for the month: paid of due.
- Office rooms: one big door to Repairs, Residents, Rent, Vendors, Leasing, Agent results, Landlords, People with access.

`src/lib/world/town-hall.ts` only picks and adds up what the source already counts (needs, agentResults, the new
`frontDesk`, leasing, rent, consoleStatus); `tests/town-hall.test.ts` checks each number against those pages. Each part
loads on its own: one the data does not have says so in plain words, and the rest still show. In a client's World from
the console, Town Hall shows the console's week and live agents, and says showings and rent are not in the console yet.
Pesta HQ sees it read only, without the office rooms.

A client's "While the office was closed" is counted from that client's own console calls of the last seven days
(`list_calls` with `since`, paged back with `until`, up to 1,000 calls; past that it says it counted the latest only).
Spam and calls with no one on the line are left out, and each call counts once. After hours means outside the office
hours the console keeps for the client, read the console's way (`src/lib/world/console/hours.ts`; no zone means Los
Angeles). With no office hours on record it says so and counts nothing as after hours. Half answered within stays
"Not in the data" until the console sends reply times. Tests: `tests/agent-week.test.ts`.

## One look for every page

Every menu page is built from the same small page kit (`src/components/world/kit/`), so a person who learns one page
knows them all:

- A short title with one plain sentence under it, and the page's own controls (like 7 days, 1 month, All time) on the right.
- The numbers that matter, as tiles. On Leasing they are tabs: each tile opens its part of the page, one part at a time,
  and the open part is kept in the address. On the office lists (Residents, Repairs, Rent, Vendors) each tile shows only those.
- Calm white panels. A gold edge only where something waits for a person.
- Rows that open in place with one tap: a face or a date, the name with a soft status label, one line of facts, one line
  of what it is about. A quick action (call back, give it to someone) stays on the row; everything else is inside.
- One strong navy button at most per row. Everything else is a quiet outlined button.
- Plain, light tables for Properties and Landlords, numbers on the right in Plex Mono, with an occupancy bar.
- Works in dark mode, with a keyboard (44 px targets, gold focus ring), and on phones.

# Pesta World portals

Asked for on 2026-12-17: five portals, each made for the one person using it. Everyone works on the same data and the
same request logs (one truth, from A to Z). What changes is how much of it a person sees, what they can tap, and the
shape of the screen.

The rule for all five: a kid could use it. One screen answers "what do I need to do now?", one big button per thing to do,
plain words, nothing that belongs to someone else.

## Who sees what

| Portal | Who | Sees | Scoped by | Device first |
| --- | --- | --- | --- | --- |
| Pesta HQ | Pesta's own team (super admin) | Every company | Platform role | Desktop |
| Property manager | The PM company's staff | Their company; their own town first | Membership in the org | Desktop, works on a phone |
| Landlord | A landlord the PM invites | Their own buildings only | Owner ID (Owners tab) | Phone and desktop |
| Vendor | A vendor the PM invites | Jobs and bills given to them, across every PM and landlord they work for | Vendor ID (Vendors tab) | Phone |
| Resident | A resident the PM invites | Their own home and lease | Resident ID (Residents tab) | Phone |

Every data call still goes through `OpsSource` with an `orgId`, and now also with a **viewer**: who is asking and what
they may see. The scoping happens on the server, never in the browser. A landlord's screen can never ask for another
landlord's building, because the server only hands out what that viewer's ID owns.

## 1. Pesta HQ (super admin)

For the Pesta team running many PM companies. Never shows Pesta or plan prices (rule).
- Home: every company as an island, sized by doors, with Needs you now counts and the agents' work this week.
- Open any company's World exactly as its PM sees it, read only by default, with a clear banner saying so.
- Health: which companies have emergencies open, jobs nobody has, bills late, data that stopped coming in.
- Access: see who has which portal in each company, and turn a portal off for a company.

**Built (2026-12-18), on demo data:** `/world/hq`. On real data only a platform admin opens it; on demo data it opens
for the demo user, labelled demo. It shows:
- **First things first:** each company with emergencies open, and one button to the town with the most.
- **Each company** as an island (bigger for more homes, one hill per manager's town, a red flag where an emergency is
  open), its managers, landlords, buildings, homes and occupancy, and when the voice console last sent something.
- **Needs someone now:** the same counts as each manager's Needs you now, added up, plus bills past their due date.
- **Rent this month** collected against due, and **the agents' last 7 days**: requests Joy, Sarah and Mike were on.
- **Each property manager:** homes, occupied, emergencies, nobody on it, bills past due, rent in, requests in 7 days,
  and a Look button that opens that manager's World read only (`/world/hq/look`), with a banner saying so: no add
  buttons, no give or OK buttons, the building card opens to read.
- **Portals:** turn the landlord, vendor or resident portal off or on for a company (two taps to turn off). A portal
  that is off shows its people a plain note and refuses every tap on the server. Each switch is logged with who and when.
- Who has a portal shows "nobody yet" until the console gives sign-ins (`docs/console-asks.md` item 9).

**Changed (2026-12-19): one company list, real clients only.** HQ no longer shows the made-up demo company next to the
real clients: it was not a client, and it shared a name with one. Each client in the voice console is now a full company
section, read live from the console and each streamed in on its own (`src/components/world/hq/ClientCompany.tsx`):
- **Who manages it:** a name and a title each, saved once by the Pesta team in HQ ("Add who manages", kept in World's
  database with the company's saved moves, never in the code). Until saved, the property managers the client's
  property system names. The console keeps the people who sign in, mostly without a name (console ask 30).
- **Managers, buildings, homes and occupied**, from the client's World (its property system copy and fact sheets).
- **Needs someone now:** emergencies, jobs nobody has, jobs with no news, showings nobody can do, calls with no
  building, and messages waiting, as the company's own World counts them.
- **The agents, last 7 days:** calls by agent with its job, tours booked and urgent calls (`console/company.ts`).
- What a full portfolio has and the company does not have in World yet (landlords, rent, bills) is a faint ghost, with
  no number and no words about it.
- One button opens the company's World; Agents and details opens its console profile.

## 2. Property manager (exists today)

The town board, Needs you now, the building card, one tap assign, vendor bills. Added for the portals:
- **People with access** on each landlord, vendor and resident: "Give access" makes an invite link, "Turn off" takes it
  back at once. World never sends the link: the agents send it from the console (no real messages from World).
- What each portal shows is set by the PM with plain switches (for example: show landlords the bills, or not).

## 3. Landlord portal

For the landlord to see their money and say yes or no, without calling the PM.
- **Needs your OK:** bills and repair costs over their approval limit. One button each: "Yes, go ahead" or "Call me
  first" (the agents call them from the console). This closes the loop built in vendor bills.
- **This month:** rent due, collected, still owed; occupancy; homes for rent and moving in.
- **My buildings:** a small board with only their district, same windows and colours.
- **Repairs:** open and finished jobs with photos and the whole log, in plain words.
- **Statements:** month by month, ready to download. Approval limit shown; changes go through the PM.
- Never sees: residents' private details beyond names and units, other landlords, PM staff notes, vendor rates for
  other landlords.

**Built (2026-12-17), on demo data:** `/world/landlord`. On demo data it first lists the 100 demo landlords by town
("View as", labelled demo); `?as=` picks one. A real landlord will land straight on their own portal once the console
gives sign-ins (item 9): `src/lib/world/viewer.ts` takes the landlord from the signed-in user first and refuses
everyone else.
- Needs your OK: repair costs and vendor bills over the landlord's limit, biggest first, six at a time. "Yes, go
  ahead" writes the yes on the job (a bill then moves to the office's "Bills to OK"; a repair can go ahead). "Call me
  first" is logged and shows "You asked for a call". Both go to the console's outbox as `owner_answer`.
- This month: rent collected of rent due, still owed, homes lived in, repairs open, vendor bills paid and to pay.
- My buildings, Repairs (open first, each with its whole log), Vendor Bills (who pays it and by when).
- Not yet: statements to download, photos on repairs (waits for vendor `media`), the small board of their district.

## 4. Vendor portal

For the vendor in a truck, one hand on a phone. Built around today's jobs.
- **Today:** jobs in visit order with the address, the unit, the problem, photos, and who to ask for at the building.
  Buttons in the order the work happens: "I'm on my way", "Started", "Need a part", "Finished" (add photos), "Send my bill".
- **New jobs:** jobs offered to them, with "Take it" and "Can't do it".
- **Bills:** each bill's step (Received, Approved, Paid) and the due date. Nothing to chase by phone.
- **My papers:** insurance and license dates, with a nudge when insurance expires soon (expired insurance means no new
  jobs, as planned).
- Across PMs: a vendor who works for several PM companies sees one list with each job tagged by company.
- Never sees: door or gate codes (rule: World never stores them; access is arranged by the office), rent, other
  vendors' prices, resident details beyond a first name and the unit.

**Built (2026-12-17), on demo data:** `/world/vendor`. On demo data it first lists the 176 demo vendors (8 trades in
22 cities, labelled demo); `?as=` picks one. A real vendor will land straight on their own portal once the console
gives sign-ins (item 9): `vendorViewer` in `src/lib/world/viewer.ts`.
- New jobs: "Take it" or "Can't do it". Can't do it sends the job back to the office's Needs you now ("Nobody on it"),
  where it is no longer offered to that vendor.
- Today (in progress, on the way, visits today), Pick a visit time (three one-tap times: the next two working days,
  morning and afternoon, no Sundays), Send your bill, Coming up (later visits, waiting for a part, waiting for the
  owner's OK, which says not to start yet).
- One big next step per job: I'm on my way, I'm here, start the job, Finished (or Need a part, then The part is here),
  Send my bill (how much, and the invoice number if they have one; a run of 12 or more digits is refused as a possible
  bank or card number).
- Every tap is written on the job's log, the same one the office and the landlord see, and goes to the console's
  outbox as `vendor_update`. A bill sent here lands in the office's Bills to OK (or waits for the landlord's OK when it
  is over their limit).
- Bills: still to be paid and paid lately, each with its step ("The office is checking it", "Waiting for the owner's
  OK", "Approved. Paid by Jan 16", "Paid Dec 3"). My papers: insurance and license end dates. Insurance that runs out
  within 30 days shows a nudge; run out, the office cannot pick that vendor for a new job.
- **Organized (2026-12-19):** five big tabs with counts say what to do: New, Today, Book, Bill, Later (a tab shows
  only when it has a job; Today always). A tab lists its jobs in short rows. Tapping one opens just that job: a step
  bar (Take it, Book, Go, Fix, Bill), the one big next button, and Previous job and Next job. After a tap the job stays
  open and follows itself to its new tab; a job that is done (bill sent, can't do it) closes and the answer shows on top.
  A busy vendor's page went from over 11,000 px to about 2,000 px on a phone.
- **A photo of the bill (2026-12-19):** with the bill, "Add a photo of the bill" (camera or gallery). The phone makes
  it smaller first, which also leaves out where it was taken. Before sending, the vendor draws over any bank or card
  number with a finger: the black boxes are part of the photo that is sent, so the number never leaves the phone.
  Photos only (no PDF yet), at most 15 an hour, each sent with one bill only. The office opens it on the job's card;
  the console gets its link in the bill's `vendor_update` (`media`, console ask 8).
- Not yet: photos with Finished, jobs the console sent live, several companies in one list, uploading new papers, a
  PDF of the bill.

## 5. Resident portal

For the resident on their phone. The front door to the agents.
- **Ask for something:** one big button. Chat, voice note or photos, the same channels Joy already answers. The request
  goes to the console and shows up here with every step ("Joy opened a work order", "The plumber comes Tue 10 AM").
- **My rent:** what is due, what was paid, and a "Pay rent" button that opens the PM's own payment page (World never takes
  payments and never stores card or bank numbers).
- **My home:** lease dates, the building's contacts, move in and move out steps.
- **Emergency:** a red button with the after-hours number Mike answers.
- Never sees: other residents, the landlord's numbers, vendor bills.

**Built (2026-12-18), on demo data:** `/world/resident`. On demo data it first lists five demo residents per manager,
each showing something different (a repair open, rent still due, moving in soon, all paid up, a repair done), labelled
demo; `?as=` picks one (a home's demo ID). A real resident will land straight on their own home once the console gives
sign-ins (item 9): `residentViewer` in `src/lib/world/viewer.ts`.
- Ask for something: one big button, then what it is about (a repair or a lockout, rent or my lease, something else)
  and a few words. A repair or lockout goes to Mike (every repair, not only emergencies), rent and the lease to Sarah
  (rent, leases, renewals, new prospects), anything else to Joy (general questions: pets, the pool, amenities; she
  hands rent calls to Sarah). A note under the box says never to write a card or bank number, a password or a
  door code, and text that looks like one (9 or more digits in a row, a Social Security number, a code or password
  followed by digits) is sent back before anything is kept.
- Emergency: a red button. It says first to leave and call 911 if anyone is in danger, then shows the after-hours
  number Mike answers when the console gives it (the demo has none, and says so), and lets them tell Mike in a few
  words. The office sees it at the top of Needs you now ("Sent from the resident portal. Waiting for Mike to call
  back.") and in the building's Emergencies.
- What they send is logged as a new request on their home (channel: resident portal chat), the same one the office sees
  on the building card, and goes to the console's outbox as `resident_request`.
- My requests: open first, then done lately, each with its steps as the resident may see them: "You" for them, and
  never a cost, a bill, the landlord or the landlord's answer. What happens next shows under each open one.
- My rent: what is still to pay this month (or that it is paid), the monthly rent and the last payment. "Pay rent" opens
  the PM's own payment page once the console gives its link; until then it says so. World never takes payments.
- My home: address, bedrooms, lease start and end, rent, days left on the lease, and who helps: Joy, Mike, Sarah, the
  building's tech, the leasing agent and the property manager. Moving in shows the move in date.
- My building (built 2026-12-23): their own building as a little 3D model, drawn the way the office board draws it
  (its real shape and height when the map has them), turning slowly until they drag it or tap Turn. Their home glows
  gold with a "You" tag when the drawing shows which window is theirs; a house says "This is your home". Every other
  home is a plain window: the drawing never shows another home's state. The same drawing stands in the greeting and
  jumps to it.
- Show me on the map (built 2026-12-24), so a resident finds themselves: when the address is on the real map, the real
  map opens in 3D on their building with a "You live here" pin and a Back to my home button. Otherwise (always for the
  demo, whose addresses are made up) a drawing of their street: their building with a "You are here" tag, the street
  sign from their own address, and plain blocks and trees on each side that the page says are only for the picture.
- Not yet: voice notes and photos (wait for a place to keep them), requests the console took by phone or text matched
  to the resident (wait for a Resident ID on console events), the payment page link and the after-hours number.

**Live talk (built 2026-12-18, a must):** "Talk to us now" sits right under the greeting. Each agent card opens the
console's own website widget in a dialog for a live talk with Joy (questions, repairs, rent), Sarah (lease, renewing,
moving) or Mike (emergencies), or a phone link the resident dials. Then My rent with Pay rent, Ask for something,
My requests, and My home and lease with the signed lease agreement when the data has it. Setup: docs/deploy.md.

## Access: how the PM gives and takes back a portal

1. The PM taps "Give access" on a landlord, vendor or resident. World makes a single-use invite, tied to that person's
   record (Owner ID, Vendor ID or Resident ID) and to the company.
2. The PM sends it from their own phone (built, see "Sign-in links" below); later the agents can send it by text or
   email from the console. The person opens it and lands in their portal.
3. "Turn off" ends their access at once. Every sign-in and every tap is in the Activity Log.
4. The same person can hold several: a landlord who also lives in one of the homes sees a switch between the two.

In the console this means new roles next to PLATFORM_ADMIN and ORG_ADMIN / ORG_MEMBER, written down in
`docs/console-asks.md` item 9.

**Built (2026-12-18), on demo data:** People with access, at `/world/people`, opened from "People with access" in
the town's header (not from Pesta HQ's read-only look). It shows:
- Three tabs: Landlords, Vendors (the area vendors serving this town), Residents, each with how many have access.
- Each person with where they stand: No access, Invite on its way, Has access (and when they signed in), Turned off.
  One button each: Give access, Take back the invite, Turn off (two taps), Give access again. Invites on their way
  and people turned off come first.
- Residents: a town has thousands of homes, so the list holds only residents who were given access; "Find a
  resident by name or street" finds anyone else (12 at most).
- Every change is logged on the page and goes to the console's outbox as `portal_access`. World makes no invite
  and shows none: the console makes the single-use invite and the agents send it.
- Turning access off works at once: that person's portal shows a note and every tap is refused on the server.
- When Pesta HQ has a portal off for the company, nobody can be given it, and the page says why.
- On demo data some landlords, vendors and residents are made up as already signed in, so every state shows.

**Sign-in links, built (2026-12-19).** Until the console has portal roles (`docs/console-asks.md` item 9), World signs
people in to their portal itself, with a one-time link (`src/lib/world/portal-access.ts`). World still sends nothing:
1. With the team sign-in on, "Give access" shows the person's link once, in a gold box: "Send the link" opens the
   phone's own share sheet (text, email, chat), and "Copy" copies it. The PM sends it from their own phone.
2. The link works once, for 7 days, for that one person's portal. "New link" makes a fresh one when it got lost, and
   the old one stops. "Take back the invite" stops it. Only a hash of the link is kept.
3. The person taps it and sees "Hi Ana Ruiz. This opens your resident portal, on this phone. No password needed." and
   one big button, "Open my portal". The link is used on that tap only, so a chat app's link preview never uses it up.
   A used, old or taken back link says so and asks them to get a new one from their property manager.
4. That phone then stays signed in to that one portal for 60 days from the last visit (a signed cookie of its own,
   `pw_portal`). It opens only that portal: any other World page sends it back there, "View as" is ignored, and every
   office action refuses it on the server. "Sign out on this phone" sits at the foot of each portal.
5. "Turn off" works at once: every portal page and tap reads the link's record. Their phone then sees "This phone is
   not signed in to your portal any more. Ask your property manager for a new link."
6. A landlord, vendor or resident who is not signed in lands on a page about their link, not on the team's password page.
   The team or a client signing in on a phone ends a portal sign-in on it: one person per phone.

Links are kept in World's database (`DATABASE_URL`, table `world_portal_links`), so they outlast a restart. Without a
database only the made-up demo company's links are kept, in memory. Real clients' landlords, vendors and residents get
links once their records are in World (`docs/console-asks.md` items 16 and 17).

**Vendors in a real client's World, built (2026-12-29).** A client's vendors and their jobs are already in the
console's copy of its property system, so People with access opens for vendors there
(`src/lib/world/console/vendor-access.ts`):
- The Vendors tab lists the active vendors with a job in this town, busiest first, with their trade and open jobs. A
  long list shows the first 30 and a find box ("Find a vendor by name or trade"). Anyone given access always stays in it.
- Landlords and Residents say "Not open yet" and why: they wait for owners, tenants and leases in that copy
  (`docs/console-asks.md` ask 45).
- The client's office (signed in with their Pesta login) or the Pesta team gives access, with the same one-time links.
  Only World's own links change: nothing goes to the client's property system.
- The vendor's portal shows their own open jobs (where, which home, the problem, its status, when opened) and how
  many they finished, from the copy, with its date. It is read only: no steps, bills or papers, because World does not
  write to the client's property system. The vendor updates a job the way they do today, and the next copy brings it.

## Build order (proposed)

1. **Viewer and scoping** (built for landlords, vendors and residents) under `OpsSource`, with a demo "View as" switch (labelled demo) so every portal can be seen today.
2. **Landlord portal** (built), because it closes the vendor bills loop: bills over the limit get their yes from the landlord.
3. **Vendor portal** (built), because vendors' progress and bills are the next thing asked for.
4. **Resident portal** (built), the front door to the agents.
5. **Pesta HQ** (built): every company, first things first, each manager's health, read-only look, portal switches.
6. **People with access** (built): the PM gives, takes back or turns off each person's portal.
6. The PM's "People with access" and the invite flow, once the console adds the roles (item 9).

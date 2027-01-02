# Asks for the Pesta console (app-pesta-io)

Pesta World never changes the console. These are the things it needs from it.

The short checklist of what to build next (items 31 and 34 to 39) is in `docs/console-checklist.md`.

1. **Push the Operations contract files.** Done (console main, 04ef4eb, 2026-12-17). World copied the schema, the
   handoff and `core.ts` into `contracts/pesta-ops/` on 2026-12-18, and `src/contracts/ops.ts` is generated from the schema.
   The workbooks and the template rows are not copied: their example rows carry management plan prices.
2. **ID endpoint.** One place that hands out the next ID for a tab (Owner, Property, Unit, Work Order, Rent Ledger entry),
   so two writers never collide. Until then SheetSource is read-only for anything that needs a new ID.
3. **Feed endpoint.** New Activity Log and Calls rows since a time, for `useTownFeed`. Later as server-sent events or a webhook.
4. **Exact map positions.** The Map view places a building at its ZIP code's center until the data has its exact position.
   Asked for: `Latitude` and `Longitude` columns on Properties (or the console's Property model), filled when a building is
   added or its address changes, by a geocoder on the server. `src/lib/world/geo/geocode.ts` is ready and moves into the console with the merge;
   its key lives only in the server environment, never in code or in the browser.
   The same service can power the address autocomplete in "Add a building". Pesta World only reads the two numbers.
   Until then the map says plainly which dots are placed by ZIP code.
5. **Street map: Mapbox (decided 2026-12-17; free map added 2026-12-19).** Since 2026-12-19 the Streets tab works
   with no key: OpenStreetMap streets from OpenFreeMap, drawn with MapLibre. Mapbox stays the upgrade: the Streets tab
   uses it, and the geocoder places buildings at their exact address, when these are set on the server (never in code,
   never in git):
   - `MAPBOX_PUBLIC_TOKEN`: a public token (`pk.`), restricted in the Mapbox account to Pesta's web addresses, scopes
     for styles and tiles only. It is sent to the browser to draw the map. A secret token here is refused.
   - `MAPBOX_GEOCODING_TOKEN`: a secret token (`sk.`) for Geocoding, server only.
   - Optional `MAPBOX_STYLE_LIGHT` and `MAPBOX_STYLE_DARK`: Pesta styles made in Mapbox Studio (navy and gold, no pink).
     Without them the stock Mapbox light and dark styles are used, softened toward Pesta's map colors.
   Asks: a Mapbox account owned by Pesta, the two tokens, and a decision on where geocoded positions are stored
   (item 4). Mapbox's terms require permanent geocoding for positions that are kept; the geocoder always asks for it,
   which is billed differently from temporary lookups. Map loads and geocoding are billed by Mapbox per use.
6. **Pesta World as a CRM target (the voice console plug-in).** Pesta World is the CRM; the voice console plugs into it.
   Every request the agents answer, on every channel, is logged in World step by step, from the first word to the close.
   World only listens. It never calls, texts or emails anyone.

   **What to add in the console:**
   - A fourth CRM kind next to `zoho`, `leadsimple` and `zapier` in `src/lib/crm/push.ts`: `pesta_world`, with
     `url` (World's `/world/api/console`) and `secret`. Like Zapier, off until a test event reached World (`verified`).
   - `pushCallToCrm` files a call once, after it ends. World needs one event per step, so also post from where each step
     happens: the call or message coming in, `CallLog` finished (the agent's answer), each `ToolCall` that is done
     (`create_work_order`, `book_tour`, `create_lead`, `page_on_call`, `take_message`), each `Dispatch` status change
     (sent, accepted, declined, no answer, ETA booked), the resident being told, and the close.
     Same retry rules as the other CRMs (`CRM_MAX_ATTEMPTS`, `CRM_RETRY_AFTER_MS`); World keeps each `event_id` once,
     so resending is always safe.
   - The resident portal channels: chat, voice note and photos. Outside channels already exist (call, SMS, email,
     website chat widget). A portal message comes in like the widget's, with `channel` set to the portal one.

   **How to post:** `POST /world/api/console`, `Content-Type: application/json`,
   `Authorization: Bearer <PESTA_WORLD_INTAKE_SECRET>` (at least 32 characters, server environment only on both sides).
   World takes the organization from its own server setting (`PESTA_WORLD_INTAKE_ORG`), never from the event.
   After the merge this becomes a direct function call inside the console, with the organization from the bot's org.

   **Every event** has `event_id` (unique per step), `request_id` (the console's ID for the conversation, the same on
   every step of it, for example the `CallLog` ID), `at` (ISO time, UTC) and `step`. Optional `by`: a name, or
   `{ "name": "Joy", "agent": true }` for an agent.

   | step | extra fields |
   |---|---|
   | `received` | `channel` (`call`, `sms`, `email`, `web_chat`, `portal_chat`, `portal_voice_note`, `portal_photo`), `kind` (`maintenance`, `emergency`, `leasing`, `rent`, `question`, `other`), `from` `{ name, role }` (`resident`, `lead`, `owner`, `vendor`, `other`), `about` (one line), `property` `{ address, zip, unit }`, `media` `[{ type: recording, photo or voice_note, count }]` |
   | `answered` | `by` (the agent) |
   | `work_order` | `problem`, `trade` (the console's trades) |
   | `dispatch` | `vendor`, `via` (`sms`, `email`, `call`), `outcome` (`sent`, `accepted`, `declined`, `no_answer`) |
   | `scheduled` | `visit_at` |
   | `started`, `finished` | `by` |
   | `waiting` | `for` (`parts` or `owner`), optional `until` |
   | `told` | `to`, `via`, optional `message` |
   | `closed` | nothing more |
   | `note` | `text` |

   Answers: `200 { ok, matched, duplicate }` (`matched` is false when no building has that address and ZIP: the request
   is kept, not guessed onto a building), `400` with a plain `problem`, `401` without the secret, `503` when World has no
   secret set. World matches the building by street address and ZIP, so send them as the PMS has them.

   **Never send:** transcripts, recordings' contents, Social Security numbers, card or bank numbers, passwords, door or
   gate codes. World also takes these out of every text it keeps, but they should not leave the console.
   Recording and photo links stay in the console; World shows only that they exist.
7. **Collect the office's picks (the outbox), and send the job.** When the office gives a job to a vendor or tech in
   Pesta World ("Needs you now", one tap), World does not contact them. It keeps the pick for the console:
   `GET /world/api/console/outbox?since=<ISO time>` with the same `Authorization: Bearer` secret. Each item:
   `id` (keep each once), `request_id` (the console's request, or null for a job only World knows), `job_key`,
   `property` `{ address, city, state, zip, unit }`, `problem`, `trade` (the console's trade key), `assign_to`
   `{ name, role: vendor or in_house }`, `picked_by`, `picked_at`. The console sends the job the way it already
   dispatches (`Dispatch`: text, email or call), then posts the `dispatch` step back to `/world/api/console` with the
   same `request_id`. Poll every minute for now; a webhook from World later.
8. **Vendor progress and vendor bills** (asked for on 2026-12-17). Vendors report on their jobs by answering the agents
   (text, email, a call back). The console already turns those into steps World logs (`scheduled`, `started`,
   `waiting`, `finished`). Asked for on top:
   - `finished` with `media` (photos of the finished work) and a short `about` from the vendor. World shows them as
     proof on the request and in the report.
   - A new step `bill`: `vendor`, `amount` (US dollars), `number` (the vendor's invoice number), `media` (a photo or
     PDF of the bill). World checks it against the landlord's approval limit (Owner View, APPROVAL LIMIT) and the
     job's work order; over the limit it waits for the landlord, as "Waiting on owner approval" already does.
     **World takes it now** (2026-12-17), on the same request as the job:
     `{"event_id":"…","request_id":"…","at":"2026-12-17T15:04:05Z","step":"bill","vendor":"Rio Plumbing","amount":420.5,"number":"INV 2207"}`.
     `amount` must be a number of dollars above 0; anything else is refused with a plain reason. `media` is not read yet.
   - The office's taps on a bill (OK it, the landlord said yes, it's paid) are logged on the request. When a bill is
     marked paid, the outbox (item 7) has an entry with `"kind":"bill_paid"`: `bill_key`, `request_id`, `property`,
     `problem`, `vendor`, `amount`, `invoice`, `marked_by`, `marked_at`. Asked: the agents tell the vendor it is paid.
     Picks now carry `"kind":"assign"`; read `kind` first.
   - **The landlord's answer** (from the landlord portal, `docs/portals.md`). When a landlord taps "Yes, go ahead" or
     "Call me first" on a repair cost or a bill over their limit, the outbox has an entry with
     `"kind":"owner_answer"`: `ask_key`, `about` (`repair` or `bill`), `answer` (`yes` or `call_me`), `owner`
     `{ id, name }`, `request_id`, `property`, `problem`, `amount`, `vendor`, `answered_at`. Asked: on `yes` to a
     repair, the agents tell the vendor to go ahead; on `call_me`, the agents or the PM call the landlord. The answer
     is already logged on the job in World.
   - **The vendor's taps** (from the vendor portal, `docs/portals.md`). Each tap on a job puts an entry in the outbox
     with `"kind":"vendor_update"`: `job_key`, `request_id`, `vendor` `{ id, name }`, `step` (`took`, `cant_do`,
     `booked`, `on_the_way`, `started`, `need_part`, `back_on`, `finished`, `bill`), `property`, `problem`,
     `visit_at` (for `booked`), `amount` and `invoice` (for `bill`), `media` (for `bill`: the photo of the bill when
     the vendor took one, `[{ kind: "photo", content_type, size, url }]`, else `[]`; fetch `url` with the same key as
     item 26's files; any bank or card number on it was blacked out on the vendor's phone before it was sent),
     `tapped_at`. Asked: on `booked` and `on_the_way`
     the agents tell the resident; on `cant_do` the agents tell the office; on `finished` the agents ask the resident
     if all is well. Every step is already logged on the job in World. A vendor working through the console (texts,
     calls) keeps sending the same steps the console sends today; both land on the same log.
   - **What residents ask for** (from the resident portal, `docs/portals.md`). Each one puts an entry in the outbox
     with `"kind":"resident_request"`: `request_key` (World's key, for the steps to come back to), `resident`
     `{ id, name }`, `property` (with `unit`), `about` (`fix`, `rent`, `other` or `emergency`), `channel`
     (`portal_chat`), `text` (as they wrote it; World refuses card, bank and Social Security numbers, passwords and
     door codes first), `asked_at`. Asked: Joy answers `fix`, `rent` and `other` like any portal chat, and opens the
     work order for `fix`; Mike calls back on `emergency` right away. The console posts its steps back to
     `/world/api/console` with the `request_key`, so they show on the resident's request. Also asked: the PM's
     **payment page link** and the **after-hours number** per company (or per building), for the resident portal's
     "Pay rent" and Emergency; and a **Resident ID** on console events, so requests taken by phone or text show in
     the resident's own portal.
   - The agents tell the resident and the landlord (Activity kinds "Work order update" and "Owner update" already
     exist in the Operations template). World never sends these itself.
   - The Operations template has no tab for bills. Asked for in the contract: a **Vendor Bills** tab with Bill ID,
     Work order ID, Vendor ID, Property ID, Amount ($), Invoice number, Received, Status (Received, Approved, Paid,
     Disputed), Approved by, Paid on, Payment method, Link. Paying is done in the PMS or bank, never in World; World
     records that it was paid.

9. **Portals for landlords, vendors and residents** (asked for on 2026-12-17; design in `docs/portals.md`). Today the
   console knows PLATFORM_ADMIN (Pesta HQ) and, per org, ORG_ADMIN and ORG_MEMBER. Asked for:
   - Three more org roles, each tied to one record: OWNER (an Owner ID), VENDOR (a Vendor ID) and RESIDENT (a Resident
     ID). A Membership for these carries that ID, so every read can be scoped to it on the server. A vendor who works
     for several orgs has one sign-in and one Membership per org.
   - Invites for those roles: InviteToken already has `orgRole` and `email`; add the record ID it is tied to, and make
     it single use. The PM makes it in World; the agents send it (World sends nothing).
   - Turning a portal off ends that Membership's sessions at once.
   - `getCurrentUser()` handing World the role and the record ID, so `src/lib/world/current-user.ts` can stop being a stub.
   - **People with access is built in World** (2026-12-18, `/world/people`). Each change waits in the outbox as
     `portal_access`: `change` (`invite`, `cancel` or `off`), `portal` (`landlord`, `vendor`, `resident`), `person`
     (World's record ID and name), `property` (the resident's home; null for landlords and vendors), `changed_by` and
     `changed_at`. Asked for, on the console's side:
     - On `invite`: make the single-use invite tied to that record and org, and have the agents send it to the phone
       or email the console holds for the person. World never sees or shows the invite.
     - On `cancel`: make the unused invite stop working. On `off`: end the person's sign-ins at once.
     - Tell World when an invite was sent and when it was used (a sign-in), so "Invite on its way" can become "Has
       access" with the date. Today only demo data has people who already signed in.
     - Keep the access states and their log, so they last past a restart.
   - **Update (2026-12-19): World now makes the sign-in itself.** Giving access makes a one-time link (7 days, one
     person, one portal) that the PM sends from their own phone; opening it signs that phone in to that portal for 60
     days from the last visit (`docs/portals.md`, "Sign-in links"). Links are kept in World's database. So the console
     no longer has to make the invite. Still asked for: have the agents send that same link by text or email when the
     office asks (World would hand the link to the console in the `portal_access` outbox item, and never send it
     itself), and the roles above for when World moves into the console.

10. **Pesta HQ** (built in World on 2026-12-18 on demo data; `/world/hq`). Asked for:
   - `getCurrentUser()` saying when the user is PLATFORM_ADMIN, so `hqViewer()` in `src/lib/world/viewer.ts` opens HQ
     on real data. Today only the demo user can open it.
   - A list of every company (org ID and display name) for a platform admin, so `OpsSource.companies()` can list them.
     This is the one call that is not tied to one org, and only HQ makes it.
   - A place to keep each company's portal switches (landlord, vendor, resident on or off) and the log of who changed
     them, so they last past a restart. While a portal is off, the console also stops its sign-ins (item 9).
   - The time the console last sent each company something, so HQ can show when an org's data stopped coming in.

11. **Live talk from the resident portal** (built in World on 2026-12-18; the user said live talk with the agents is a
   must, so a request is handled while the resident is there, not only logged). World frames the console's own
   `/embed/[token]` page with the agent's website key, or offers a `tel:` link. Asked for:
   - A signed resident context for the embed (org, resident record ID, home), made by World's server and checked by the
     console, so the agent knows who is talking and files the conversation to the right home without asking.
   - Typing in the widget for every engine, not only the ones that have it today, for residents who cannot talk aloud.
   - Every live conversation sent to World's intake when it ends, as a request with its transcript, like a phone call.
   - Per company: where the signed lease agreement lives (a link per lease), and the rent payment link, so the portal's
     "See my lease agreement" and "Pay rent" show real ones. World never takes payments.
   - **The signed resident note, built in World on 2026-12-28, in the console's format** (its commit "The resident
     identity handshake", `src/lib/resident-note.ts`). World's server signs when the resident taps Chat: the canonical
     JSON `[org, residentId, name, property, unit]` (strings, empty when missing), `timestamp` in unix seconds, and
     `signature` = `"v1=" + HMAC-SHA256 hex of "<timestamp>.<canonical JSON>"` with `PESTA_WORLD_SECRET`. The console reads
     them as the headers `pesta-resident` (base64url of the JSON), `pesta-resident-timestamp` and
     `pesta-resident-signature` on `POST /api/embed/<token>/chat`, for 60 seconds, only for the client whose agent it
     is. A World note passes the console's own `readResidentNote` (checked on 2026-12-28).
   - **Still needed from the console: getting the note to that POST.** The chat page is the console's own, in a frame,
     and its panel makes the POST, so World cannot add headers to it. World puts the three values in the frame link's
     fragment, `<chatUrl>#pw=<note>.<timestamp>.<signature>`, which no server receives. Asked for: the panel reads
     `location.hash` when it loads, removes it with `history.replaceState`, and sends the three headers right away (a
     first request on load, well inside the minute), then the console keeps that resident on the chat for its whole
     length, since later messages come long after the minute is up.
   - **Progress after a live chat** (the console's answer on 2026-12-28): only what it knows, no guessed steps. When the
     agent opens a work order in a chat that carried a note, post `request opened` (with the work order reference) and
     `sent to <vendor>` to `POST /world/api/console` with the note's `org` and `sub`, so they show under that resident's
     My requests. Vendor booked, visit time and done wait until the vendor's reply becomes a status.

12. **Prospects and showings** (asked for on 2026-12-18). People who do not live there yet call or chat with Sarah to
   ask what is available, what it costs to rent, what they need to qualify, and to book a showing. The showing must be
   booked into the calendar of whoever will show the home. Today the console connects one calendar per company
   (Google books on the call, Calendly sends a link; Outlook and Acuity are shown as coming soon). Asked for:
   - **Showing agents**: people (the company's leasing staff or a local agent) with their own calendar each, and the
     buildings or areas each one covers. World will keep who covers which building, like vendors per area today.
   - **Any calendar** for each showing agent: Google and Microsoft 365 or Outlook first, then CalDAV (Apple iCloud,
     Fastmail and others) and Calendly or Acuity booking links. The console holds the sign-in; World never sees it.
   - Sarah reads the showing agent's free and busy times, offers real slots on the call, books the one the prospect
     picks, and sends the confirmation and a reminder (the console sends; World sends nothing).
   - **What Sarah answers from**: World's homes marked "For rent" or "Moving in" per building, the asking rent, beds,
     and the company's rules to qualify (income, deposit, pets). World would add a read for available homes.
   - Each prospect and showing sent to World's intake: the lead (name and how to reach them, never ID numbers), the
     home, the time, the showing agent, and later whether they came and applied. World shows them on the building
     card, in Needs you now and on the Leasing page.
   - **Built in World on 2026-12-18 (demo data). The wire it expects:**
     - Intake step `showing`: `showing_at` (ISO time, required), `status` (`wanted`, `booked`, `moved`, `cancelled`,
       `came`, `no_show`, required), `shown_by` (the showing agent's name, required for `booked` and `moved`),
       `calendar` (`google`, `microsoft`, `apple` or `calendly`, optional). `wanted` with no `shown_by` means Sarah could
       not book it, and the office picks who shows it.
     - Intake step `applied`: the visitor applied (no money or ID numbers, ever).
     - Outbox `showing`: `{ request_id, showing_key, change: "give" | "came" | "no_show", shown_by, visitor, property,
       showing_at, changed_by }`. For `give`, Sarah books it in `shown_by`'s calendar and tells the visitor.
     - Outbox `calendar_link`: `{ agent, asked_by, asked_at }`. The console sends that person a link to connect a calendar.
     - Outbox `leasing_rules`: `{ manager_id, income_times_rent, deposit_months, pets: "yes" | "cats" | "no", changed_by }`.
       Sarah answers callers from these from then on.
13. **Tell the office right away about fire, flood and gas** (asked for on 2026-12-18). World shows these on the board
   at once, but nobody may be looking. Asked for: when an agent logs an emergency that is a fire, a flood or a gas smell,
   the console alerts the property manager on call by phone push, text and a call until someone answers, and logs who
   was told and when. World reads that log and shows it on the building card. World sends nothing itself.

14. **Office hours and the times of every step, for Agent results** (asked for on 2026-12-18; built in World on demo
   data at `/world/results`). World counts the agents' results itself from each request's log: what came in while the
   office was closed, how fast an agent first answered, tours booked, emergencies sent to help. Asked for:
   - Each company's office hours as the console keeps them for after-hours routing: the open weekdays, the local open
     and close hour, and the time zone. World only reads them. Until they arrive, the page cannot say what was after hours,
     so it says that is missing (the demo uses weekdays 8 AM to 6 PM and says so).
   - Keep the exact time (`at`) on every intake step already sent, including the agent's first answer (`answered`) and,
     for an emergency, when the paged vendor or tech answered. World measures from these and never from typed-in totals.
15. **What World needs from the MCP server's calls** (asked for on 2026-12-18; World reads `list_calls`, `call_stats` and
   `get_client` today, read only). Asked for:
   - In `list_calls`, the property as a street address with its ZIP code (or the console's property id), so each call
     lands on the right building. Today it is free text, and a call World cannot place goes to Needs you now.
   - In `booking`, the time as a timestamp next to `when_text`, so a tour Sarah booked can go in the calendar and in
     Leasing, not only as a note.
   - The company's office hours in `get_client` (same as item 14).

16. **Each property's homes, landlord and type, for a client's World** (asked for on 2026-12-18). Pesta HQ now opens
   each picked client's World straight from the console, but `get_client` gives the properties as lines of text only.
   Asked for, in `get_client` or a new read tool `list_properties`:
   - Per property: the street address with city, state and ZIP, how many homes (units) it has, and each unit's number.
   - The landlord (owner) it belongs to, by name, so the town can group buildings into landlords.
   - The kind of property (house, duplex, apartment building) and the year built, when the console has them.
   - Each unit's status (occupied, for rent, moving in, down), when the console has it. Without it the homes show as
     "No status", never guessed.
   Until then a client's buildings show their homes, landlord and type as not known.

17. **Tenants, leases and owners from the property system copy** (asked for on 2026-12-18). A client's World now draws
   its buildings and homes from the console's read-only copy of the client's Buildium (`export_pms`, kinds `rental` and
   `unit`). The copy also holds tenants and leases (`mirror_pms_status` counts them), but `export_pms` cannot give them.
   Asked for, read only, in `export_pms`:
   - Kind `tenant`: name, phone, email, the unit and property, and move in and move out dates. Never a Social Security
     number, date of birth, bank or card number, or any password or door or gate code: leave those out in the console.
   - Kind `lease`: the unit, the tenants on it, start and end dates, the rent amount, and its status (active, future, past).
   - Kind `owner` (the rental owners) with the properties each owns, so the town groups buildings into landlords.
   - For a client with no Buildium (or Yardi or AppFolio by file), the same kinds from a spreadsheet the client gives,
     like `import_pms_file` does for work orders.

   **Update 2026-12-29: leases done.** `export_pms` now gives kinds `lease` and `tenant`. World reads `lease` and
   keeps only each lease's home, dates, status, rent and the residents' names. The tenant records also carry a date of
   birth, emails and phone numbers: World never keeps or shows them, but please leave the date of birth out of the
   export. Residents, Rent (what each lease pays) and the residents on each building card are built from it.
   Still asked for: `owner` (so buildings group into landlords), and balances or payments, so Rent can show who paid
   and who owes.

18. **Clients sign in to World with their console login** (asked for on 2026-12-18; built in World). World uses the
   console's own OAuth sign-in for apps ("Sign in with Pesta": register, `/oauth/authorize` with PKCE and scope `read`,
   token, then `get_client` to learn the company, then revoke at once). World keeps no key and never sees a password.
   Asked for, so it is as easy as it should be:
   - Know World as a Pesta app: add World's address (today `pesta-world.onrender.com`) to the apps Pesta knows
     (`KNOWN_APP_HOSTS` in `src/lib/oauth.ts`), so the approval page does not warn "Pesta does not know this app".
   - Better still, a plain "Sign in to Pesta World" page for World: no "What it may do" boxes, just "Continue as
     <email> for <company>", and straight back when the person already approved World once.
   - Let every member of a company sign in to World, not only its admins (today `stillAllowed` asks for ORG_ADMIN), with
     a role World can read (admin, property manager, leasing), so World can show each person what is theirs.
   - When World moves into the console, its own logins replace all of this.

19. **Read the office's leasing updates from World** (asked for on 2026-12-18; built in World). A client's office now
   writes down in World what happened with each prospect Sarah talked to: the stage, in the Operations sheet's
   Lead status words (Contacted, Tour booked, Toured, Applied, Approved, Lease signed, Lost), who shows the home, and
   notes (a missed tour is the note "Did not come to the tour."). Each is tied to the call id
   from `list_calls`. Asked for:
   - A read in the console of these updates (World can offer them on its outbox, `kind: "leasingMove"`, with
     `{ call_id, change: "stage" | "note" | "shown_by", value, at }`), so Sarah knows on the next call ("Glad you came
     to see 8 Oak Ct") and does not book a second tour for someone who already signed.
   - With console ask 18, the name of the person signed in, so each update says who made it.


20. **Each agent's website key in `list_agents`** (asked for on 2026-12-18). Done (console main, 4a9412d, 2026-12-18):
   the live resident portal shows Talk here for Joy, Sarah and Mike and opens each one's talk page in the portal. Residents talk
   live with a client's agents from the resident portal. World already reads every client's agents and the numbers
   that ring them from `list_agents`, for every client by itself, so their Call buttons work with nothing typed in.
   Live chat needs the agent's website key, which only the console can make (`signId("embed", bot.id)`, signed with
   `AUTH_SECRET`), and today it shows only on each agent's Website page. With thousands of clients nobody can copy
   these one by one. Asked for, read only:
   - Add `website_key: signId("embed", bot.id)` to each agent in `list_agents` (and `get_agent_details`) when its
     website channel is on. It is public by design (it sits in a client's web page), so the read scope is enough.
     World turns it into `https://app.pesta.io/embed/<key>` and opens it in the portal.
   - Let the embed page run inside World without each client listing World's address in its widget domains: allow
     World's own host (today `pesta-world.onrender.com`) for every client, the way the console's own preview is.
   - Agents are `draft` in some clients (Pesta's own demo account too). Say in `list_agents` whether a draft agent
     answers its number, so World can tell a resident "call" only when someone picks up.
   - **This is the one thing between residents and talking in the browser** (the user asked again on 2026-12-19:
     "we need to be able to call the agents ON THE SAME BROWSER without using external tools"). Today Call opens the
     phone app (JustCall on a computer). The change is one line in `listAgents` (`src/lib/api-core.ts`), with
     `import { signId } from "./sign"`:
     ```ts
     channels: b.channels.map((c) => c.kind.toLowerCase()),
     website_key: b.channels.some((c) => c.kind === "WEB_WIDGET") ? signId("embed", b.id) : null,
     ```
     The moment it is live, every client's portal shows "Talk now" in the page, with nothing set in World.
   - In Pesta's own demo account only Joy has the Website channel on. Sarah and Mike need it turned on (each agent's
     Website page in the console) to be talked to in the browser.

21. **Live typing chat with the agents** (asked for on 2026-12-18; World is ready for it). Residents must be able to
   reach the agents in real time from the portal three ways: a voice call in the page, typing, or the phone. The
   phone works today. Voice in the page works the moment ask 20 lands: World opens `/embed/<key>` in the portal, and
   the console's page already runs a live voice call with the words written out as they are said. Typing does not
   exist in the console: the website page is voice only (`src/app/embed/[token]/widget.tsx`). Asked for:
   - A typing mode on the same page, `/embed/<key>?mode=chat`: the visitor types, the same agent answers at once with
     the same instructions, knowledge and tools as on the phone, and the conversation is logged and filed like a call
     (it shows in `list_calls` with `channel: "web_chat"`, so World puts what was agreed under My requests).
     Engine keys stay in the console, as for voice.
   - In `list_agents`, `website_chat: true` for an agent whose page takes typed messages, so World shows "Chat here"
     only when someone answers.
   - Inside the page, a way to switch between talking and typing in the same conversation would be best of all.

22. **What the first two live clients still need in the console** (found on 2026-12-19, reading both clients' Worlds
   live; World's side is fixed). The clients are named in chat, never here. Each is a setting or a habit in the
   console, not a World change:
   - **Calls a summary, not the first lines of the call.** For one client every call's `summary` is the start of the
     transcript ("Thanks for calling ... This is Joy, a virtual assistant on a recorded line. How can I help?"). World
     now leaves that greeting out, but a short summary of what the caller wanted (like the other client's calls have)
     is what the office should read. Please write `summary` that way for every line.
   - **`property` on more calls.** Most of that client's calls have `property: null` even when the caller named the
     building. World now places a call by an address or building name in its summary, but only `property` is sure.
     `property` with no ZIP ("The Elm, 8 Elm Court, Springfield") is fine: World matches it.
   - **Agents marked `draft` that answer their line.** Every agent of both clients is `draft` while its number rings
     it and it takes calls daily. World now counts an agent on an active line as answering, but the console should
     mark them live (ask 20 asked for this flag too).
   - **One client's lines look not forwarded.** One call in seven days and none since early November, and no
     forwarding system chosen (`get_forwarding_steps`). Its office line probably does not ring the agents yet.
   - **Office hours and website.** One client has neither set (`get_client`: `office_hours` and `website` empty), so
     World shows its times in the console's own zone and cannot link its site.
   - **A renting fact sheet.** One client's renting answers sit only in its house rules, which World does not show.
     A "Knowledge: Renting" or "Knowledge: Applying and leasing" sheet lets the office see what Sarah tells
     prospects (World's Leasing page shows it).
   - **Owners in the property system copy.** The copy of one client's Buildium has 313 rentals and no owners, so the
     whole town is one group "Landlords not in the console yet". Ask 17 covers reading owners; the copy must also
     hold them (`rental_owner`).

23. **Start the call at once from World's Call button** (asked for on 2026-12-19; World is ready for it). The resident
   portal now shows the agent's live page inside the "Talk to us now" card when the resident presses "Call Joy". The
   page then shows its own "Start call", so the resident taps twice. World opens the page as `/embed/<key>?start=1`,
   with `allow="microphone; autoplay"` on the frame, right after the resident's press. Asked for:
   - In `src/app/embed/[token]/widget.tsx`, when the page is opened with `start=1`, start the call as soon as it has
     loaded, as if "Start call" were pressed (the press on World's button counts as the visitor's go-ahead for the
     microphone and sound). If the browser still blocks it, keep showing "Start call" as today.
   - Nothing else changes: the same host check, greeting and logging as now.

24. **A rent collection agent, and rent reminders from World** (asked for on 2026-12-19; World is ready for it). The
   office's Rent page in World lists who still owes, by landlord. Each person has a Remind button, and each landlord
   has "Remind all". World never texts or calls anyone: each tap waits in the outbox (item 7) for the console. Asked for:
   - **A rent collection agent per client.** A new agent whose job is collecting rent. It texts and calls a resident
     who owes, says how much and for which month, points them to the office's own payment page, and can offer a
     payment plan the office allows. It never takes a payment or card or bank numbers on the call. World finds it in
     `list_agents` by its `job`: any job with "collect", "delinquent", "arrears", "receivable", "past due" or "rent
     reminder" in it. Until one exists, World's Rent page shows "Not set up yet" and the reminders wait.
   - **Read the reminders from the outbox.** Each one is an entry with `"kind":"rent_reminder"`: `resident` (`id`,
     `name`), `property` (address, city, state, ZIP, unit), `landlord`, `owes` (dollars still owed this month),
     `month`, `asked_by` and `asked_at`. World asks for the same person at most once every 3 days.
   - **Post back what happened**, as for other requests (item 2): reminded, promised to pay (and the date), asked for
     a plan, or could not reach them. World shows it on the person's row.

25. **Vendors hear from us by text and email, and get asked for an update** (asked for on 2026-12-19; World is ready
   for it). World now spots a job nobody has heard about in a while: assigned or in progress with no news for 2 days,
   waiting on parts for 5, or a booked visit that passed a day ago with no news. The office sees "No news from the
   vendor" in Needs you now, a "No news in days" chip on Repairs, and an "Ask for an update" button on the building
   card. The vendor portal now has "How we reach you" (text, email or both). World sends nothing itself: each tap
   waits in the outbox (item 7). Asked for:
   - **Read `"kind":"vendor_nudge"`.** Fields: `request_id` (null for a job World started), `job_key`, `vendor`
     (`id`, `name`), `property` (address, city, state, ZIP, unit), `problem`, `quiet_days`, `asked_by`, `asked_at`.
     An agent asks the vendor where the job stands, with the link to their vendor portal, where one tap answers
     (on my way, started, waiting on parts, done). World asks a vendor about the same job at most once a day.
   - **Read `"kind":"vendor_alerts"`.** Fields: `vendor` (`id`, `name`), `alerts` (`text`, `email` or `both`) and
     `changed_at`. Keep the newest per vendor.
   - **Send every vendor message the way they chose.** New jobs (`assign` to a vendor), asks for an update
     (`vendor_nudge`), a landlord's yes to a cost (`owner_answer`) and paid bills (`bill_paid`) go by text, email or
     both, as the vendor picked; both when they never picked. Each message carries their portal link.
   - **Post back what happened** (item 2): asked, the vendor answered, or could not reach them. A vendor's tap in
     their portal already moves the job in World.

26. **Mike reads the resident's photos and videos** (asked for on 2026-12-19; World is ready for it). In the resident
   portal, when the resident picks Mike, they can take a photo, take a video (up to 20 seconds) or pick one from their
   phone: up to 3 photos and one video per message. Since 2026-12-25 Joy and Sarah get them too (ask 39); the
   `resident_request` says which by `about`, and only a repair or an emergency opens a work order. World shrinks each photo on the phone first
   (which also drops where it was taken), checks every file by its bytes, keeps it, and shows it on the request to the
   office and the resident. World never looks inside a file. Asked for:
   - **Read the files.** A `resident_request` in the outbox (item 7) now has `media`: a list of `kind` (`photo` or
     `video`), `content_type`, `size` and `url` (a path on World, `/world/api/media/<id>`). Fetch each with the same key
     as the outbox (`Authorization: Bearer`). Videos answer byte ranges.
   - **Mike looks at them.** Mike reads each photo, and a video's frames and sound, to see what is wrong: the trade,
     how urgent it is, the part or brand when it shows, and whether anyone is in danger. He writes that on the work
     order and, if it is unclear, asks the resident for one more photo of a named thing ("the label on the water heater").
   - **Post back what Mike saw** (item 2) as a `note` step by Mike, in one or two plain sentences ("Looked at the photo:
     water under the kitchen sink, from the drain pipe."). World shows it in the request's story.
   - **Mike may ask for a photo** during a call or chat: post a `note` step "Asked for a photo of ...". The resident
     opens their portal, picks Mike and sends it.
   - Never ask for or keep a photo of an ID, a card, papers or a person's face. The files are kept by World only while
     World needs them; the console keeps its own copy with the work order.

27. **The homes for rent sheet, read only** (asked for on 2026-12-19; World is ready for it). The leasing agent
   answers from each client's availability sheet; World shows the same free homes on the client's Leasing page.
   Today Pesta staff put the sheet link in World's settings by hand (`PESTA_WORLD_CLIENT_SHEETS`). Asked for, either one:
   - **The link:** `get_client_details` gives `sheets.availability` (the Google Sheets link the agent reads). World
     already reads it when it is there.
   - **Or the rows:** a read tool, `get_availability`, giving what the agent reads: building, unit, beds, baths, size,
     quoted rent (never market rent), ready date and special. World would then read nothing from Google at all.

28. **People who show homes, and their calendars** (asked for on 2026-12-19). The console has one calendar per client
   (a `calendar` connected account), so Sarah offers the day and the office confirms the time. Clients have several
   people who show homes. Asked for:
   - **A list of the people who show homes** per client: name, which buildings, and whether their calendar is connected
     (Google or Outlook), in `get_client_details` (`showing_agents`: `name`, `buildings`, `calendar`: `connected`,
     `not_connected` or `none`, `since`).
   - **Sarah books into the right person's calendar** for the building asked about, and the booking says who
     (`booking.who` already exists: the person showing the home).
   - **Sooner, from what the console already keeps:** in `get_client_details.connected_accounts`, add for a calendar its
     `label` (the account, e.g. the showing agent's Google address), `connected_by` (the member's name) and `calendar`
     (the calendar's name, such as a shared "Showings" calendar, from the saved `calendarId`). Never the credentials.
     World would then name the showing agent itself.
   - Until then the office names them once in World (Your team, Who shows the homes, "Whose calendar is it?"), and
     World marks whose calendar the console's connected one is.

29. **Keep the whole call, word for word** (asked for on 2026-12-19). `get_call` gives `transcript`, but the console
   keeps only the engine's short account of the call there (`transcript_summary`), so World shows it as "The call in
   short" next to the recording. Asked for:
   - **Keep the turns** the engine sends (who said what, in order) and give them in `get_call` as `transcript` lines
     starting `Agent:` or `User:`, one per turn. World already shows lines in that form as a conversation, with codes,
     passwords and account numbers taken out.
   - Keep the short account as `summary`, as now.

30. **Who manages each client, by name** (asked for on 2026-12-19). Pesta HQ shows each client company with its property
   managers. `get_client_details.members` gives each member's role and last sign-in, but most members have no name saved,
   and none has a title. Asked for:
   - **A name and a title for each member** (`members[].name`, `members[].title`, such as "Broker" or "CEO"), and which
     members are property managers. Never their email, phone or password in World.
   - Until then the Pesta team names them once in HQ ("Add who manages"), and World keeps only the name and title.
31. **Bring a whole portfolio into the console** (asked for on 2026-12-19; decided: the console's database is the one
   home for imported portfolios). Plan: `docs/importer.md`. World reads the client's files (CSV, Excel, Google Sheet
   links, exports from AppFolio, Buildium, Yardi, Rentvine, Knock and the rest), matches the columns to the Pesta
   Operations schema, drops what is never kept, checks every row and shows a preview. The console keeps the result, so
   Mike matches callers and every agent sees the same people. Asked for:
   - **An import endpoint, staff only, for one client**: takes checked records for Owners, Properties, Units, Residents,
     Leases and Vendors, with the schema's own column names, in pieces of up to 1,000 rows. Each row keeps its "Old
     system ID"; sending a row again updates it, never doubles it. Answers with the console's ids for each row and the
     rows it refused, with a plain reason.
   - **Every building keeps its landlord**: a building's row carries its landlord (the schema's "Owner ID" on Properties),
     sent by the landlord's Old system ID or by the landlord row sent in the same import, and the console keeps that
     link. A landlord's buildings, statements and repair approvals all hang on it.
   - **Take one import back out**: every row an import added, by an import id the endpoint gives.
   - **Read it back for World**: the same kinds through `export_pms` (or a new read tool), so client Worlds show their
     residents, landlords and vendors (this also covers asks 17 and 22).
   - **Match the caller for every client before the call is answered**, from these records, not only for Buildium.
   - The endpoint never accepts Social Security numbers, bank or card numbers, passwords, or door and gate codes, even
     if a column for them is sent.
   - **What World sends** (built 2026-12-23, `src/lib/world/import/send.ts`, `portfolioPackage`): one package per
     import, `{ version: 1, schema: "Pesta Property Operations", client, made, counts, records, leftOut }`.
     `records` has one list per tab (`Owners`, `Properties`, `Units`, `Residents`, `Leases`, `Vendors`). Each record is
     `{ ref, values, links }`: `values` uses the schema's own column names and never fills an id column (the console
     gives ids; "Old system ID" is kept as the file gave it). `links` says where it belongs by ref: `landlord` on a
     building, `building` on a home, `building` and `home` on a resident or lease, `residents` on a lease. A ref
     (`p-0k3x9a1`) only means something inside one package, is made from the record's own words, and is the same for the
     same files; it is never a row number. `leftOut` lists the never-kept columns that were dropped. Big packages can be
     sent in pieces of up to 1,000 records, parents first (landlords, buildings, homes, residents, leases).
   Until it exists, World's importer reads, checks and previews, and the Pesta team can download the checked portfolio
   (an Excel file for people, and this package as a file) to hand over; nothing is saved by World.
32. **A resident's repair or emergency is a work order from the first moment** (asked for on 2026-12-19; World is ready
   for it). When a resident sends a repair or an emergency from the portal, most often with a photo, nobody should wait
   for a call back. World sends `resident_request` with `open_work_order: true`, and, when the resident tapped what it
   is, `problem` (for example "Water leak") and `trade` (for example "plumbing"). Asked for:
   - Mike opens the work order at once, named by `problem` (or by what Mike reads in the photo when there is none),
     looks at the photos (ask 26) and sends the area vendor for `trade`, or pages the on call vendor for an emergency.
   - Each step comes back to World on the same `request_key` as an ops event: opened, sent to the vendor, the vendor
     took it, booked, on the way, done. The resident sees each one under My requests.
33. **Every step of a job, so World can count work hours saved** (asked for on 2026-12-19; World is ready for it).
   Performance now leads with the work hours the agents saved: each task they really did, times the minutes it takes
   a person (`src/lib/world/report.ts`, shown on the page as "How we count"). From `list_calls` World counts answered
   calls, work orders filed, tours booked, rent and emergency calls. It cannot count yet what happens after the call.
   Asked for:
   - **Each step after the call, on the same request**: the agent sent the job to a vendor (and to whom), paged an on
     call vendor, asked a vendor for an update, told the resident or the office where it stands, the vendor took it,
     booked the visit, finished. The ops events of item 2 carry these already; the console should post one for each.
   - **The call's own type and outcome on every call**: `call_type` and `outcome` are what the report shows under "What
     it was about" and "What came of it" for each agent.
34. **Fix a wrong answer in one tap** (asked for on 2026-12-24; see `docs/competitors.md`). Agents elsewhere keep
   giving a wrong answer even after the office fixed it. Asked for: on each agent answer, the fact it was built from
   (which fact sheet line), and a way for World to save a corrected fact that the agent uses from its very next call.
   **World's side is built** (2026-12-25, menu: Conversations). Each talk has "Joy got this wrong": it shows the fact
   the agent answered from, when the console says, and the office writes what is right. World refuses a fix with a
   code, password or bank or card number. What the console sends: on each call in `list_calls`, optional
   `"answered_from": {"sheet": "Pool and gym", "line": "..."}` (the fact sheet line behind the answer); until then World
   says the console does not say. What the console collects: the outbox item `"kind": "fact_fix"`, or all fixes at
   `GET /world/api/console/fixes` (`?client=<slug>` for a client, same secret as the outbox), each
   `{fix_id, caller, agent, about, old_fact: {sheet, line} | null, right, fixed_by, fixed_at}`, newest first. The
   console puts `right` into the agent's knowledge (or replaces `old_fact.line` with it) before the next call; for the
   same thing, the newest fix wins.
35. **Short replies, and say it is an AI** (asked for on 2026-12-24). Joy, Sarah and Mike open with "I'm Pesta's AI
   assistant", send short replies, and ask one question at a time. No walls of text to prospects.
36. **Who has this conversation** (asked for on 2026-12-24). Each conversation names who is handling it: an agent or
   a person. World needs to send "a person takes over" (the agent stops replying) and "give it back to the agent",
   and to see which one holds it now.
   **World's side is built** (2026-12-24, menu: Conversations). Everyone who talked with the agents lately, one row per
   caller, with "I'll take it" and "Give back to Sarah". World keys a conversation by the caller's number. Each step
   waits in the outbox as `{ "id": "uuid", "kind": "handoff", "caller": "+13105550101", "held_by": "person",
   "person": "Dana", "changed_by": "Dana", "changed_at": "..." }` (`held_by` "agent" and `person` null when given
   back). The newest step of every caller is also at `GET /world/api/console/handoffs` (add `?client=<console slug>`
   for a client's own), with the outbox secret, as `{ "ok": true, "callers": [ ...the same fields... ] }`. What the
   console needs to add: while a caller is held by a person, the agents do not answer that number's calls or texts
   (a kind line that someone from the office will call them back is fine), and answer again once it is given back.
   Until then the office sees who has each conversation, but the agent keeps answering.
37. **No tour without the four facts** (asked for on 2026-12-24). Before Sarah books a tour she has the move-in date,
   the budget, pets, and which home. Each booked tour carries these four, so World can show what is missing.
   **World's side is built** (2026-12-24, Leasing page). Every showing has a chip ("All 4 facts" or "1 fact missing")
   and, opened, the four facts with "Not known yet" for a missing one. What the console adds to its `showing` event,
   each only when Sarah has it: `"move_in": "2027-03-01"` (a day), `"budget": 2400` (dollars a month), `"pets": "A
   small dog"` (their words). Which home is the event's `property.unit` (a one home building needs none). Until the
   console sends them, a real showing shows the three as missing. When the office taps "Ask Sarah to find out", the
   outbox has a `showing` item with `"change": "ask_facts"` and `"missing": ["budget", "pets"]` (from move_in, budget,
   pets, home): Sarah gets in touch with the visitor before the tour and sends a new `showing` event with the facts.
   **Client Worlds too** (built 2026-12-25): a client's own Leasing page reads the facts from each booked call's
   `booking` in `list_calls`: `move_in`, `budget` and `pets` as above, and `unit` (or `home`) for which home; a one home
   building needs none. Every tour under Tours booked then has the chip and, opened, the four facts. A value that is
   not right shows as missing. Until any booking carries a fact, the page says once that the console does not send them
   yet, instead of calling every tour short. The client's own office can tap "Ask Sarah to find out" on a tour with
   facts missing; World keeps it in its database and the console collects it at
   `GET /world/api/console/fact-asks?client=<console slug>` (same secret as the outbox), as
   `{ "ok": true, "asks": [{ "ask_id", "call_id", "missing": ["move_in", "pets", "home"], "asked_at" }] }`, newest
   first. Only the console's call id and the missing facts are kept. Sarah gets in touch with the person on that call
   before the tour, then keeps the facts on the call's `booking`.
38. **Who gets the emergency call** (asked for on 2026-12-24). World keeps a short ordered list per client: first call
   this person, if no answer within N minutes call the next, then the office line. The console reads the list and
   does the ringing. World never places a call itself.
   **World's side is built** (2026-12-24, menu: Emergency calls). Each save waits in the outbox
   (`GET /world/api/console/outbox`) as:
   ```json
   { "id": "uuid", "kind": "on_call", "manager_id": "pm-1",
     "call_in_order": [{ "name": "Ana", "phone": "+15552345678" }, { "name": "Ben", "phone": "+15553456789" }],
     "wait_minutes": 2, "when": "always", "after_last": "start_again",
     "changed_by": "Your office", "changed_at": "2026-12-24T01:32:00.000Z" }
   ```
   A client's own lists (saved in their World) are read at `GET /world/api/console/on-call?client=<console slug>`,
   with the same secret, as `{ "ok": true, "lists": [ ...the same fields, one per manager... ] }`; without `client`
   it gives the lists of the company the outbox serves.
   `when` is `always` or `office_closed`. The newest one for a manager replaces the one before. Up to 5 people,
   US numbers only. A client's own office saves its list from its World (kept in World's database); the Pesta team
   only reads it from Pesta HQ. What the console needs to add: collect `on_call`, and when the maintenance agent takes
   an emergency, ring the people in that order, waiting `wait_minutes` for each, and start again after the last.
   Until then the list is saved but the agent does not use it yet.
39. **Chat with the agents like a real person, with photos, everything logged** (asked for on 2026-12-25). The user:
   "with mike and all of the other agents i want to be able to have a live chat conversation sending the photos etc,
   but for me as tenant to be able to talk like if i was chatting with a real human being, sending photos etc while on
   the background everything is being logged into the system". This joins asks 11, 21 and 26 into one goal:
   - Live typing chat with Joy, Sarah and Mike on each agent's page (`?mode=chat`), answers in seconds, short and warm
     (ask 35), with `website_chat: true` in `list_agents` (ask 21).
   - Photos and short videos in the chat to any of the three, read by the agent and answered in the chat. A repair
     photo goes to Mike in the same conversation (ask 26 covered Mike only).
   - The agent knows who is writing from a signed resident context (ask 11).
   - Every message, photo and step is logged as it happens on one request (`POST /world/api/console`), and the chat is
     in `list_calls` with `channel: "web_chat"`.
   World's side today: the portal shows "Chat with Joy" (and Sarah, Mike) next to Call once `website_chat` is true,
   and opens `/embed/<key>?mode=chat` in the same card as a call (added 2026-12-27; before that World read the link
   but never showed it). Photos and
   videos go to any of the three from the portal's message box (built 2026-12-25): with Mike they open a work order at
   once; with Joy or Sarah they wait for an answer. Each comes to the console on the `resident_request` outbox item with
   `about` (`fix`, `emergency`, `rent` or `other`) and `media`, as in ask 26. The portal asks for no card, check, bank
   papers or ID; World never looks inside a file, so the console's agent must not keep such a photo either.

   **Checked against console main on 2026-12-27 (read only).** Done: `website_key` in `list_agents` (ask 20). Not
   there yet, in the order that makes live chat work:
   1. Open the agent's page inside World: `src/app/embed/[token]/page.tsx` only opens on hosts in the client's
      `widgetDomains`. Allow World's host for every client (ask 20).
   2. Typing on that page, `?mode=chat` (ask 21). `widget.tsx` is voice only today.
   3. `website_chat: true` in `list_agents` for each agent that takes typing (ask 21).
   4. A photo and short video button in the chat; the agent looks and answers in the chat (asks 26 and 39).
   5. The signed resident context, so the agent knows who is writing and which home (ask 11). World adds its half
      once the console says the format.
   6. Each step posted to `POST /world/api/console` as it happens, `channel: "web_chat"`, and the chat in
      `list_calls` (asks 1 and 21). Nothing in the console posts to World yet.
   7. Read World's outbox (`GET /world/api/console/outbox`): messages and photos residents already sent from the
      portal wait there (ask 7, ask 26). Nothing in the console reads it yet.
   8. Optional: `start=1` starts a voice call at once (ask 23).

40. **Know when the office called someone back about a visit** (asked for on 2026-12-26). In a client's World,
   Leasing's "To call back" lists the visits waiting in `list_messages` (`waiting`, kind visit, tour or showing). Once
   the office calls the person, it taps "Tour set" or "Done, no tour"; World keeps that as a leasing move with the
   sheet's own words (`Tour booked` or `Contacted`) and takes the person off its list. The console's own message stays
   open, because World never writes to the console. Asks:
   - Read the visits World closed, from a read endpoint next to World's other console ones (`/world/api/console/...`,
     World adds it when the console is ready to read it), and close the matching message in the console's inbox, so
     the office never sees it twice.
   - Or give each waiting visit a `closed_at` and `closed_by` that the console sets when its own staff closes it, so
     World stops listing it too.
   Until one of these is there, a visit closed in World still counts in the console's `messages_waiting`.

41. **More from the resident on a request already sent** (asked for on 2026-12-27; World is ready for it). The
   resident can open a request under My requests and tap "Add more" to write more or add a photo, like writing back
   to a person. It stays on the same request. World puts it in the outbox as its own item:
   `kind: "resident_more"`, with the same `request_key` as the first `resident_request`, plus `resident`, `property`,
   `about`, `text`, `media` (same shape as ask 26) and `asked_at`. `open_work_order` is always false: it adds to what
   is already open. Asked for:
   - Read it with the outbox (ask 7) and give it to the agent who has that request (Joy, Sarah or Mike). Mike puts the
     words and the photos on the work order he opened, and tells the vendor when it changes the job.
   - Post what the agent does with it back as a `note` step on the same request (`POST /world/api/console`), so the
     resident sees the answer in the same request.
   - Later, with live chat (ask 39), the same request can simply continue as the chat.

42. **Keep each client's chat on its own websites** (found on 2026-12-28, testing live chat; World's side needs
   nothing). The chat switch is live and Joy, Sarah and Mike chat in Pesta World. But a client with no allowed
   websites (`widgetDomains` empty) can be shown by any website: `hostAllowed` returns true for an empty list
   (`src/lib/embed.ts`). That was already true for the call button; with typing on, any site can now run that
   client's agent and fill that client's office with chats. All three clients that turned chat on today have no
   list. The clients are named in chat, never here. Asked for:
   - On the agent's Website tab, when chat is on and the client has no allowed websites, say so plainly and ask for
     the client's website, next to the "Calls and messages" switch.
   - Better: an empty list means "nowhere but Pesta World" once chat is on, instead of "everywhere".
   - Keep Pesta World allowed for every client the way it is now (`worldHosts`), so the resident portal keeps working.

43. **The progress of a live chat or call that needs a vendor** (asked for on 2026-12-28). The user: "any request that
   can't be handled during the live call because it requires a vendor or something, we show them the progress and they
   can add more info if they want to". And then: "is either chat or call. that is it and that opens the tool". So the
   portal shows two buttons, Chat and Call, and either opens the agent's own page in the card. Nothing to fill in first,
   no second box, no question after it. (A one tap "It still needs doing" after the chat was tried on 2026-12-28 and
   taken out as asking twice.) The agent with no live chat yet still gets the portal's message box, and those
   requests already show every step and "Add more" (asks 26 and 41). For a live chat or call that is everything the
   console's side:
   - Know who is in the live chat or call: the signed resident context from the portal (ask 11), so the agent never
     asks for a name and address and the conversation is filed to the right home.
   - When the agent opens a work order or a request in it, post it to World with that resident and home
     (`POST /world/api/console`), then each step as it happens: vendor booked, visit time, done. World shows it under
     My requests with the progress bar and "Add more", like any other request.
   - What the resident adds there comes back on the outbox as `resident_more` with the same `request_key` (ask 41):
     put it on the same work order.
   - **Built on both sides (2026-12-29).** The console built its half on 2026-12-28 (its `docs/world-requests.md`):
     signed steps `request.opened`, `request.vendor_contacted`, `request.vendor_booked`, `request.done` and
     `request.reopened`, and `POST /api/world/requests/add` for what the resident adds. World's half: the steps arrive
     at `POST /world/api/console/requests` (Pesta-Timestamp and Pesta-Signature checked over the exact bytes, a retry
     kept once by the body's `id`), are kept in World's database and show under My requests with the progress bar.
     "Add more" on such a request sends the words, signed, to the console's `/api/world/requests/add` (words only;
     photos go in the chat). To switch it on, the console sets `PESTA_WORLD_WEBHOOK_URL` to
     `https://pesta-world.onrender.com/world/api/console/requests`, and both sides hold the same `PESTA_WORLD_SECRET`.
     World's half of the secret is set (2026-12-29: it matches the console's, and the address now refuses unsigned
     posts). Left on the console: set `PESTA_WORLD_WEBHOOK_URL` and run its database update.

44. **Two fixes inside the chat window** (asked for on 2026-12-28, the user trying Mike's chat in the portal). Both are in
    the console's `src/app/embed/[token]/chat-panel.tsx`, so World cannot change them:
    - **Show the photo in the chat.** Today a photo shows only as its file name before sending, and as "Sent a photo."
      after. The user: "the photos i am attaching i want to see them on the chat". Asked for: a small preview of the
      picked photo above the box (from the file itself, before it is sent), and the picture in the resident's own
      bubble once sent, with the words beside it.
    - **Scroll the messages, not the page.** Each new message calls `scrollIntoView({ block: "end" })`, and a browser
      carries that out to the page around the frame, so the resident portal jumped on every reply ("whenever it replies
      is doing a weird page jump"). Asked for: scroll the message list itself (`list.scrollTop = list.scrollHeight`), so
      only the chat moves. World now puts the page back when it moves without the resident (built 2026-12-28), which
      stops the jump in the portal, but any other site with the chat still jumps.

45. **Everything a client with a Buildium copy needs to be fully live in World** (asked for on 2026-12-28: "we do have
    all the buildium info, residents, etc, total numbers of units, everything we need to have a full portal"). World
    now reads the copy for buildings, homes, Repairs, Vendors and each building's repairs (`export_pms` kinds `rental`,
    `unit`, `task`, `work_order`, `vendor`, `user`). What is still missing is on the console's side, read only, in
    `export_pms` and `mirror_pms_status`:
    - **Copy again every day.** One live client's copy finished once (`mirror_pms_status`: phase done, finished
      2026-12-15) and has not run since, so World shows "as copied on Dec 14" and every request, vendor and move since
      then is missing. Asked for: copy each client's Buildium again at least every night (better: only what changed,
      every hour), keeping `updated_at` as the time it finished. World reads the copy again as soon as that time moves.
    - **Tenants and leases** (ask 17): kinds `tenant` and `lease` are stored (3,076 tenants and 2,001 leases for that
      client) but `export_pms` does not give them. They open Residents, Rent and each resident's own portal.
    - **Rental owners:** the copy holds no owners yet. Copy `rental_owner` with the properties each owns, and give it as
      kind `owner`. It groups the town into landlords and opens each landlord's portal.
    - **What each resident owes:** Buildium's outstanding balances per lease (amount and how old), as kind `balance`.
      Rent shows who owes from it. Never a bank or card number.
    - **Vendor bills:** Buildium bills (vendor, property, amount, due date, paid or not), as kind `bill`, so Vendors
      shows what is owed and late, as on demo data.
    - Leave out of every kind, in the console: Social Security numbers, dates of birth, bank and card numbers, passwords,
      and door or gate codes.
    Until each arrives, World greys its place in the menu (Residents, Rent) or says plainly on the page what is not in
    the copy yet (bills, landlords).

46. **Share the emergency backups in `get_client`** (asked for on 2026-12-29: "we do have two numbers in the console for
   emergencies"). A client World's Emergency Calls page now shows who the console rings first, read only, from
   `get_client`'s `emergency_contact`. The people rung next (`onCallBackups`, in order) are not in any read tool, so the
   page says they are set in the console. Asked for, read only, in `get_client`:
   ```json
   "on_call_backups": [{ "name": "Ana", "phone": "+15552345678" }, { "name": "Ben", "phone": "+15553456789" }]
   ```
   in the order they are rung, empty when there are none. World shows them under the first person, changes nothing.
   World's own saved list (ask 38) is no longer shown for a client with a console: the console's settings are the one list.

47. **The agents take over the tickets filed in the property system** (asked for on 2026-12-29: "so the workforce can
   take over all the tickets if we want to"). A client World's Conversations now has a "Tickets in Buildium" tab: each
   request residents filed there, and how long it waited before the office first wrote on it (from `task_history`).
   World only reads; it never writes to Buildium or contacts anyone. Asked for, in the console, switched on per client
   by Pesta staff: when a resident files a request in Buildium, the agent for it (Mike for repairs, Sarah for rent and
   leasing, Joy for the rest) answers the resident right away in Buildium, opens or updates the work order the way the
   office's playbook says (`set_pms_playbooks`), and keeps them posted until it is done. Wanted back in the copy:
   which entries an agent wrote, so World can show "an agent answered after 2 minutes" beside the office's waits.

48. **Tell the page around a chat when the chat is over** (asked for on 2026-12-29: "is not finishing the chat"). The
   resident portal shows the agent's chat page in a frame. When the agent says goodbye ("the office has your message and
   will follow up"), the chat stays open with the text box under it, and the resident cannot tell it is done. The chat
   page sends nothing to the page around it, so World cannot tell either. Asked for: when the conversation ends, the
   chat page posts `window.parent.postMessage({ type: "pesta:chat-ended", request: <id or null> }, "*")` (World checks
   the sender is the console's own address), and shows "This chat is over" in place of the text box. World then closes
   the chat in the portal, says "Done. The office has your message," and shows the request under My requests.

49. **Test chats send alert emails** (asked for on 2026-12-29: "it is spamming my email a lot"). Each portal chat with the
   demo agents that ends in a message for the office makes the console email the alert address of the company the demo
   agents belong to (`notifyOffice` in `src/lib/pms.ts`, through `notifyOrg`). World sends no email. Asked for: on that
   test company, no alert email per message (or one daily summary), so trying the portal does not fill an inbox. Its
   messages still show in the console and in World.
   **Cause found in the released code (29f7782) on 2026-12-30.** One chat about one leak made two work orders 33 seconds
   apart, so two emails, and it would do the same for a real client. `earlierSameWorkOrder` (`src/lib/pms.ts`) joins a
   repeat of the same problem to the first work order, but skips every row whose `officeNotice` is not `at_call_end`. A
   portal chat's rows are always `now`, because `onRecord` only looks for `rt_<callId>`, so in a chat nothing is ever
   joined. The second one also named the place differently, and the guard asks for
   the same place word for word. Asked for:
   - in a `web_chat`, a repeat of the same problem updates the first work order and keeps its number, also when the place
     is only written shorter; for a chat the portal proved, use the resident's own home as the place;
   - one email per problem in a chat; new details go on the work order without another email.

50. **One resident, one thread: calls and chats share the open requests** (asked for on 2026-12-29: "if am chatting
   with mike but then i call he has no context at all of the chat, that cant happen he must be able to see and identify
   the open requests and continue feeding them"). Today a chat and a call are two separate conversations, and the agent
   starts each one knowing nothing of the other. World's side is done: both the chat and the in-page call now open the
   agent's page with the same signed resident note (`#pw=`, `src/lib/resident-hash.ts`). Only the chat panel reads it
   today. Asked for:
   - The call page (`/embed/[token]` without `mode=chat`) reads the note too, and starts the call already knowing who
     the resident is and their home.
   - At the start of every call or chat (portal, phone or text), the agent looks up that resident's open requests: by
     the note when there is one, otherwise by the caller's number. It says what is open ("I see your kitchen sink
     request from the chat earlier, is this about that?") and adds to the same request rather than opening a new one.
   - What a call adds to a request shows in the chat, and the other way round, and reaches World as a step of that
     request (the requests webhook, ask 43), so My requests shows one request with everything said about it.

51. **Every portal request shows under My requests, not only work orders** (asked for on 2026-12-29: "i just had a
   conversation but is not creating any new task or anything is being taken care of"). Two things stop a portal chat
   from reaching My requests today:
   - **The console refuses World's signed resident note.** The chat panel's first request (`open: true`, before anything
     is typed) answers 403, so `readResidentNote` returns null, the agent asks "Are you a resident? Which community?
     Your name?", and `residentOfChat` finds nobody to file the request under. The note is fresh and names the right
     company, so the likely cause is that the console's `PESTA_WORLD_SECRET` is not byte for byte World's (World trims
     its copy, the console does not). Asked for: check its fingerprint, `sha256(value)` first 12 hex `ac05bf662981`,
     with no spaces or line break around it, set it to match and redeploy.
   - **Only `create_work_order` is sent to World.** A noise complaint, a neighbour problem, a question for the office:
     the agent takes a message for the office (`take_message`) and nothing reaches World, so the resident sees "Nothing
     open" right after being told "management will follow up". Asked for: when an agent takes a message for the office
     in a chat or call the portal proved, send `request.opened` for it too (what it is about, in the resident's words,
     and that the office has it), then `request.done` when the office marks the message handled
     (`mark_message`). World shows it under My requests as "Sent to the office", with Add more, like a repair.
   - Agreed with the console on 2026-12-29: a new event type, `request.message_sent`, with the same envelope as
     `request.opened` (`request: { id, what, where, urgent, opened_at }`). World accepts it now: one card, "Sent to the
     office. They will follow up with you.", with Add more. The console sends `request.done` on the same id (note
     always null) when a person in the office presses Handled; World then shows "Handled your message." and Done.
   - The console's `PESTA_WORLD_SECRET` was not set at all (its route answers 503 not_configured), and it never had
     `PESTA_WORLD_WEBHOOK_URL=https://pesta-world.onrender.com/world/api/console/requests`. The owner sets both.

52. **Send a portal request to World right away, not at the next sweep** (found on 2026-12-29 in the first real test:
   Mike opened work request 9 for a proved resident and nothing reached My requests). `enqueueWorldRequest` only puts the
   step in the outbox; it is sent by `sweepCallWebhooks`, which runs from `.github/workflows/lead-sweep.yml`. That
   workflow is set to every 15 minutes, but GitHub runs it about every 7 to 8 hours (runs on 2026-12-29 at 02:32, 09:59
   and 17:44 UTC). So a resident waits hours to see their request. Asked for: right after `enqueueWorldRequest` (work
   orders, dispatches, done, reopened, message_sent), try `deliverOne` on that row at once, as `pushCallToWebhook` does
   for calls; the sweep stays as the retry.
   Also found: that workflow has no `CRON_SECRET` repository secret, so every run prints "CRON_SECRET is not set" and
   sweeps nothing. Vercel Production has `CRON_SECRET` (as a write-only Secret), GitHub does not. The only other
   sender is the sweep at the end of a voice call in that same client (webhooks/retell, 5 rows). So a chat-only
   client's requests wait until someone calls. Sending at once, as above, is the fix; the GitHub secret is only for
   retries.
   **Done.** First real test after the release (29f7782 live), 2026-12-30 23:35 UTC: the console sent each request within
   half a second and World answered 200. They did not show because of a fault in World, now fixed: the demo's requests
   were filed under the console company that lends the demo its agents. Nothing more is asked of the console here.

53. **A higher read limit for World's own key** (found on 2027-01-02, checking every client's pages right after a release:
   some pages said the copy could not be read just now). The console lets each key make 120 requests a minute
   (`API_RATE_PER_MIN`, `src/lib/api-keys.ts`, counted on each server instance). World reads every client with one staff
   key, so that is 120 a minute for all clients together. Opening one client takes about 6 requests, and an open board
   asks for about 5 more each minute, so about 20 offices working at the same time already reach it. Asked for: for a
   staff key, count the limit for each client (`arguments.org`) and not for the whole key, with a much higher ceiling
   for the key itself. World already holds each client to 90 a minute, 4 at a time, and the whole server to 24 at a
   time (`src/lib/world/console/limit.ts`). When the limit is hit, World shows the last read or a plain "Try again in a
   minute", never made-up numbers.

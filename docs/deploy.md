# Deploy Pesta World on Render, for the team

`render.yaml` at the top of the repository describes the whole service (a Render "Blueprint"). Render builds and
starts it from `main`, and builds again on every push to `main`.

## First time (about 10 minutes)

1. Sign in to Render with the account that should own it, and connect GitHub so Render can read
   `Pestaio/Pesta-Management`.
2. In Render: **New**, then **Blueprint**. Pick the repository and the `main` branch.
3. Render reads `render.yaml` and shows one web service, `pesta-world`. It asks for the values marked `sync: false`:
   the Mapbox keys. Leave them empty for now if you like: only the Streets tab of the map needs them.
4. **Apply**. The first build takes a few minutes. Render then shows the address, for example
   `https://pesta-world.onrender.com` (Render adds letters if that name is taken).
5. Open the address. It goes straight to the property manager's town.

## What the team can open

| Screen | Address |
|---|---|
| Property manager's town (board, list, map) | `/world`, `/world/list`, `/world/map` |
| People with access | `/world/people` (or the button in the town's header) |
| Landlord, vendor and resident portals | `/world/landlord`, `/world/vendor`, `/world/resident` ("View as" someone) |
| Pesta HQ (the main admin view) | `/world/hq` |

## Good to know

- **Demo data only.** Everything is made up for "Pesta Property Management", and every screen says so. What the team
  taps (picks, OKs, new buildings, access) is kept in the server's memory: it is gone after each deploy or restart.
  That is also why the service runs as one instance (`numInstances: 1`).
- **Free plan for now.** `plan: free` costs nothing, but the server sleeps after about 15 minutes with no visitors.
  The next visitor waits up to about a minute while it wakes, and the demo starts fresh. When the team needs it always
  on and taps to last, change `plan: free` to `plan: starter` in `render.yaml` (paid) and push.
- **Who can see it.** Anyone with the address, as there are no sign-ins until the console provides them
  (`docs/console-asks.md` items 9 and 10). Search engines are told to stay out. To keep it to the team, put the address
  behind a team sign-in in front of Render, for example Cloudflare Access on a Pesta domain. World itself never gets a
  password screen: sign-in belongs to the console.
- **Memory.** The running server uses about 230 MB with every screen loaded (the free and Starter plans have 512 MB). A full build
  peaked at about 850 MB on a test machine; if Render's build stops for lack of memory, move the service to a
  larger instance type in its Settings.
- **Health check.** Render checks `/world/api/health`, which only says the server is up.

## Street map keys (optional)

The Streets tab works with nothing set: it draws OpenStreetMap streets from OpenFreeMap (tiles.openfreemap.org),
which needs no key or account. `STREET_MAP=off` turns it off; `STREET_MAP_STYLE_LIGHT` and `STREET_MAP_STYLE_DARK`
take other MapLibre styles (https addresses).

To draw it with Mapbox instead, and to place buildings at their exact address, in the service's **Environment** tab:
- `MAPBOX_PUBLIC_TOKEN`: a public token (starts with `pk.`). In Mapbox, restrict it to the Render address (and later
  Pesta's own domain). It is sent to the browser to draw the map.
- `MAPBOX_GEOCODING_TOKEN`: a secret token (starts with `sk.`), server only.
- `MAPBOX_STYLE_LIGHT`, `MAPBOX_STYLE_DARK`: optional Pesta styles from Mapbox Studio.

Save, and Render restarts the service with them.

## Real map and real building shapes

A real client's Town board has a **Real map** tab: a globe with satellite photos, each building standing at its
address in its real outline and height. The game board then draws those buildings in the same shape and height in
place of the generic houses. On the board, a real outline wider than 24 meters takes a square of four lots, so it keeps its real proportions;
real buildings share one town scale (at most 20 meters a tile), turned as they stand (north away from the viewer), and
are drawn twice as tall as true so they read well beside the board's own houses. It works with nothing set:
- Addresses are found with the US Census geocoder (geocoding.geo.census.gov, free, no key). With
  `MAPBOX_GEOCODING_TOKEN` set, Mapbox is used instead. A Census answer in another state or ZIP area is not used.
- Each building is first looked for in OpenStreetMap's own data through its free Overpass service
  (overpass-api.de, no key), by its house number AND its street, within 250 meters of its address. Only a building
  that carries the address, or holds the address point inside it, is taken. Two lookups run at a time. When the
  service is busy it is left alone for a minute and two other public copies of it are asked (overpass.kumi.systems,
  overpass.private.coffee); a building that none could answer is tried again on the next load. Each run writes one
  line to the service log, "[real shapes] looked up N: ...", with counts only. `OVERPASS_URL` points World at another Overpass
  service (https only) when Pesta runs its own for many clients. A building OpenStreetMap does not have is looked for
  again after 30 days, since people add buildings to it every day.
- A building the office tapped on the map was kept from the map tiles, which drop small corners. It is asked about
  once in OpenStreetMap's own data: the building standing on the tapped spot, every corner kept, with the office's
  floor count. If OpenStreetMap has no building there, the tapped outline stays.
- When OpenStreetMap has no building tagged with the address, World looks the address up in Overture Maps' open address
  points (taken from county and state records, most often at the front door). The point must have the same house number
  and street, within 400 meters of where the address geocoded; then the building standing on it is taken (holding it, or
  its wall at most 5 meters away), from OpenStreetMap's own data, else Overture's open building outlines
  (OpenStreetMap's and Microsoft's, with heights where known; read even while the Overpass service is away), else the
  map tiles. Nothing is taken when two
  buildings are equally near, or one address stands in two places. World reads the public files on
  `overturemaps-us-west-2.s3.us-west-2.amazonaws.com` by byte ranges: once per Overture release, the footers of the
  address files (about 45 MB, a few seconds), kept as a small index in the table `world_overture_index`; then about
  250 KB for each address, one at a time. The building files' footers (about 330 MB, one at a time, a minute or two;
  about 175 MB more memory while it runs) are indexed the same way once per release, under the release name marked
  "buildings:"; then about 4 MB for each address point. Set `WORLD_OVERTURE=off` to skip this step.
- A letter is part of a house number only when it touches it ("12B"): in "1500 S Maple Way" the S is South.
- Each real building's look: wall and roof colors and a sloped or sawtooth roof where OpenStreetMap records them;
  otherwise the roof's color is read once from the USGS satellite photo the real map shows (basemap.nationalmap.gov,
  one 256 pixel tile, about 30 KB, per block), the middle color of the roof's own pixels. Walls the map has no color
  for stay plain. The landlord's color moves to the roof's edge.
- The office can set a roof's form on the Real map, next to Floors: flat, sloped or sawtooth. Like floors, the
  office's choice is kept with the building and the map's record never replaces it. Sawtooth teeth run along the
  building's longest wall and are drawn on outlines that fill their box; any other stays flat.
- The town board turns to any angle and tilts, like a map: drag with the right mouse button (or Shift and drag),
  across to turn and up or down to tilt; on a phone, twist two fingers to turn and slide both up or down to tilt.
  Shift and the arrow keys do the same from the keyboard. The turn buttons turn an eighth at a time, and the
  compass button (or N) turns the board back to north and levels it. Nothing is saved: each visit starts plain.
- Addresses are cleaned before a lookup: notes such as "(New)" or "- Garage" after the street are dropped. An address
  with no house number takes it from the building's name when the name is a full address on the same street. A
  lettered number ("331A") that finds nothing is tried once without its letter, on the same street.
- When Overpass has nothing, the map tiles are used (below), matched by the house number near the address.
- Outlines and heights come from OpenStreetMap through OpenFreeMap, matched by the house number on the map. Every
  corner is kept, with courtyards, and parts with their own heights (a tower on a podium, a lower wing). Floors come
  from the map's floor count when it has one, else from the height. The shape is only as exact as OpenStreetMap's.
- Photos come from USGS The National Map (public domain). They are sharp up to street level, softer closer in. For
  sharper photos set `SATELLITE_TILES` (a tile address with `{z}`, `{x}`, `{y}`), `SATELLITE_ATTRIBUTION` and
  `SATELLITE_MAXZOOM`, or a `MAPBOX_PUBLIC_TOKEN` for Mapbox satellite.
- When the map has no house number for a building, or its address is not found, the office taps the building once on
  the Real map ("Tap it on the map", or "Find it on the map"). World keeps that outline and height. Only World's map
  changes, nothing in the voice console.
- When the map has no height for a building, or an old one, the office picks its "Floors" on the Real map, next to the
  building in the list. World keeps it with the shape, as the office's choice, so the map never reads over it.
- What was found is kept in World's database, in the `world_addresses` table (made on first use): position, how it was
  found, and the kept shape. Misses are tried again after 30 days, shapes from the map after 90 days. Tapped shapes are
  kept until tapped again. The demo company's made-up addresses are never looked up.

## Connect the agents for live talk

Residents talk to Joy, Sarah and Mike from "Talk to us now" in their portal. World only opens the console's own
website widget for that agent, or a phone link the resident dials from their own phone. World places no call itself.
For each agent you want live:

1. In the console, open the agent, then its Website page. In the snippet there, copy the `data-bot` value. That is the
   agent's website key.
2. In the console's company settings, add the World address (for example `pesta-world.onrender.com`) to the website
   widget's allowed domains, or leave that list empty. Turn on the website channel for the agent.
3. In Render, open pesta-world, then Environment, and fill in:
   - `PESTA_CONSOLE_URL`: the console's address, starting with `https://`.
   - Nothing per agent: World reads every client's agents and their numbers from the console (`list_agents`).
   - `PESTA_WORLD_DEMO_AGENTS_ORG` (optional): the console id of Pesta's own demo account, whose agents the demo
     company's portal shows.
   - `PESTA_AGENT_JOY_KEY`, `PESTA_AGENT_SARAH_KEY`, `PESTA_AGENT_MIKE_KEY`, `PESTA_AGENT_JOY_PHONE` and the others
     (optional, old): only until the console sends each agent's website key (console ask 20).
4. Save. Render redeploys. Open the Resident portal: the agent's card now says "Talk now".

### Let the agents know who is chatting (optional)

When a resident taps Chat, World can tell the agent who they are and which home, signed so nobody else can pretend to
be them. The agent then never asks for a name and address. Until both sides have the secret, the chat works as before
and the agent asks.

1. The console team made the secret and left it in a file on the owner's computer. Never paste it in a chat or an email.
2. In Render, open pesta-world, then Environment, add `PESTA_WORLD_SECRET` with that value, and save. Put the same value
   in the console's production settings under the same name. Changing it on one side only turns the notes off.
3. To check both sides hold the same one without showing it, compare the first 12 characters of its SHA-256:
   `node -e "console.log(require('node:crypto').createHash('sha256').update(process.env.PESTA_WORLD_SECRET).digest('hex').slice(0,12))"`

What the note holds: the company, the resident's ID and name, their home on one line and the unit. Never a phone, an
email, money, ID numbers or door codes. The console believes a note for one minute, only for that company's agents.

An agent without a key shows "Not connected yet". Live voice works with every engine the console has; typing works
where the agent's engine offers it (see docs/console-asks.md item 11).

## Turn on the sign-in

Until World moves into the console and uses its logins, World has one team password. With it on, every World page asks
for it first; the console's own doors (`/world/api/...`) keep their own keys and the health check stays open.

1. In Render, open pesta-world, then Environment, and set `PESTA_WORLD_PASSWORD` to a password of 12 or more
   characters. Share it with the team in person or in a password manager, never in chat or email.
2. `PESTA_WORLD_SESSION_SECRET` is already there (Render made it). Changing it signs everyone out, portal phones too.
3. Save. Render redeploys. A sign-in lasts 12 hours. "Sign out" is at the bottom of Pesta HQ.
4. If the password gets out or someone leaves: change `PESTA_WORLD_PASSWORD`, then tap "Sign out everyone" at the bottom
   of Pesta HQ (two taps). Every team and client session ends on every phone and computer at once; the person who taps
   stays in, and portal phones keep working. With the database set, a restart does not undo it.

## Show real clients in Pesta HQ

Pesta HQ can show the real client companies straight from the voice console: who they are, office hours, their
agents (live, paused or not live yet), the phone lines that ring each one, the last 7 days and the latest calls. It is
read live each time the page opens, and World stores none of it. Their names come from the console, so no client's name
is ever written in World's code. Callers show by name only; codes and card numbers are taken out.

1. Turn on the sign-in first. Without it, nothing real shows.
2. Make a staff key in the console (Settings, API keys, in the staff area for all clients) with no extra boxes
   ticked, so it can only read. Put it in Render as `PESTA_CONSOLE_MCP_KEY`, with `PESTA_CONSOLE_URL`.
3. Set `PESTA_CONSOLE_CLIENTS` to `all` for every client in the console (World reads the console's own list, at most
   every 5 minutes, so a new client shows up by itself), or to the console ids of the clients to show, separated by
   commas. The id is the part after `/org/` in the client's console address.
4. Save. Open Pesta HQ: "Clients in the voice console" lists them. Tap one for the full profile.
5. On a profile, "Open their World" opens that client's own town, read only, built from the console a minute ago at
   most: each property in the console is a building, their latest 100 calls are the requests on those buildings (or
   under "No building found" when the address does not match), and their live agents are each building's team.
   How many homes a building has, its landlord and its type are not in the console yet, so they show as not known.
   A client with no properties in the console has an empty town until properties are added there.

## Let clients sign in to their own World

A client signs in with the email and password they already use for the Pesta voice console: one button, "Sign in with
Pesta", and they land in their own World and Leasing. They never see Pesta HQ or another company, and World never sees
their password. Their World reads live from their console; the one thing they can change is the leasing updates
(see "Keep the office's leasing updates").

1. Do "Show real clients in Pesta HQ" first. Only the companies `PESTA_CONSOLE_CLIENTS` lets in can sign in (with
   `all`, every client in the console).
2. Nothing else is needed on Render: World uses Render's own address for the way back. On another host, set
   `PESTA_WORLD_URL` to World's address (https).
3. Optional: `PESTA_CONSOLE_OAUTH_CLIENT_ID`, World's app id in the console. Without it World introduces itself to
   the console once each time it starts.
4. The person who signs in must be an admin of their company in the console, with their email confirmed. Until the
   console knows World (console ask 18), its approval page says it does not know this app: that is expected. They pick
   their company, leave the other boxes empty and press Allow.

## Keep the office's leasing updates

A client's office writes down what happened with each prospect (Tour booked, Toured, Applied, Lease signed, notes).
Those must last, so World keeps them in a database. Without one, the Update button is hidden and Leasing says saving is
not switched on yet.

1. Free option (picked 2026-12-18, no paid tools for now): Neon's free plan, which does not expire; it sleeps when idle
   and wakes in a moment. Render's own free Postgres is not used: it is deleted after 30 days, and these updates must not be.
   Set up on 2026-12-18: Pesta's Neon is managed through Vercel, so Neon does not allow a new project from outside it.
   World has its own database, `pesta_world`, inside the existing Neon project (AWS US East 1), next to and apart
   from that project's `neondb`. World only ever makes and uses its own tables there: `world_leasing_moves` (a
   client's leasing updates), `world_portal_links` (portal sign-in links; only a hash of each link is kept),
   `world_settings` (when "Sign out everyone" was last tapped) and `world_pms_copy` (below).
   `world_pms_copy` holds the last copy of each client's property system World read from the voice console, so the
   first page after a restart does not wait for it to be read again. It has what World already shows: buildings, homes,
   requests, vendors, and leases with residents by name. It never has phone numbers, emails or birth dates. A copy
   nobody opened for 30 days is removed. It is safe to empty: World reads it all again.
2. The database's connection string (it starts with `postgresql://` and ends with `sslmode=require`) is set in
   pesta-world, Environment, as `DATABASE_URL`. Never in chat, email or git.
   Later, a paid Render Postgres in Oregon works the same way with its Internal Database URL.
3. Save. Render redeploys. World makes each table itself the first time it is needed.

## Connect World to the voice console

World reads the console over the console's own MCP server (`/api/mcp`), from the server only. It reads the company's
name, the week's numbers and its calls, and brings each call into World's log, on the building whose address and ZIP
match. It never changes anything in the console. The key never reaches the browser.

1. In the console, sign in as an admin of the company (Pesta Property Management for the demo), open Settings, find the
   API keys card, and make a key named "Pesta World". Leave every extra box unticked: reading is always on, so the key
   can only read. Copy it once, straight into the next step. Never into chat, email or git.
2. In Render, open pesta-world, then Environment, and fill in:
   - `PESTA_CONSOLE_URL`: the console's address, starting with `https://` (already there if live talk is on).
   - `PESTA_CONSOLE_MCP_KEY`: the key from step 1.
   - `PESTA_CONSOLE_ORG`: leave empty. Only a Pesta staff key needs it.
3. Save. Render redeploys. Open Agent results: "Live from your voice console" says Connected and shows the week.
   Tap "Bring in new calls". The first time brings in the last 7 days; after that, what came in since.

A key that was ever pasted into a chat, an email or a ticket must be revoked in the console and made again.

## Plugging in the voice console (when its side is built)

Render made a random `PESTA_WORLD_INTAKE_SECRET` for this service. When the console team adds the `pesta_world`
connection (`docs/console-asks.md` items 6 and 7):
- Copy the secret from the service's **Environment** tab straight into the console's settings. Never into chat,
  email, a ticket or git.
- The console posts each step to `https://<the Render address>/world/api/console`, and collects the office's
  decisions from `https://<the Render address>/world/api/console/outbox`, both with `Authorization: Bearer <secret>`.
- `PESTA_WORLD_INTAKE_ORG` stays `demo-org` while World runs on demo data.

To change the secret, edit it in the Environment tab (at least 32 characters, for example from
`openssl rand -hex 32`) and give the console the new one.

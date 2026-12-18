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

In the service's **Environment** tab:
- `MAPBOX_PUBLIC_TOKEN`: a public token (starts with `pk.`). In Mapbox, restrict it to the Render address (and later
  Pesta's own domain). It is sent to the browser to draw the map.
- `MAPBOX_GEOCODING_TOKEN`: a secret token (starts with `sk.`), server only.
- `MAPBOX_STYLE_LIGHT`, `MAPBOX_STYLE_DARK`: optional Pesta styles from Mapbox Studio.

Save, and Render restarts the service with them.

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

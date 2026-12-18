@AGENTS.md

# Pesta World

A property management app that looks like a light, friendly board game. It will be merged into the Pesta console
(`Pestaio/app-pesta-io`), so it uses the same stack and keeps every world file in folders that move in one piece.
The plan is in `docs/plan.md`. Things the console must add are in `docs/console-asks.md`.

## Hard rules
- Real data only. Never invent a number, a score or an event. Missing data shows as missing.
  The one exception is `src/lib/world/demo/` (made-up demo data, asked for until the contract arrives): it is labelled on every screen.
- Column names and status words come only from `src/contracts/ops.ts`, generated from `contracts/pesta-ops/operations-schema.json`
  by `scripts/gen-types.ts`. `contracts/pesta-ops/` is read-only (owned by the console).
- Never store or show SSNs, bank or card numbers, passwords, door or gate codes. No Pesta or plan prices.
- Demo company is "Pesta Property Management". Never a real client's name.
- No real calls, texts or emails from this app. The agents live in the console. Talking live with them is a must: the
  resident portal opens the console's own website widget, or a phone link the resident dials. World itself places
  nothing and takes no payments. Pesta's AI workers are "agents", never "bots".
- Never make an ID as "last row + 1". New IDs come from `OpsSource.nextId(tab)`.
- The UI never calls Google or any API directly. Everything goes through `src/lib/world/source.ts`. Every data call takes an `orgId`.
- Brand: gold `#FDAC0F`, navy `#134294`, near-white grounds, never pink or magenta. Baloo 2 (big titles), Archivo (headings),
  IBM Plex Sans (text), IBM Plex Mono (every number, ID and amount).
- Words: plain. Place names in Title Case (Town Hall, Work Orders, Rent Ledger). Buttons and sentences in sentence case.
  Never a dash as punctuation. Never raw IDs, raw values or internal setting names on screen.
- Original art only. Nothing from Monopoly or any other game.
- Budgets: interactive under 2 s on a mid-range phone over 4G, under 250 KB of board JavaScript, 60 fps panning.
  Respect reduced motion. Everything works with a keyboard. WCAG AA contrast.

## Layout (moves into the console as a copy)
- Pages: `src/app/(world)/world/...` (becomes `/org/[slug]/world`).
- Board components: `src/components/world/`.
- Data access: `src/lib/world/`.
- Nothing world-specific outside those folders.

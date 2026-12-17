# Asks for the Pesta console (app-pesta-io)

Pesta World never changes the console. These are the things it needs from it.

1. **Push the Operations contract files.** These five files are not on any branch of `Pestaio/app-pesta-io` on GitHub
   (checked 2026-12-17 on all 19 branches), so a cloud session cannot copy them:
   - `docs/templates/operations-schema.json`
   - `docs/templates/opsheet-handoff.md`
   - `docs/templates/Pesta-Property-Operations-25K-Demo.xlsx`
   - `scripts/fixtures/opsheet-template.json`
   - `src/lib/opsheet/core.ts`
2. **ID endpoint.** One place that hands out the next ID for a tab (Owner, Property, Unit, Work Order, Rent Ledger entry),
   so two writers never collide. Until then SheetSource is read-only for anything that needs a new ID.
3. **Feed endpoint.** New Activity Log and Calls rows since a time, for `useTownFeed`. Later as server-sent events or a webhook.
4. **Exact map positions.** The Map view places a building at its ZIP code's center until the data has its exact position.
   Asked for: `Latitude` and `Longitude` columns on Properties (or the console's Property model), filled when a building is
   added or its address changes, by a geocoder on the server. `src/lib/world/geo/geocode.ts` is ready and moves into the console with the merge;
   its key lives only in the server environment, never in code or in the browser.
   The same service can power the address autocomplete in "Add a building". Pesta World only reads the two numbers.
   Until then the map says plainly which dots are placed by ZIP code.
5. **Street map: Mapbox (decided 2026-12-17).** Pesta World's Streets tab and its geocoder are built on Mapbox and
   switch on when these are set on the server (never in code, never in git):
   - `MAPBOX_PUBLIC_TOKEN`: a public token (`pk.`), restricted in the Mapbox account to Pesta's web addresses, scopes
     for styles and tiles only. It is sent to the browser to draw the map. A secret token here is refused.
   - `MAPBOX_GEOCODING_TOKEN`: a secret token (`sk.`) for Geocoding, server only.
   - Optional `MAPBOX_STYLE_LIGHT` and `MAPBOX_STYLE_DARK`: Pesta styles made in Mapbox Studio (navy and gold, no pink).
     Without them the stock Mapbox light and dark styles are used, softened toward Pesta's map colors.
   Asks: a Mapbox account owned by Pesta, the two tokens, and a decision on where geocoded positions are stored
   (item 4). Mapbox's terms require permanent geocoding for positions that are kept; the geocoder always asks for it,
   which is billed differently from temporary lookups. Map loads and geocoding are billed by Mapbox per use.

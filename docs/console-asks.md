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
   added or its address changes, by a geocoder the console owns (the API key lives in the console, never in Pesta World).
   The same service can power the address autocomplete in "Add a building". Pesta World only reads the two numbers.
   Until then the map says plainly which dots are placed by ZIP code.
5. **Street level map tiles (decision needed).** The Map view today is a map of the states and cities drawn by Pesta World
   itself, with no outside service and no key. A street level map (roads and blocks under the dots) needs a tile provider
   and a key held by the console. Needs a choice of provider before it is built.

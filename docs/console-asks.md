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

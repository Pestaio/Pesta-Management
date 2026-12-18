# Pesta Operations contract (read only)

Copied as they are from the console (`Pestaio/app-pesta-io`, main at e56da8f; the schema last changed in 04ef4eb, 2026-12-17).
The console owns these files. World never edits them: to change one, ask in `docs/console-asks.md`, then copy it again.

- `operations-schema.json`: every tab, column, type, dropdown list and import word. `scripts/gen-types.ts` turns it into
  `src/contracts/ops.ts`, the only place World takes column names and status words from.
- `opsheet-handoff.md`: how the sheet is read and written, and what reaches it from the agents today.
- `core.ts`: the console's pure sheet helpers, kept for reference and for the merge. It imports the schema from the
  console's own path, so it is left out of World's type check (`tsconfig.json`).

Left out on purpose:
- The two workbooks and `scripts/fixtures/opsheet-template.json`. Their example rows include management plan prices, and
  World never shows plan prices. The 25K demo workbook is also 9.9 MB. When the size check needs it, it is read from the
  console checkout into `fixtures/demo/` (git ignored), never committed here.
- The Plans tab is not in `src/contracts/ops.ts` for the same reason.

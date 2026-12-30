# AGENTS.md

Instructions for AI coding agents and human contributors working on this repository.

## Golden rule

This is a finished Power BI visual. **Do not change rendered output, layout, or formatting behavior unless the task explicitly asks for it.** Refactors, dependency work, and documentation must leave the visual pixel-identical. If you believe an existing behavior is a bug, report it first — do not silently "fix" it.

## What this project is

A Power BI custom visual (`IVisual`) that draws a single KPI card: title, main measure, delta badge, subtitle. Stack:

- TypeScript (strict-ish DOM code, `target: es2022`)
- `powerbi-visuals-api` 5.11.1
- Modern formatting model: `powerbi-visuals-utils-formattingmodel` 6.0.4
- Color helpers: `powerbi-visuals-utils-dataviewutils` (`dataViewObjects`, `dataViewWildcard`)
- Value formatting: `powerbi-visuals-utils-formattingutils` (`valueFormatter`)
- LESS for styling, bundled by `pbiviz` (webpack + ts-loader)
- No chart library. `d3` is **not** a dependency and must not be added back.

## Quick commands

```bash
npm install                # install dependencies
npm run lint               # ESLint (must stay clean)
npm run typecheck          # tsc --noEmit (must exit 0)
npm run package            # build dist/<guid>.<version>.pbiviz
npm run start              # local dev server (needs trusted cert: npx pbiviz install-cert)
npm run audit:prod         # production dependency audit (must stay at 0)
```

`pbiviz` is pinned as a dev dependency (`powerbi-visuals-tools@7.2.1`). Never rely on a globally installed `pbiviz`.

## Source map

| File | Responsibility |
| --- | --- |
| `src/visual.ts` | `Visual` class: constructor builds the DOM once, `update()` reads data view + settings, `renderStyle()` applies all CSS custom properties, `renderDelta()` sets badge text, `getFormattingModel()` exposes the format pane |
| `src/settings.ts` | Formatting cards and slices, `DefaultSettings`, `enableConditionalFormatting()` for `fx` color pickers |
| `style/visual.less` | Layout, container queries, CSS custom-property contract |
| `capabilities.json` | Data roles (`value`, `delta`) and object/property definitions |
| `pbiviz.json` | Visual metadata: name, GUID, version, display name, style entry |
| `assets/icon.png` | Visual icon |

## Architecture and data flow

1. `constructor` creates `.kpi-card > .kpi-accent + .kpi-content > (.kpi-title, .kpi-value-row > (.kpi-value, .kpi-badge > (.kpi-badge-icon, .kpi-badge-value)), .kpi-subtitle)`. The DOM tree never changes afterward.
2. `update(options)`:
   - reports `renderingStarted`
   - hydrates settings with `populateFormattingSettingsModel` only when the update carries renderable data (`metadata.columns` or `categorical.values`) or persisted objects (`metadata.objects` is non-empty); landing/empty updates without objects keep the last known settings so custom colors (e.g. the accent bar) never reset to defaults
   - if `dataView.metadata.columns` is empty (landing page / loading), renders skeletons through `renderLoadingState()`, reports `renderingFinished`, and returns
   - clears the loading state with `setLoading(false)` before the first data render
   - resolves the value column (`roles.value`, then first column) and delta column (`roles.delta`, then first non-value column)
   - `renderStyle(dataView, badgeState)` → CSS custom properties (auto palette or manual colors)
   - `formatMeasure()` renders each measure with its dynamic format (`column.objects[i].general.formatString`), falling back to `column.source.format`
   - `setText(...)` for title, subtitle, main value
   - `getDeltaView(deltaColumn)` formats the delta once and resolves the badge state from the displayed value (a value that formats as zero is neutral)
   - `renderDelta(text, badgeState)` → badge icon (`▲` / `▼` / none) + badge text + `aria-label`
   - reports `renderingFinished`, or `renderingFailed` on error
3. `getFormattingModel()` hides the manual badge color slices while `badge.autoColor` is on, then returns `buildFormattingModel(this.formattingSettings)`.

## Invariants — keep these

- **No `innerHTML`.** All user-controlled text goes through `textContent` (`setText`).
- **One style writer.** `renderStyle()` is the only place that calls `this.card.style.setProperty`. Use `setStyleVar()`; do not write CSS variables from other methods.
- **Change-detecting helpers.** Use `setText()`, `setStyleVar()`, and `setHidden()` instead of assigning directly. They skip no-op DOM mutations (useful because `update()` also fires on resize).
- **CSS variable contract.** Every variable written in `src/visual.ts` must exist in `style/visual.less` with a fallback, and every variable in the LESS should be written by the renderer. Current set: `--card-background`, `--card-radius`, `--accent-height`, `--accent-color`, `--title-font-size`, `--title-color`, `--title-font-family`, `--subtitle-font-size`, `--subtitle-color`, `--subtitle-font-family`, `--value-font-size`, `--value-color`, `--value-font-family`, `--badge-radius`, `--badge-font-size`, `--badge-font-family`, `--badge-padding`, `--badge-background`, `--badge-color`, `--badge-border-color`.
- **Property names must match in three places.** A formatting property needs the same `name` in all of:
  1. `capabilities.json` → `objects.<object>.properties.<name>`
  2. `src/settings.ts` → the slice constructor and the card's `slices` array
  3. `src/visual.ts` → the code that reads it
  Mismatches fail silently with Power BI defaults.
- **Conditional formatting.** Color pickers that support `fx` must be passed to `enableConditionalFormatting()` in the card constructor and resolved through `getResolvedColor()` in the renderer, which reads `dataView.metadata.objects` first.
- **Dynamic format strings.** `capabilities.json` must keep `objects.general.properties.formatString` with `type.formatting.formatString: true`; without it Power BI never sends dynamic formats. Read the evaluated format per data point from `column.objects[i].general.formatString` through `getFormatString()`, and only fall back to `column.source.format`. If multi-row support is ever added, pair each value with the format at the same index.
- **Defaults live in `DefaultSettings`** (`src/settings.ts`). Do not reintroduce literal fallback colors/fonts in `src/visual.ts`.
- **Container queries drive responsiveness.** `.kpi-card` has `container-type: inline-size`; font sizes use `min(var(--x), Ncqi)`. Do not replace them with fixed `px` sizes or remove `min-width: 0` / `overflow: hidden` — that causes clipping or overflow.
- **Lifecycle events are mandatory.** Keep `renderingStarted` / `renderingFinished` / `renderingFailed` inside `update()`.
- **Landing page / empty-data state.** `capabilities.json` keeps `supportsLandingPage` and `supportsEmptyDataView` so the visual still renders when no fields are bound. This is **not** a page-load fix: measured in the Power BI service, the first `update()` for bound measures always arrived with data (30/30 cards), never with empty columns, so the constructor skeleton is not visible while the host query runs. Keep the loading branch (`renderLoadingState()`, `aria-busy`, `setLoading(false)`) for the no-data case; do not add complexity expecting it to cover query time.
- **Never reset formatting on empty updates.** In the service, some updates arrive with `metadata` but no columns/values and no `objects`. Always keep `formattingSettings` unchanged on those updates (hydrate only when renderable data or persisted objects are present); hydrating a fresh model from an object-less update silently reverts every customized color to its default. The accent bar also starts `hidden` in the constructor and is only shown by the first `renderStyle()` pass, so the CSS fallback colour never flashes before formatting is known.

## Known behaviors (do not "fix" without approval)

- A blank, `null`, or `undefined` measure renders as `-`.
- The landing-page skeleton is a no-data state, not a loading indicator for bound measures. In the service the host shows its own three-dot loader until data arrives, then calls `update()` with data (`phase: "data"`); the skeleton set in the constructor is not visible. With no fields bound, the skeleton remains visible.
- The badge shows `-` when no delta column is bound (the badge is still visible).
- Badge colors are automatic by default (`badge.autoColor` = `true`). `getDeltaView()` formats the delta once and decides the state from the displayed text: a value that formats as zero (e.g. `0.00%`, including floating-point residue such as `2.4e-16` from `SUM` over two filter paths) is neutral — no icon, white background, black text, `#D1D5DB` border; blank is neutral `-`. Only a non-zero displayed value uses the raw sign: positive → `▲` on `#B9F2B9` with `#12841C` text, negative → `▼` on `#FFC7CE` with `#A3121B` text. Do not classify the sign from the raw value alone. In auto mode, saved constant badge colors and `fx` rules are ignored and the color pickers are hidden.
- Turning `badge.autoColor` off restores manual badge colors and `fx`; the manual defaults are `#E9EDF2` / `#4A5560`. Changing the auto palette or precedence is a visual behavior change.
- Main value formatting goes through `getFormatString()`: the per-data-point dynamic format wins, then `column.source.format`. Both feed `valueFormatter.format()`, which uses `formattingService.formatValue` and does **not** apply automatic display units — the format string itself controls K/M/B text.
- Accent bar width/fill is implemented with `.kpi-accent::after` so it wraps the rounded corner. Keep the pseudo-element in sync with `--card-radius`.
- `getResolvedColor()` normalizes colour values through `toColorString()` (string, `{ solid: { color } }`, or nested `{ value }`). Keep this guard: setting a CSS custom property to a non-string object produces an invalid value and the accent falls back to the blue CSS default.

## Performance and loading (measured)

Baselines from Performance Analyzer (Desktop) and a temporary console probe in the Power BI service (`1.1.6.0-debug`, removed afterwards). Absolute numbers are environment-specific; re-measure after any structural change.

### Service load timeline — 30 card visuals

| Phase | Measurement |
| --- | --- |
| Constructor spread | ~3.06 s (perf 6,401 → 9,460 ms) |
| Constructor → first update | 293–1,767 ms (avg 556 ms) |
| First update → paint | 10–137 ms (avg 42 ms) |
| First constructor → last paint | ~3.46 s |
| First update phase | `"data"` on 30/30 cards; `"empty"` on 0 |

The host creates visuals in waves (2 early, the other 28 ~1.6 s later), then each waits for its own data. The grid therefore fills progressively and cannot be made to appear earlier from inside a card visual.

### Desktop query cost — Performance Analyzer

| Visual | Count | Query | Render |
| --- | --- | --- | --- |
| Custom card | 30 | 817–829 ms (avg 823) | 124–127 ms |
| Slicer (Periode, Bandingkan) | 2 | 941 ms | ~213 ms |
| Slicer (others) | 5 | 250 ms | ~242 ms |
| Shape / page navigator | 9 | 32–47 ms | 268–271 ms |

- All 30 card queries run concurrently and every measure costs the same (822–824 ms), including cards that render `-`. The cost is the shared model/query context, not a specific measure.
- Visual-side cost is negligible: `Visual Update` summed to 0–1 ms across 30 cards; `Data View Transform` ~1 ms; `Query Generation` ~1 ms; `Parse Query Result` ~0 ms.

### Implications

- **Do not** try to fix page-load gaps inside the card visual. Landing page covers the no-data state only; the host owns the loading indicator and the data wait.
- Page-level options: a static ghost grid as the canvas background (visible from 0 ms), or a no-data shadow visual placed behind the cards (renders without a query; still cannot beat canvas bootstrap).
- Structural option: consolidate the 6×5 card grid into one visual (one container, one query). This removes the staggered constructor wave and the 30 parallel queries — the largest measured win.
- Query option: profile the model (Import vs DirectQuery), dynamic format `FORMAT`, and the period/compare tables. The two slow slicers finish at the same time as the cards, which points to a shared model bottleneck.
- Always separate `DAX query` time from `Render` time in Performance Analyzer before changing visual code.

### Debug builds

Timing probes are temporary. Add them behind a top-level flag, tag the build (e.g. `BUILD_TAG = "<version>-debug"`), never commit the probe, and revert with a version bump once the measurement is captured. `pbiviz` requires a 4-part numeric version, so the `-debug` marker belongs in the build tag, not in `visual.version`.

## Local analysis workflow (Desktop Bridge + modeling MCP)

Two independent channels — use the one that matches the question.

### Semantic model — `powerbi-modeling-mcp`

Works against a running Power BI Desktop model; a `.pbix` is enough, PBIP is not required.

1. Discover the engine: `connection_operations` → `operation: "ListLocalInstances"` returns `processId`, `port`, `connectionString`.
2. Connect: `operation: "Connect"`, `dataSource: "localhost:<port>"`. Do **not** pass `connectionName` (forbidden for Connect; it is generated as `PBIDesktop--<port>`).
3. Read-only probes:
   - `model_operations` → `Get` for model name and `defaultMode`.
   - `table_operations` → `List` / `Get`.
   - `measure_operations` → `List` (`filter.maxResults`, `filter.tableNames`) and `Get` for `expression` / `formatStringExpression`.
   - `calculation_group_operations` → `LISTGROUPS` / `LISTITEMS` (operations are uppercase, `List` is invalid).
   - `dax_query_operations` → `Execute` / `Validate` for query-cost checks.
   - `trace_operations` → `Start` / `Stop` for server-timing captures.
4. Offline option: `ConnectFolder` with a `*.SemanticModel` folder loads the TMDL definition without Desktop.

Never run Create/Update/Delete/Refresh or transactions against the user's model during analysis. Ask before any write.

### Report layer — Desktop Bridge CLI (`powerbi-desktop`)

The bridge exposes report pages and screenshots only for **PBIP/PBIR**, not `.pbix`.

- `powerbi-desktop status` → instances, current file, `reportDir`, `pages`, `hasUnsavedChanges`.
- `powerbi-desktop manifest` → bridge manifest for a running process.
- `powerbi-desktop reload` → reload the open PBIP/PBIR.
- `powerbi-desktop screenshot <page-id>` / `screenshot-all` → PNG per page.

With a PBIP open, read `*.Report/definition/pages/*/visuals/*/visual.json` to map each visual to its bound measures and properties.

### PBIP conversion and the 260-character limit

PBIP extracts custom visuals to a long generated path:

```text
<root>\<name>.Report\CustomVisuals\<visualGuid>\resources\<visualGuid>.pbiviz.json
```

Power BI Desktop rejects paths over 259 characters (`PBIProjectUtils.EnsureNotLong`); the Windows `LongPathsEnabled` setting does not help. A real case measured **276 characters** and failed to load with "The specified path, file name, or both are too long."

Fix and rules:

- Keep PBIP projects under a short root (for example `C:\PBI\<project>`), never deep under `Documents\...\Development\...`.
- Do not duplicate the project name into nested folders.
- Moving the whole PBIP folder is safe — internal paths are relative.
- Save the `.pbix` first (`hasUnsavedChanges` in `status`) and keep it as a backup; PBIP is a separate artifact. If PBIP load fails the `.pbix` is untouched, but unsaved changes from the crashed session can be lost.

### Observed on this project (2026-12-06)

- `powerbi-desktop status` on the `.pbix` returned `ready` but `reportDir: null` and `pages: []`.
- MCP `ListLocalInstances` found the Desktop engine at `localhost:57278`; `Connect` succeeded.
- `model_operations Get`: `defaultMode = Import` (not DirectQuery).
- 24 tables, including `_Measures`, `Round`, `Currency Format`, `Calculation group`.
- `calculation_group_operations LISTGROUPS`: one group `Calculation group` with items `M` and `M-1`.
- PBIP conversion failed at 276-character path on the extracted custom visual; moving the PBIP folder to a short root is the fix.

## Report-layer ghost canvas background (perceived load)

Optional report-layer pattern used when a page holds many `customCard` visuals and the page looks blank while queries run. It hides empty space with a static "ghost grid"; it **does not** improve measured Query/Render time (see Performance section).

Rules:

- **Report layer only.** Never change `src/`, `style/`, `capabilities.json`, the model, measures, slicers, or queries for this. The final rendered page must stay pixel-identical.
- One image per page. The ghost is page-scoped; do not reuse an image across pages unless the geometry is identical.
- The agent runs every step below (geometry extraction, PNG generation, JSON edits, reload, verification). The user only approves the design and presses **Ctrl+S** in Desktop when asked, because the agent cannot reliably trigger a Desktop save.
- Never `reload` while `hasUnsavedChanges` is `true`.

Applied example (2026-12-06): `Helicopter Sparepart View.pbip`, page `Sales Office` (`9377a1bb0b656557195d`), 2420×1350, 30 cards 394×160 + 7 slicer panels.

### Tooling

Use the stored generator instead of rewriting it:

`pwsh tools/ghost/New-GhostPage.ps1 -ReportDir "<...>.Report" -PageId <pageId> -Name <ghost-name> -IncludeSlicers -Preview`

Add `-Apply` to register the resource and set `objects.background` (idempotent, backs up `page.json`/`report.json`), and `-Reload` to reload through the Desktop Bridge. The script auto-extracts page size and absolute card/slicer rects (resolving `parentGroupName`) and writes a `*-preview.png`. Parameter reference and examples: `tools/ghost/README.md`.

Only re-implement the generator if the script cannot parse a page (for example a `.pbix` without PBIR files); the manual steps below are the fallback.

### Procedure (manual fallback)

1. `powerbi-desktop status`; confirm `hasUnsavedChanges: false`. If not, ask the user to save first.
2. Back up `definition/pages/<pageId>/page.json` and `definition/report.json`.
3. Resolve absolute rects from each `visual.json`: `position` plus every `parentGroupName` ancestor. Card size in this project is 394×160; radius 8, accent 6 (`#154D93`), card fill `#FFFFFF`.
4. Generate a transparent PNG at the page size (PowerShell + `System.Drawing`, no new npm dependency): white rounded card frames + accent bar + light placeholder bars for title/value/badge/subtitle + empty slicer panels. No numbers, no badge values, no dates, no text (GDI vs browser font rendering shifts visibly).
5. Copy it to `StaticResources/RegisteredResources/<name>.png`.
6. Register it in `definition/report.json` → `resourcePackages` → `RegisteredResources` items: `{ "name": "<name>.png", "path": "<name>.png", "type": "Image" }`.
7. Add the page background in `page.json`:

```json
"objects": {
  "background": [{
    "properties": {
      "transparency": { "expr": { "Literal": { "Value": "0D" } } },
      "image": { "image": {
        "name": { "expr": { "Literal": { "Value": "'<name>.png'" } } },
        "url": { "expr": { "ResourcePackageItem": {
          "PackageName": "RegisteredResources", "PackageType": 1, "ItemName": "<name>.png" } } },
        "scaling": { "expr": { "Literal": { "Value": "'Fit'" } } }
      }}
    }
  }]
}
```

8. Validate both JSON files, then `powerbi-desktop reload`. Take one screenshot immediately (must show the ghost frames while cards are still empty) and one after full render (must show no double border, no offset, at zoom 59% and 100%).
9. Rollback: restore the two backups (or remove `objects.background` and the resource item), then reload. The PNG may stay on disk.
10. Regenerate the PNG when cards move or get added, when the page size changes, or when card colors/accent change.

Known limits: `fx`-driven accent/border colors render static in the ghost (brief colour flash); dark theme/high-contrast does not fit a light ghost; the image adds ~50–300 KB per page; the ghost is a perception fix, not a performance fix.

## Verification before finishing any change

1. `npm run lint` → no errors or warnings.
2. `npm run typecheck` → exit code 0.
3. `npm run package` → `Build completed successfully`, no new TypeScript errors.
4. Compare `dist/*.pbiviz` size with the previous build; large jumps mean an unintended dependency or asset slipped in.
5. Regression checklist in Power BI:
   - loading behavior: with bound measures the host loader shows until data; the skeleton is only for the no-data state
   - no data → main value and badge show `-`
   - delta positive / negative / zero
   - `fx` rules on accent color and badge colors override constants
   - "Show accent bar" toggled on and off
   - corner radius, accent height, font size/family changes
   - drag-resize from very small to large (check `cqi` capping and ellipsis)
6. For load/performance complaints, capture Performance Analyzer (Desktop) and, if needed, a temporary timing probe in the service; do not assume render is the cause (it measured 0–1 ms for 30 cards).

## Git and file hygiene

- `node_modules/`, `.tmp/`, `dist/`, `webpack.statistics.prod.html`, and `dataPBI/` are git-ignored. Never commit build output or profiling logs.
- The working tree may contain uncommitted user work. Run `git status` and `git diff` before editing or reverting; never discard changes you did not make.
- Version bumps: update `version` in **both** `pbiviz.json` (`visual.version`) and `package.json`. The packaged filename derives from those. Never change the GUID (`customCard2297BE80C5D84FD2A6FDDCEDB943CFB6`) — it identifies the visual in existing reports.

## Dependencies

- Keep the runtime dependency set minimal. `d3`, lodash, and similar libraries are not needed.
- `powerbi-visuals-tools` stays pinned to an exact version for reproducible builds.
- `npm run audit:prod` must report 0 vulnerabilities. Dev-only advisories in the `pbiviz` dev-server chain (`websocket-driver` / `sockjs` / `webpack-dev-server`) are known and have no patched release in 7.2.1; do not downgrade `pbiviz` to satisfy `npm audit fix --force`.
- `tsconfig.json` intentionally has no `declaration` emit and sets `skipLibCheck: true`. The `@types/node` declarations pulled in by the `pbiviz` dev tooling target a newer TypeScript than the pinned `typescript@5.5.4`; skipping declaration-file checks keeps `npm run typecheck` focused on this project's source. Do not remove it without also upgrading TypeScript.

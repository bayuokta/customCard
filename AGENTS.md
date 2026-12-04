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
   - hydrates settings with `populateFormattingSettingsModel`
   - resolves the value column (`roles.value`, then first column) and delta column (`roles.delta`, then first non-value column)
   - `renderStyle(dataView, badgeState)` → CSS custom properties (auto palette or manual colors)
   - `formatMeasure()` renders each measure with its dynamic format (`column.objects[i].general.formatString`), falling back to `column.source.format`
   - `setText(...)` for title, subtitle, main value
   - `renderDelta(deltaColumn, badgeState)` → badge icon (`▲` / `▼` / none) + badge text + `aria-label`
   - `getBadgeState(deltaColumn)` resolves positive / negative / neutral from the raw delta value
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

## Known behaviors (do not "fix" without approval)

- A blank, `null`, or `undefined` measure renders as `-`.
- The badge shows `-` when no delta column is bound (the badge is still visible).
- Badge colors are automatic by default (`badge.autoColor` = `true`). `getBadgeState()` reads the raw delta value: positive → `▲` on `#B9F2B9` with `#12841C` text, negative → `▼` on `#FFC7CE` with `#A3121B` text, zero/blank → no icon, white background, black text, `#D1D5DB` border. In auto mode, saved constant badge colors and `fx` rules are ignored and the color pickers are hidden.
- Turning `badge.autoColor` off restores manual badge colors and `fx`; the manual defaults are `#E9EDF2` / `#4A5560`. Changing the auto palette or precedence is a visual behavior change.
- Main value formatting goes through `getFormatString()`: the per-data-point dynamic format wins, then `column.source.format`. Both feed `valueFormatter.format()`, which uses `formattingService.formatValue` and does **not** apply automatic display units — the format string itself controls K/M/B text.
- Accent bar width/fill is implemented with `.kpi-accent::after` so it wraps the rounded corner. Keep the pseudo-element in sync with `--card-radius`.

## Verification before finishing any change

1. `npm run lint` → no errors or warnings.
2. `npm run typecheck` → exit code 0.
3. `npm run package` → `Build completed successfully`, no new TypeScript errors.
4. Compare `dist/*.pbiviz` size with the previous build; large jumps mean an unintended dependency or asset slipped in.
5. Regression checklist in Power BI:
   - no data → main value and badge show `-`
   - delta positive / negative / zero
   - `fx` rules on accent color and badge colors override constants
   - "Show accent bar" toggled on and off
   - corner radius, accent height, font size/family changes
   - drag-resize from very small to large (check `cqi` capping and ellipsis)

## Git and file hygiene

- `node_modules/`, `.tmp/`, `dist/`, and `webpack.statistics.prod.html` are git-ignored. Never commit build output.
- The working tree may contain uncommitted user work. Run `git status` and `git diff` before editing or reverting; never discard changes you did not make.
- Version bumps: update `version` in **both** `pbiviz.json` (`visual.version`) and `package.json`. The packaged filename derives from those. Never change the GUID (`customCard2297BE80C5D84FD2A6FDDCEDB943CFB6`) — it identifies the visual in existing reports.

## Dependencies

- Keep the runtime dependency set minimal. `d3`, lodash, and similar libraries are not needed.
- `powerbi-visuals-tools` stays pinned to an exact version for reproducible builds.
- `npm run audit:prod` must report 0 vulnerabilities. Dev-only advisories in the `pbiviz` dev-server chain (`websocket-driver` / `sockjs` / `webpack-dev-server`) are known and have no patched release in 7.2.1; do not downgrade `pbiviz` to satisfy `npm audit fix --force`.
- `tsconfig.json` intentionally has no `declaration` emit and sets `skipLibCheck: true`. The `@types/node` declarations pulled in by the `pbiviz` dev tooling target a newer TypeScript than the pinned `typescript@5.5.4`; skipping declaration-file checks keeps `npm run typecheck` focused on this project's source. Do not remove it without also upgrading TypeScript.

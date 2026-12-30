# Custom KPI Card — Power BI Custom Visual

A responsive single-value KPI card for Power BI. It shows a main measure, an optional delta badge, and two configurable labels, all built from DOM nodes so every report label stays inert text.

- **GUID:** `customCard2297BE80C5D84FD2A6FDDCEDB943CFB6`
- **Visual class:** `Visual`
- **API version:** `5.11.1`
- **Package:** `dist/customCard2297BE80C5D84FD2A6FDDCEDB943CFB6.1.1.9.0.pbiviz`

## Features

- Main measure is formatted with the measure's own Power BI format string (static or dynamic, including display units, decimals, and culture).
- Blank or null measures render as `-` instead of an empty card.
- Landing page skeleton: when no fields are bound, each card shows its frame with shimmering placeholder bars instead of a blank area (`supportsLandingPage` + `supportsEmptyDataView`).
- Delta badge colors itself by sign with no setup: positive shows `▲` on green, negative shows `▼` on red, and zero/blank stays neutral. A toggle switches back to manual colors with optional `fx` conditional formatting.
- Fully responsive layout: font sizes are capped with CSS container query units (`cqi`), so the card scales with the visual instead of clipping.
- Format pane built with the modern formatting model (`powerbi-visuals-utils-formattingmodel`), so defaults and property names stay in sync with `capabilities.json`.
- Renders with `textContent` only — no `innerHTML` — so custom labels cannot inject markup.

## Requirements

- Node.js **>= 20.19.0** (required by `powerbi-visuals-tools` 7.2.1)
- Power BI Desktop or the Power BI service (developer mode for the dev visual)
- For `npm start`: a trusted localhost certificate (`npx pbiviz install-cert`)

## Getting started

```bash
npm install
```

### Development

```bash
npm run start
```

`pbiviz start` serves the visual locally. Enable **Developer visual** in the Power BI service (or use the dev visual in Desktop) and add it to a report. The dev server is for local development only — do not expose it on a network.

### Package for Power BI

```bash
npm run package
```

The packaged visual is written to `dist/`. Import it with **Visualizations → … → Import a visual from a file**.

### Other scripts

| Script | Description |
| --- | --- |
| `npm run start` | Run the local dev server (`pbiviz start`) |
| `npm run package` | Build and package the `.pbiviz` |
| `npm run lint` | ESLint with `eslint-plugin-powerbi-visuals` rules |
| `npm run typecheck` | `tsc --noEmit` type check |
| `npm run audit:prod` | Audit production dependencies only |

## Using the visual

### Data roles

| Role | Kind | Behavior |
| --- | --- | --- |
| **Main value** (`value`) | Measure | Rendered large. Uses the column bound to the `value` role, otherwise the first column. |
| **Delta** (`delta`) | Measure | Rendered in the badge. Uses the column bound to the `delta` role, otherwise the first column that is not the main value. |

Both roles are limited to one measure each (`capabilities.json` → `dataViewMappings`).

### Formatting options

| Card | Property | Notes |
| --- | --- | --- |
| **Text** | Title text / font size / color / family | `titleText` defaults to `Total Sales In (M)` |
| | Subtitle text / font size / color / family | `subtitleText` defaults to `Amount Sales In` |
| | Value font size / color / family | Applies to the main measure |
| **Badge** | Auto color by delta sign | Default on. Green `▲` for positive, red `▼` for negative, neutral white for zero/blank or any value that formats as zero. Hides the color pickers below. |
| | Background color, text color | Manual mode only (auto color off). Support `fx` conditional formatting. |
| | Corner radius, font size, font family, padding | |
| **Card style** | Background color | |
| | Accent bar color | Supports `fx` conditional formatting |
| | Accent bar height, corner radius | |
| | Show accent bar | Hides the top accent while keeping the rounded card |

### Defaults

| Element | Default |
| --- | --- |
| Title | 24 px, `#000000`, Segoe UI |
| Subtitle | 20 px, `#666666`, Segoe UI Light |
| Main value | 34 px, `#252423`, Segoe UI Semibold |
| Badge | 18 px, Segoe UI (regular weight); automatic colors by delta sign |
| Card | `#FFFFFF` background, 8 px radius, 6 px accent `#154D93` |

Colors and font families live in `DefaultSettings` (`src/settings.ts`); sizes are the slice defaults in the same file. The badge does not force a font weight — pick a family such as `Segoe UI Semibold` in **Badge font family** for a heavier badge.

### Container padding

The visual does not control the report container's **Padding** (Format → General → Size and style). Power BI owns that property and custom visuals cannot read or write it. Set it to `0/0/0/0` per visual, or make it the report default with a theme:

```json
{
  "name": "No container padding",
  "visualStyles": {
    "*": {
      "*": {
        "padding": [{ "top": 0, "left": 0, "right": 0, "bottom": 0 }]
      }
    }
  }
}
```

### Ghost canvas background (optional, report layer)

Reports that place many cards on one page (for example a 30-card KPI grid) can look blank while the host runs the page queries. A static ghost grid can hide that gap from the viewer. It is a report-layer aid only: it does not change the visual, the semantic model, or query/render time.

- Requires a PBIP report (PBIR `definition/` folder) and PowerShell.
- Generate and apply it per page with [`tools/ghost/New-GhostPage.ps1`](tools/ghost/README.md):

```powershell
pwsh tools/ghost/New-GhostPage.ps1 `
  -ReportDir "<project>\<name>.Report" `
  -PageId <pageId> -Name ghost-<page> -IncludeSlicers -Preview
```

- When the preview looks right, apply it (backs up `page.json`/`report.json`, registers the image in `report.json`, and sets `objects.background` in `page.json`) and reload:

```powershell
pwsh tools/ghost/New-GhostPage.ps1 `
  -ReportDir "<project>\<name>.Report" `
  -PageId <pageId> -Name ghost-<page> -IncludeSlicers -Apply -Reload
```

- The script reads page size and absolute card/slicer rectangles from PBIR, draws a transparent skeleton PNG, and respects `cardStyle` colors, including per-card accents such as `#D62027`.
- Scope: one image per page. Regenerate when cards move or are added, when the page size changes, or when card colors change.
- Limits: `fx`-driven colors are static in the ghost, dark theme/high-contrast does not fit, and the image adds ~50–300 KB per page. It hides the wait; it does not shorten it.
- Full parameter reference: [`tools/ghost/README.md`](tools/ghost/README.md); agent workflow: `AGENTS.md`.

## Project structure

```text
src/visual.ts        Visual lifecycle, DOM construction, rendering, CSS variable writes
src/settings.ts      Modern formatting model, conditional-formatting setup, DefaultSettings
style/visual.less    CSS custom-property contract, container queries, layout
capabilities.json    Data roles and formatting object/property definitions
pbiviz.json          Visual metadata (name, GUID, version, entry point, style)
assets/icon.png      Visual icon
tools/ghost/         Optional PBIP ghost canvas background generator (report layer)
dist/                Packaged .pbiviz output (git-ignored)
```

## Rendering notes

- `update()` always calls `renderingStarted` / `renderingFinished` and reports failures through `renderingFailed`.
- When `dataView.metadata.columns` is empty (landing page or no data yet), the visual renders skeleton bars and sets `aria-busy="true"`. As soon as columns arrive it renders normally and clears the busy state. A blank measure with columns present still shows `-`.
- Empty/landing updates that arrive without persisted `metadata.objects` keep the last known formatting instead of rehydrating defaults, so customized colors such as a per-card accent bar (`#D62027`) do not revert to the default blue in the Power BI service. Updates with data (or with objects) still rehydrate, so **Reset to default** keeps working.
- The accent bar starts hidden and is revealed by the first `renderStyle()` pass, preventing a flash of the fallback colour before the configured accent is known.
- All styles are applied as CSS custom properties on `.kpi-card`; `renderStyle()` is the only method that writes them.
- `getResolvedColor()` prefers Power BI's `fx`-resolved colors from `dataView.metadata.objects`, then the constant format value, then the code default.
- Dynamic format strings are supported through the `general.formatString` object in `capabilities.json`. Power BI sends the evaluated format per data point in `categorical.values[i].objects[i].general.formatString`; `getFormatString()` prefers it and falls back to `source.format` for static formats.
- When **Auto color by delta sign** is on, badge colors and the `▲` / `▼` icon follow the displayed delta; saved constant or `fx` badge colors are ignored. A delta that formats as zero (e.g. `0.00%`) is neutral even when the raw value is a tiny floating-point residue, and tiny negative values render as `0.00%` (not `-0.00%`). Turn the toggle off to use the manual color pickers again; their defaults are now neutral (`#E9EDF2` / `#4A5560`).
- The zero and blank states use a white badge with black text and a `#D1D5DB` inset border, so the badge stays visible on a white card.
- The badge icon is decorative (`aria-hidden`); the badge's `aria-label` carries the formatted value only.

## Dependency notes

- `d3` is not used and was removed from the project.
- `powerbi-visuals-tools` is pinned to `7.2.1` so the build is reproducible; the same version is used by `npm run package`.
- `npm run audit:prod` reports **0 vulnerabilities** for production dependencies.
- `npm audit` (including dev dependencies) reports advisories inside the `pbiviz` dev server chain (`websocket-driver` via `sockjs` / `webpack-dev-server`). No patched upstream release exists in `7.2.1`, the code never ships in the `.pbiviz`, and the dev server must stay bound to localhost.
- `tsconfig.json` does not emit declarations; the visual is not consumed as a library.

## License

MIT

# Ghost canvas background (PBIP report layer)

Generates the "ghost grid" skeleton used to hide the blank card area while a report
page with many `customCard` visuals is still querying. This is report tooling only:
it never changes `src/`, `style/`, `capabilities.json`, the semantic model, measures,
slicers, or queries, and it is not packaged into the `.pbiviz`.

The ghost is a **perception** fix. It does not reduce Query/Render time.

## Requirements

- Windows PowerShell 5.1+ (or PowerShell 7+) with `System.Drawing`
- A PBIP report (`.Report` folder with PBIR `definition/pages/<pageId>/...`)
- `powerbi-desktop` CLI on PATH (only for `-Apply` / `-Reload` verification)

## Usage

Preview only (writes PNG + `*-preview.png` to `%TEMP%\opencode`):

```powershell
pwsh tools/ghost/New-GhostPage.ps1 `
  -ReportDir "D:\...\Helicopter Sparepart View.Report" `
  -PageId 9377a1bb0b656557195d `
  -Name ghost-sales-office `
  -IncludeSlicers `
  -Preview
```

Apply and reload (report must have no unsaved changes; use `-Force` only if you know
what you are doing):

```powershell
pwsh tools/ghost/New-GhostPage.ps1 `
  -ReportDir "D:\...\Helicopter Sparepart View.Report" `
  -PageId 9377a1bb0b656557195d `
  -Name ghost-sales-office `
  -IncludeSlicers `
  -Apply -Reload
```

## What it does

1. Reads `definition/pages/<pageId>/page.json` for page width/height.
2. Reads every `visual.json` under `visuals/` and resolves absolute rectangles by
   walking `position` plus every `parentGroupName` ancestor.
3. Collects visuals whose `visualType` matches `-VisualType` (default: the
   `customCard...` GUID) and optionally `slicer` visuals. Per-visual overrides are
   read from `objects.cardStyle`: fill colors as `solid.color.expr.Literal` and
   scalars as `expr.Literal`.
4. Draws a transparent PNG at page size:
   - white rounded card frames (`-Radius`, `-CardFill`, `-BorderColor`)
   - accent bar at the top (`-AccentHeight`, `-AccentColor`)
   - placeholder bars for `-Placeholders` (`title,value,badge,subtitle`)
   - empty slicer panels when `-IncludeSlicers`
5. With `-Apply`:
   - backs up `page.json` and `report.json` to `%TEMP%\opencode\ghost-backup-<timestamp>`
   - copies the PNG to `StaticResources/RegisteredResources/<Name>.png`
   - registers `{ name, path, type: "Image" }` in `definition/report.json` →
     `resourcePackages` → `RegisteredResources` (idempotent)
   - sets `objects.background[0]` in `page.json` to a `ResourcePackageItem` image with
     `scaling: "Fit"` and `transparency: "0D"` (idempotent; preserves an existing
     background colour)
6. With `-Reload`: checks `powerbi-desktop status` for `hasUnsavedChanges`, then calls
   `powerbi-desktop reload`.

## Parameters

| Parameter | Default | Notes |
| --- | --- | --- |
| `-ReportDir` | required | `*.Report` folder of the PBIP |
| `-PageId` | required | page folder name |
| `-Name` | `ghost-<PageId>.png` | resource / file name |
| `-VisualType` | `customCard2297…` | visual type to ghost |
| `-IncludeSlicers` | off | draw empty slicer panels |
| `-Placeholders` | `title,value,badge,subtitle` | pass a subset to simplify |
| `-Radius` | 8 | overridden by `objects.cardStyle.cornerRadius` when literal |
| `-AccentHeight` | 6 | overridden by `objects.cardStyle.accentHeight` when literal |
| `-AccentColor` | `#154D93` | overridden by `objects.cardStyle.accentColor` when literal |
| `-CardFill` | `#FFFFFF` | overridden by `objects.cardStyle.backgroundColor` when literal |
| `-BorderColor` | `#E6EDF7` | ghost frame border |
| `-PlaceholderColor` | `#E7EDF6` | skeleton bars |
| `-CanvasColor` | `#F1F7FF` | only for the preview composite |
| `-OutputPath` | temp | explicit PNG path |
| `-Apply` | off | register + set page background |
| `-Reload` | off | reload through the Desktop Bridge |
| `-Force` | off | allow reload despite unsaved changes |

## Safety and rollback

- Backups are written before any JSON edit; the script prints `BackupDir`.
- Rollback: restore `page.json` and `report.json` from the backup folder and reload.
  The PNG in `RegisteredResources` can stay.
- The ghost only exists on the page that gets `objects.background`.
- Never run `-Reload` while the report has unsaved changes (the script refuses unless
  `-Force`).
- Regenerate when cards move or are added, when the page size changes, or when card
  colors/accent change.

## Known limits

- `fx`-driven accent/border colors are drawn as the static literal/default → brief
  colour flash when the card paints.
- No text is drawn (GDI vs browser font rendering shifts visibly).
- Dark theme / high-contrast does not fit a light ghost.
- Adds roughly 50–300 KB per page.
- PBIP only. For `.pbix`, save as PBIP first (short root, 259-character path limit).

<#
.SYNOPSIS
Generate (and optionally apply) a ghost-grid canvas background for a PBIP report page.

.DESCRIPTION
Reads a PBIR page, resolves the absolute position of every custom card visual
(and optionally every slicer), draws a transparent skeleton PNG at page size, and
can register the image and apply it as the page canvas background.

This is report-layer tooling. It never touches src/, style/, capabilities.json,
the semantic model, measures, slicers, or queries.

.PARAMETER ReportDir
Path to the *.Report folder of a PBIP project.

.PARAMETER PageId
Page folder name under definition/pages.

.PARAMETER Name
Output PNG / registered resource name. Default: ghost-<PageId>.png

.PARAMETER VisualType
Custom visual type to ghost. Default: the customCard GUID.

.PARAMETER IncludeSlicers
Also draw empty panels for slicer visuals.

.PARAMETER Placeholders
Placeholder bars to draw inside each card. Default: title,value,badge,subtitle.

.PARAMETER Radius
Card corner radius in px (default 8; overridden by objects.cardStyle when present).

.PARAMETER AccentHeight
Accent bar height in px (default 6).

.PARAMETER Apply
Register the image in definition/report.json and add objects.background in page.json.
Backs up both files to %TEMP%\opencode\ghost-backup-<timestamp>. Idempotent.

.PARAMETER Reload
Call `powerbi-desktop reload` after applying. Refuses when the report has unsaved
changes unless -Force is passed.

.PARAMETER Preview
Only generate the PNG plus a preview rendered over -CanvasColor.

.EXAMPLE
pwsh tools/ghost/New-GhostPage.ps1 -ReportDir "D:\...\X.Report" -PageId 9377... -Name ghost-x -IncludeSlicers -Preview

.EXAMPLE
pwsh tools/ghost/New-GhostPage.ps1 -ReportDir "D:\...\X.Report" -PageId 9377... -Name ghost-x -IncludeSlicers -Apply -Reload
#>
[CmdletBinding()]
param(
    [Parameter(Mandatory = $true)][string]$ReportDir,
    [Parameter(Mandatory = $true)][string]$PageId,
    [string]$Name = "",
    [string]$VisualType = "customCard2297BE80C5D84FD2A6FDDCEDB943CFB6",
    [switch]$IncludeSlicers,
    [ValidateSet("title", "value", "badge", "subtitle")]
    [string[]]$Placeholders = @("title", "value", "badge", "subtitle"),
    [double]$Radius = 8,
    [double]$AccentHeight = 6,
    [string]$AccentColor = "#154D93",
    [string]$CardFill = "#FFFFFF",
    [string]$BorderColor = "#E6EDF7",
    [string]$PlaceholderColor = "#E7EDF6",
    [string]$CanvasColor = "#F1F7FF",
    [string]$OutputPath = "",
    [switch]$Preview,
    [switch]$Apply,
    [switch]$Reload,
    [switch]$Force
)

$ErrorActionPreference = "Stop"
Add-Type -AssemblyName System.Drawing

function Resolve-FullPath([string]$path) {
    return [System.IO.Path]::GetFullPath($path)
}

function Write-JsonFile([string]$path, $obj) {
    $json = $obj | ConvertTo-Json -Depth 100
    [System.IO.File]::WriteAllText($path, $json, (New-Object System.Text.UTF8Encoding($false)))
}

function New-RoundedPath([single]$x, [single]$y, [single]$w, [single]$h, [single]$r) {
    $p = New-Object System.Drawing.Drawing2D.GraphicsPath
    $d = $r * 2
    if ($d -gt $w) { $d = $w }
    if ($d -gt $h) { $d = $h }
    if ($d -le 0) {
        $p.AddRectangle((New-Object System.Drawing.RectangleF($x, $y, $w, $h)))
        $p.CloseFigure()
        return $p
    }
    $p.AddArc($x, $y, $d, $d, 180, 90)
    $p.AddArc($x + $w - $d, $y, $d, $d, 270, 90)
    $p.AddArc($x + $w - $d, $y + $h - $d, $d, $d, 0, 90)
    $p.AddArc($x, $y + $h - $d, $d, $d, 90, 90)
    $p.CloseFigure()
    return $p
}

$ReportDir = Resolve-FullPath $ReportDir
$pageDir = Join-Path $ReportDir "definition\pages\$PageId"
$pageJsonPath = Join-Path $pageDir "page.json"
if (-not (Test-Path $pageJsonPath)) {
    throw "page.json not found: $pageJsonPath"
}

if ([string]::IsNullOrWhiteSpace($Name)) { $Name = "ghost-$PageId" }
if ($Name -notmatch '\.png$') { $Name += ".png" }

$page = Get-Content $pageJsonPath -Raw | ConvertFrom-Json
$W = [double]$page.width
$H = [double]$page.height
if ($W -le 0 -or $H -le 0) { throw "Invalid page width/height in $pageJsonPath" }

# --- collect visuals and resolve absolute positions (visual position + every parentGroupName) ---
$visuals = @()
$visualsDir = Join-Path $pageDir "visuals"
foreach ($dir in (Get-ChildItem $visualsDir -Directory -ErrorAction SilentlyContinue)) {
    $vj = Join-Path $dir.FullName "visual.json"
    if (-not (Test-Path $vj)) { continue }
    $json = Get-Content $vj -Raw | ConvertFrom-Json
    $visuals += [pscustomobject]@{
        Id    = $dir.Name
        Type  = [string]$json.visual.visualType
        Group = [string]$json.parentGroupName
        X     = [double]$json.position.x
        Y     = [double]$json.position.y
        W     = [double]$json.position.width
        H     = [double]$json.position.height
        Json  = $json
    }
}
$byId = @{}
foreach ($v in $visuals) { $byId[$v.Id] = $v }

function Get-AbsoluteRect($v) {
    $x = $v.X
    $y = $v.Y
    $group = $v.Group
    $guard = 0
    while ($group -and $byId.ContainsKey($group) -and $guard -lt 20) {
        $parent = $byId[$group]
        $x += $parent.X
        $y += $parent.Y
        $group = $parent.Group
        $guard++
    }
    return [pscustomobject]@{ X = $x; Y = $y; W = $v.W; H = $v.H }
}

function Get-ObjectLiteral($visualJson, [string]$objectName, [string]$propertyName) {
    $objects = $visualJson.visual.objects
    if (-not $objects) { return $null }
    $node = $objects.$objectName
    if (-not $node -or $node.Count -eq 0) { return $null }
    $prop = $node[0].properties.$propertyName
    if (-not $prop) { return $null }
    # Fill properties persist as { solid: { color: { expr: { Literal: { Value } } } } }.
    if ($prop.solid -and $prop.solid.color -and $prop.solid.color.expr -and $prop.solid.color.expr.Literal) {
        return [string]$prop.solid.color.expr.Literal.Value
    }
    # Scalar properties persist as { expr: { Literal: { Value } } }.
    if ($prop.expr -and $prop.expr.Literal) { return [string]$prop.expr.Literal.Value }
    return $null
}

$cards = @()
$slicers = @()
foreach ($v in $visuals) {
    if ($v.Type -eq $VisualType) {
        $rect = Get-AbsoluteRect $v
        $accent = $AccentColor
        $radius = $Radius
        $accentH = $AccentHeight
        $fill = $CardFill

        $accentLiteral = Get-ObjectLiteral $v.Json "cardStyle" "accentColor"
        if ($accentLiteral) { $accent = $accentLiteral.Trim("'") }
        $radiusLiteral = Get-ObjectLiteral $v.Json "cardStyle" "cornerRadius"
        if ($radiusLiteral) { $radius = [double]$radiusLiteral }
        $accentHLiteral = Get-ObjectLiteral $v.Json "cardStyle" "accentHeight"
        if ($accentHLiteral) { $accentH = [double]$accentHLiteral }
        $fillLiteral = Get-ObjectLiteral $v.Json "cardStyle" "backgroundColor"
        if ($fillLiteral) { $fill = $fillLiteral.Trim("'") }

        $cards += [pscustomobject]@{
            Rect         = $rect
            Accent       = $accent
            Radius       = $radius
            AccentHeight = $accentH
            Fill         = $fill
        }
    }
    elseif ($IncludeSlicers -and $v.Type -eq "slicer") {
        $slicers += [pscustomobject]@{ Rect = (Get-AbsoluteRect $v) }
    }
}

if ($cards.Count -eq 0) {
    throw "No visuals of type '$VisualType' found on page $PageId"
}

# --- draw ---
$bitmap = New-Object System.Drawing.Bitmap([int]$W, [int]$H, [System.Drawing.Imaging.PixelFormat]::Format32bppArgb)
$graphics = [System.Drawing.Graphics]::FromImage($bitmap)
$graphics.SmoothingMode = [System.Drawing.Drawing2D.SmoothingMode]::AntiAlias
$graphics.Clear([System.Drawing.Color]::Transparent)

$borderPen = New-Object System.Drawing.Pen ([System.Drawing.ColorTranslator]::FromHtml($BorderColor)), 1
$placeholderBrush = New-Object System.Drawing.SolidBrush ([System.Drawing.ColorTranslator]::FromHtml($PlaceholderColor))

foreach ($s in $slicers) {
    $rect = $s.Rect
    $path = New-RoundedPath $rect.X $rect.Y $rect.W $rect.H 8
    $white = New-Object System.Drawing.SolidBrush ([System.Drawing.ColorTranslator]::FromHtml($CardFill))
    $graphics.FillPath($white, $path)
    $graphics.DrawPath($borderPen, $path)
    $white.Dispose()
    $path.Dispose()
}

foreach ($card in $cards) {
    $rect = $card.Rect
    $path = New-RoundedPath $rect.X $rect.Y $rect.W $rect.H ([single]$card.Radius)
    $fillBrush = New-Object System.Drawing.SolidBrush ([System.Drawing.ColorTranslator]::FromHtml($card.Fill))
    $accentBrush = New-Object System.Drawing.SolidBrush ([System.Drawing.ColorTranslator]::FromHtml($card.Accent))
    $graphics.FillPath($fillBrush, $path)
    $graphics.DrawPath($borderPen, $path)

    if ($card.AccentHeight -gt 0) {
        $state = $graphics.Save()
        $graphics.SetClip($path)
        $graphics.FillRectangle($accentBrush, $rect.X, $rect.Y, $rect.W, ([single]$card.AccentHeight))
        $graphics.Restore($state)
    }

    if ($Placeholders -contains "title") {
        $graphics.FillRectangle($placeholderBrush, $rect.X + 16, $rect.Y + 18, 120, 11)
    }
    if ($Placeholders -contains "value") {
        $graphics.FillRectangle($placeholderBrush, $rect.X + 16, $rect.Y + 58, 200, 22)
    }
    if ($Placeholders -contains "badge") {
        $graphics.FillRectangle($placeholderBrush, $rect.X + $rect.W - 16 - 64, $rect.Y + 58, 64, 24)
    }
    if ($Placeholders -contains "subtitle") {
        $graphics.FillRectangle($placeholderBrush, $rect.X + 16, $rect.Y + 128, 140, 9)
    }

    $fillBrush.Dispose()
    $accentBrush.Dispose()
    $path.Dispose()
}

# --- output ---
if ($OutputPath) {
    $pngPath = Resolve-FullPath $OutputPath
}
elseif ($Apply) {
    $pngPath = Join-Path $ReportDir "StaticResources\RegisteredResources\$Name"
}
else {
    $pngPath = Join-Path $env:TEMP "opencode\$Name"
}
$pngDir = Split-Path $pngPath -Parent
if ($pngDir -and -not (Test-Path $pngDir)) { New-Item -ItemType Directory -Force $pngDir | Out-Null }
$bitmap.Save($pngPath, [System.Drawing.Imaging.ImageFormat]::Png)
$graphics.Dispose()
$bitmap.Dispose()

# Preview composited over the page background colour (transparent ghost stays transparent on canvas).
if ($Apply) {
    $previewDir = Join-Path $env:TEMP "opencode"
    if (-not (Test-Path $previewDir)) { New-Item -ItemType Directory -Force $previewDir | Out-Null }
    $previewPath = Join-Path $previewDir ([System.IO.Path]::GetFileNameWithoutExtension($pngPath) + "-preview.png")
}
else {
    $previewPath = Join-Path $pngDir ([System.IO.Path]::GetFileNameWithoutExtension($pngPath) + "-preview.png")
}
$previewBitmap = New-Object System.Drawing.Bitmap([int]$W, [int]$H)
$previewGraphics = [System.Drawing.Graphics]::FromImage($previewBitmap)
$previewGraphics.Clear([System.Drawing.ColorTranslator]::FromHtml($CanvasColor))
$image = [System.Drawing.Image]::FromFile($pngPath)
$previewGraphics.DrawImage($image, 0, 0, [int]$W, [int]$H)
$previewGraphics.Dispose()
$image.Dispose()
$previewBitmap.Save($previewPath, [System.Drawing.Imaging.ImageFormat]::Png)
$previewBitmap.Dispose()

# --- optional apply ---
$backupDir = $null
if ($Apply) {
    $reportJsonPath = Join-Path $ReportDir "definition\report.json"
    if (-not (Test-Path $reportJsonPath)) { throw "report.json not found: $reportJsonPath" }

    $stamp = Get-Date -Format "yyyyMMdd-HHmmss"
    $backupDir = Join-Path $env:TEMP "opencode\ghost-backup-$stamp"
    New-Item -ItemType Directory -Force $backupDir | Out-Null
    Copy-Item $pageJsonPath (Join-Path $backupDir "page.json") -Force
    Copy-Item $reportJsonPath (Join-Path $backupDir "report.json") -Force

    $registeredPath = Join-Path $ReportDir "StaticResources\RegisteredResources\$Name"
    if ($pngPath -ne $registeredPath) { Copy-Item $pngPath $registeredPath -Force }

    # report.json -> RegisteredResources item of type Image
    $report = Get-Content $reportJsonPath -Raw | ConvertFrom-Json
    $packages = @()
    if ($report.PSObject.Properties["resourcePackages"] -and $report.resourcePackages) {
        $packages = @($report.resourcePackages)
    }
    $package = @($packages | Where-Object { $_.name -eq "RegisteredResources" })[0]
    if (-not $package) {
        $package = [pscustomobject]@{ name = "RegisteredResources"; type = "RegisteredResources"; items = @() }
        $packages += $package
        $report | Add-Member -Force -NotePropertyName resourcePackages -NotePropertyValue $packages
    }
    $items = @($package.items)
    if (-not (@($items | Where-Object { $_.name -eq $Name }).Count)) {
        $items += [pscustomobject]@{ name = $Name; path = $Name; type = "Image" }
        $package | Add-Member -Force -NotePropertyName items -NotePropertyValue $items
    }
    Write-JsonFile $reportJsonPath $report

    # page.json -> objects.background[0].image (preserve any existing colour)
    if (-not $page.PSObject.Properties["objects"]) {
        $page | Add-Member -NotePropertyName objects -NotePropertyValue ([pscustomobject]@{})
    }
    $objects = $page.objects
    $background = @()
    if ($objects.PSObject.Properties["background"] -and $objects.background) {
        $background = @($objects.background)
    }
    if ($background.Count -eq 0) {
        $background = @([pscustomobject]@{ properties = [pscustomobject]@{} })
    }
    $bg = $background[0]
    if (-not $bg.PSObject.Properties["properties"]) {
        $bg | Add-Member -NotePropertyName properties -NotePropertyValue ([pscustomobject]@{})
    }
    $props = $bg.properties
    $props | Add-Member -Force -NotePropertyName transparency -NotePropertyValue ([pscustomobject]@{
            expr = [pscustomobject]@{ Literal = [pscustomobject]@{ Value = "0D" } }
        })
    $props | Add-Member -Force -NotePropertyName image -NotePropertyValue ([pscustomobject]@{
            image = [pscustomobject]@{
                name    = [pscustomobject]@{ expr = [pscustomobject]@{ Literal = [pscustomobject]@{ Value = "'$Name'" } } }
                url     = [pscustomobject]@{ expr = [pscustomobject]@{ ResourcePackageItem = [pscustomobject]@{
                                PackageName = "RegisteredResources"
                                PackageType = 1
                                ItemName    = $Name
                            }
                        }
                }
                scaling = [pscustomobject]@{ expr = [pscustomobject]@{ Literal = [pscustomobject]@{ Value = "'Fit'" } } }
            }
        })
    $objects | Add-Member -Force -NotePropertyName background -NotePropertyValue @($bg)
    Write-JsonFile $pageJsonPath $page

    # validate
    $null = Get-Content $pageJsonPath -Raw | ConvertFrom-Json
    $null = Get-Content $reportJsonPath -Raw | ConvertFrom-Json
}

# --- optional reload through the Desktop Bridge ---
$reloaded = $false
if ($Reload) {
    $statusText = (& powerbi-desktop status 2>$null) -join "`n"
    if (-not $statusText) { throw "powerbi-desktop status returned no output" }
    $status = $statusText | ConvertFrom-Json
    $instance = @($status.instances | Where-Object {
            $_.reportDir -and ((Resolve-FullPath $_.reportDir) -eq $ReportDir)
        })[0]
    if (-not $instance) { throw "No open Power BI Desktop report matches $ReportDir" }
    if ($instance.hasUnsavedChanges -and -not $Force) {
        throw "Report has unsaved changes. Save in Power BI Desktop (Ctrl+S) first, or pass -Force."
    }
    & powerbi-desktop reload | Out-Null
    $reloaded = $true
}

[pscustomobject]@{
    Page       = [string]$page.displayName
    PageId     = $PageId
    Width      = $W
    Height     = $H
    Cards      = $cards.Count
    Slicers    = $slicers.Count
    Png        = $pngPath
    Preview    = $previewPath
    Applied    = [bool]$Apply
    BackupDir  = $backupDir
    Reloaded   = $reloaded
} | Format-List

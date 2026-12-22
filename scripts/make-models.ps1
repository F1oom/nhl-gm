# Makes the players' models that are missing or out of date (they're generated, so they aren't in git).
#   powershell -File scripts/make-models.ps1
# scripts/blender/models.json has the version each model should be; .made.json beside the models has the one that's there
# (a model from before there were versions counts as 1). Each takes 10 to 40 seconds in Blender.
$ErrorActionPreference = "Stop"
$root = Split-Path -Parent $PSScriptRoot
$out = Join-Path $root "unity\Assets\Resources\Players"
$note = Join-Path $out ".made.json"
$want = Get-Content (Join-Path $PSScriptRoot "blender\models.json") -Raw | ConvertFrom-Json
$made = if (Test-Path $note) { Get-Content $note -Raw | ConvertFrom-Json } else { $null }
$todo = @()
foreach ($m in $want.PSObject.Properties) {
  $have = if (-not (Test-Path (Join-Path $out "$($m.Name).fbx"))) { 0 } elseif ($made -and $made.PSObject.Properties[$m.Name]) { $made.($m.Name) } else { 1 }
  if ($have -lt $m.Value) { $todo += [pscustomobject]@{ name = $m.Name; missing = $have -eq 0 } }
}
if (-not $todo) { Write-Host "Players' models: all up to date"; return }
$blender = @("C:\Program Files (x86)\Steam\steamapps\common\Blender\blender.exe") + @(Get-ChildItem "C:\Program Files\Blender Foundation\*\blender.exe" -ErrorAction SilentlyContinue | ForEach-Object { $_.FullName }) | Where-Object { Test-Path $_ } | Select-Object -First 1
foreach ($m in $todo) {
  $ok = $false
  if ($blender) {
    Write-Host "Making $($m.name) in Blender..."
    $env:ONLY = $m.name
    $log = Join-Path $env:TEMP "make-$($m.name).log"
    $p = Start-Process -FilePath $blender -ArgumentList @("-b", "-P", "`"$(Join-Path $PSScriptRoot 'blender\make_players.py')`"") -Wait -PassThru -NoNewWindow -RedirectStandardOutput $log -RedirectStandardError "$log.err"
    Remove-Item Env:\ONLY
    $ok = [bool](Select-String -Path $log -Pattern "^MADE $($m.name)" -Quiet)
    if (-not $ok) { Get-Content "$log.err" -Tail 8 | ForEach-Object { Write-Host "  $_" } }
  }
  if ($ok) { continue }
  $why = if ($blender) { "Blender couldn't make $($m.name); see $log" } else { "Blender isn't installed" }
  # an old model still works; without one there's nobody to draw
  if ($m.missing) { throw "$why (the model is missing)" } else { Write-Warning "$why; building with the old $($m.name)" }
}

# Builds the 3D match view (unity/) for the web and puts it where the app loads it (public/unity/).
#   powershell -File scripts/build-unity.ps1
# Uses the newest Unity 6 editor installed by Unity Hub. The log goes to unity/Logs/build.log.
$ErrorActionPreference = "Stop"
$root = Split-Path -Parent $PSScriptRoot
$project = Join-Path $root "unity"
$editor = Get-ChildItem "C:\Program Files\Unity\Hub\Editor\*\Editor\Unity.exe" | Sort-Object FullName -Descending | Select-Object -First 1
if (-not $editor) { throw "No Unity editor found under C:\Program Files\Unity\Hub\Editor" }
& (Join-Path $PSScriptRoot "make-models.ps1") # (the players' models aren't in git: make any that are missing or out of date)
$log = Join-Path $project "Logs\build.log"
New-Item -ItemType Directory -Force (Split-Path $log) | Out-Null
Write-Host "Building with $($editor.FullName)"
$p = Start-Process -FilePath $editor.FullName -ArgumentList @("-batchmode", "-nographics", "-quit", "-projectPath", "`"$project`"", "-buildTarget", "WebGL", "-executeMethod", "Nhl3D.BuildScript.WebGL", "-logFile", "`"$log`"") -Wait -PassThru -NoNewWindow
if ($p.ExitCode -ne 0) {
  Get-Content $log | Select-String -Pattern "error CS|Error|NHL3D BUILD" | Select-Object -Last 30 | ForEach-Object { $_.Line }
  throw "Unity build failed (exit $($p.ExitCode)); see $log"
}
$src = Join-Path $project "Builds\WebGL\Build"
$dst = Join-Path $root "public\unity\Build"
if (Test-Path $dst) { Remove-Item -Recurse -Force $dst }
New-Item -ItemType Directory -Force $dst | Out-Null
Copy-Item (Join-Path $src "*") $dst
# a manifest of the build's files, for the app's loader
$files = Get-ChildItem $dst | ForEach-Object { $_.Name }
$pick = { param($pat) ($files | Where-Object { $_ -like $pat } | Select-Object -First 1) }
$manifest = [ordered]@{
  loader = & $pick "*.loader.js"
  data = & $pick "*.data*"
  framework = & $pick "*.framework.js*"
  wasm = & $pick "*.wasm*"
  built = (Get-Date).ToString("o")
}
[System.IO.File]::WriteAllText((Join-Path $root "public\unity\build.json"), ($manifest | ConvertTo-Json)) # (no byte-order mark)
Get-Content $log | Select-String -Pattern "NHL3D BUILD" | ForEach-Object { $_.Line }
Write-Host "Copied to public/unity: $($files -join ', ')"

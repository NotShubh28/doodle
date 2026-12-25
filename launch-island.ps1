$ErrorActionPreference = "SilentlyContinue"
$projectDir = $PSScriptRoot
$electronExe = Join-Path $projectDir "node_modules\electron\dist\electron.exe"
$entryFile = Join-Path $projectDir "electron-island.cjs"

if (-not (Test-Path $electronExe)) {
  Write-Error "Electron not found at $electronExe. Run 'npm install' first."
  exit 1
}

Start-Process -FilePath $electronExe -ArgumentList "`"$entryFile`"" -WorkingDirectory $projectDir
Write-Host "Doodle Dynamic Island (Electron) launched."

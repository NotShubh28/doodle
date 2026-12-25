$ErrorActionPreference = "SilentlyContinue"
$projectDir = $PSScriptRoot

function Test-PortOpen {
  try {
    $client = New-Object System.Net.Sockets.TcpClient
    $iar = $client.BeginConnect("127.0.0.1", 3000, $null, $null)
    $wait = $iar.AsyncWaitHandle.WaitOne(200, $false)
    if ($wait -and $client.Connected) {
      $client.EndConnect($iar)
      $client.Close()
      return $true
    }
    $client.Close()
  } catch {}
  return $false
}

# Start Next.js server silently in the background if not already running
# Prefer production `npm run start` when built (uses ~80MB RAM vs ~500MB for `npm run dev`)
if (-not (Test-PortOpen)) {
  $hasBuild = Test-Path (Join-Path $projectDir ".next\BUILD_ID")
  $serverCmd = if ($hasBuild) { "npm run start" } else { "npm run dev" }
  Start-Process -FilePath "cmd.exe" `
    -ArgumentList "/c", "cd /d `"$projectDir`" && $serverCmd" `
    -WorkingDirectory $projectDir `
    -WindowStyle Hidden
}

# Launch only the floating Dynamic Island (no external browser popup)
$islandScript = Join-Path $projectDir "launch-island.ps1"
if (Test-Path $islandScript) {
  $islandRunning = Get-CimInstance Win32_Process -Filter "Name='electron.exe'" -ErrorAction SilentlyContinue |
    Where-Object { $_.CommandLine -like "*electron-island.cjs*" }
  if (-not $islandRunning) {
    & $islandScript
  }
}

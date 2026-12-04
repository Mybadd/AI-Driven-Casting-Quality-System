# Launch an already prepared local workspace. See README.md for first-time setup.
$ErrorActionPreference = 'Stop'
$project = $PSScriptRoot
$frontendDir = Join-Path $project 'frontend'
$pythonExe = Join-Path $project '.venv\Scripts\python.exe'
$viteEntry = 'node_modules/vite/bin/vite.js'
$apiUrl = 'http://127.0.0.1:8000/health'
$uiUrl = 'http://127.0.0.1:5173'

function Get-LocalResponse([string]$Url) {
    try { Invoke-WebRequest -Uri $Url -TimeoutSec 2 -UseBasicParsing -ErrorAction Stop }
    catch { return $null }
}

function Wait-LocalService([string]$Url, [System.Diagnostics.Process]$Process) {
    for ($attempt = 0; $attempt -lt 50; $attempt++) {
        if ($Process.HasExited) { throw "The service for $Url exited with code $($Process.ExitCode). Check the port and dependencies." }
        $response = Get-LocalResponse $Url
        if ($null -ne $response) { return $response }
        Start-Sleep -Milliseconds 300
    }
    throw "The service did not respond at $Url."
}

$started = @()
try {
    $api = Get-LocalResponse $apiUrl
    if ($null -eq $api) {
        if (-not (Test-Path -LiteralPath $pythonExe)) { throw 'Create .venv and install requirements.txt using the README first.' }
        $server = Start-Process -FilePath $pythonExe -WorkingDirectory $project -ArgumentList @('-m','uvicorn','backend.app.main:app','--host','127.0.0.1','--port','8000') -WindowStyle Hidden -PassThru
        $started += $server
        $api = Wait-LocalService $apiUrl $server
    }
    $status = $api.Content | ConvertFrom-Json
    if ($status.status -ne 'healthy' -or $null -eq $status.tabular_ready) { throw 'Port 8000 is occupied by another service.' }
    if (-not $status.tabular_ready) { Write-Output 'Batch scoring is unavailable. Run python -m src.prepare_showcase to enable it.' }
    $ui = Get-LocalResponse $uiUrl
    if ($null -eq $ui) {
        if (-not (Test-Path -LiteralPath (Join-Path $frontendDir $viteEntry))) { throw 'Install frontend dependencies with npm ci in frontend.' }
        $nodeExe = (Get-Command node.exe).Source
        $server = Start-Process -FilePath $nodeExe -WorkingDirectory $frontendDir -ArgumentList @($viteEntry,'--host','127.0.0.1','--port','5173','--strictPort') -WindowStyle Hidden -PassThru
        $started += $server
        $ui = Wait-LocalService $uiUrl $server
    }
    if ($ui.Content -notmatch '<title>CastingIQ') { throw 'Port 5173 is occupied by another application.' }
    Write-Output "CastingIQ is ready at $uiUrl"
    if ($started.Count) { Write-Output ("Started process IDs: " + ($started.Id -join ', ')) }
} catch {
    foreach ($process in $started) { if (-not $process.HasExited) { $process.Kill() } }
    throw
}

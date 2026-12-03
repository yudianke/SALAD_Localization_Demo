param([int]$Port = 8501, [switch]$Check, [switch]$NoBrowser)
$ErrorActionPreference = 'Stop'
$pythonPath = Join-Path $PSScriptRoot '.venv\Scripts\python.exe'
if (-not (Test-Path -LiteralPath $pythonPath)) {
    Write-Host 'Python environment missing. From the repository root, run:'
    Write-Host '  uv python install 3.12'
    Write-Host '  uv sync --locked --python 3.12 --extra netvlad --extra demo'
    exit 1
}
$launchArgs = @((Join-Path $PSScriptRoot 'scripts\start_website.py'), '--port', "$Port")
if ($Check) { $launchArgs += '--check' }
if ($NoBrowser) { $launchArgs += '--no-browser' }
& $pythonPath @launchArgs
exit $LASTEXITCODE

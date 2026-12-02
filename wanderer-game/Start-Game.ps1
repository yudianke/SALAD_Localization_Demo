$ErrorActionPreference = 'Stop'
Set-Location -LiteralPath $PSScriptRoot
$env:PORT = '4174'
Write-Host 'Wanderer Lost Street: http://127.0.0.1:4174'
Write-Host 'Keep this terminal open. Press Ctrl+C to stop the game server.'
node scripts/serve.mjs

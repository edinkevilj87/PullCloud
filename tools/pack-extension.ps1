# Builds PullCloud-chrome-extension.zip (upload this to the Chrome Web Store).
# Regenerates lib/data.js first, so the extension always ships the desktop app's current data.
# Usage:  powershell -NoProfile -File tools/pack-extension.ps1 [-Out <zip path>]
param([string]$Out)
$ErrorActionPreference = 'Stop'
$root = Split-Path $PSScriptRoot -Parent
& (Join-Path $PSScriptRoot 'gen-extension-data.ps1') | Out-Null

$src = Join-Path $root 'extension'
if (-not $Out) { $Out = Join-Path $root 'dist/PullCloud-chrome-extension.zip' }
New-Item -ItemType Directory -Force (Split-Path $Out) | Out-Null
if (Test-Path $Out) { Remove-Item $Out }

$manifest = Get-Content (Join-Path $src 'manifest.json') -Raw | ConvertFrom-Json
Add-Type -AssemblyName System.IO.Compression, System.IO.Compression.FileSystem
$zip = [IO.Compression.ZipFile]::Open($Out, 'Create')
try {
    Get-ChildItem $src -Recurse -File | Sort-Object FullName | ForEach-Object {
        $rel = $_.FullName.Substring($src.Length + 1) -replace '\\', '/'   # forward slashes – required by the Web Store
        [void][IO.Compression.ZipFileExtensions]::CreateEntryFromFile($zip, $_.FullName, $rel, 'Optimal')
    }
} finally { $zip.Dispose() }
"Packed $Out  (version $($manifest.version), $([math]::Round((Get-Item $Out).Length / 1KB)) KB)"

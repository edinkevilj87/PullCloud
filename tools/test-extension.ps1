# Runs the Chrome extension tests (extension-tests/test.html) in headless Chrome. Exit code 1 on failure.
# Usage:  powershell -NoProfile -File tools/test-extension.ps1
$ErrorActionPreference = 'Stop'
$root = Split-Path $PSScriptRoot -Parent
$chrome = @("$env:ProgramFiles\Google\Chrome\Application\chrome.exe", "${env:ProgramFiles(x86)}\Google\Chrome\Application\chrome.exe",
            "$env:LOCALAPPDATA\Google\Chrome\Application\chrome.exe") | Where-Object { Test-Path $_ } | Select-Object -First 1
if (-not $chrome) { throw 'Google Chrome not found' }

$page = Join-Path $root 'extension-tests/test.html'
$url = 'file:///' + ($page -replace '\\', '/' -replace ' ', '%20')
$userDir = Join-Path ([IO.Path]::GetTempPath()) ('pc_chrome_' + [guid]::NewGuid().ToString('N'))
$dom = Join-Path ([IO.Path]::GetTempPath()) 'pc_ext_test_dom.txt'
$chromeArgs = @('--headless=new', '--disable-gpu', '--no-first-run', '--no-default-browser-check', "--user-data-dir=$userDir",
          '--allow-file-access-from-files', '--virtual-time-budget=60000', '--dump-dom', $url)
$p = Start-Process $chrome -ArgumentList $chromeArgs -RedirectStandardOutput $dom -RedirectStandardError "$dom.err" -PassThru -Wait
Remove-Item $userDir -Recurse -Force -ErrorAction SilentlyContinue

$txt = Get-Content $dom -Raw -Encoding UTF8
if ($txt -notmatch '(?s)<pre id="out">(.*?)</pre>') { throw "No test output (chrome exit $($p.ExitCode))" }
$result = [System.Net.WebUtility]::HtmlDecode($Matches[1])
Write-Output $result
if ($result -notmatch 'DONE' -or $result -notmatch 'FAILED: 0\b') { exit 1 }
exit 0



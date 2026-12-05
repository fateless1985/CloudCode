# CloudCode Desktop OSS v1.0.0 - root-executable layout.
#
# Copies the Wails build output from build\bin\CloudCodeDesktopOSS.exe into
# the project root so launching the app resolves skills\, data\, frontend\,
# extension\, and build\bin\ helper binaries directly next to the executable.
# Run after `wails build`.

$ErrorActionPreference = "Stop"
$root = Split-Path -Parent $PSScriptRoot
$src = Join-Path $root "build\bin\CloudCodeDesktopOSS.exe"

if (-not (Test-Path $src)) {
    Write-Error "$src not found - run 'wails build' first"
    exit 1
}

$dst = Join-Path $root "CloudCodeDesktopOSS.exe"
Copy-Item -Force $src $dst
Write-Host "Copied $src -> $dst"
Write-Host "Launch from the project root: skills\, data\, frontend\, extension\, build\bin\ all resolve next to the executable."

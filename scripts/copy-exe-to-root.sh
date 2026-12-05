#!/usr/bin/env bash
# CloudCode Desktop OSS v1.0.0 — root-executable layout.
#
# Copies the Wails build output from build/bin/CloudCodeDesktopOSS(.exe)
# into the project root so launching the app resolves skills/, data/,
# frontend/, extension/, and build/bin/ helper binaries directly next to
# the executable. Run after `wails build`.
set -euo pipefail

cd "$(dirname "$0")/.."

EXT=""
if [[ "${OS:-}" == "Windows_NT" ]] || [[ "$(uname -s)" == MINGW* ]] || [[ "$(uname -s)" == MSYS* ]]; then
  EXT=".exe"
fi

SRC="build/bin/CloudCodeDesktopOSS${EXT}"
if [[ ! -f "$SRC" ]]; then
  echo "error: $SRC not found — run 'wails build' first" >&2
  exit 1
fi

cp -f "$SRC" "./CloudCodeDesktopOSS${EXT}"
echo "Copied $SRC -> ./CloudCodeDesktopOSS${EXT}"
echo "Launch from the project root: skills/, data/, frontend/, extension/, build/bin/ all resolve next to the executable."

#!/usr/bin/env bash
set -euo pipefail

ROOT="$(cd "$(dirname "$0")/.." && pwd)"
cd "$ROOT"

export COREPACK_ENABLE_DOWNLOAD_PROMPT=0

if [ ! -d "$ROOT/node_modules" ]; then
  npm install --no-package-lock --no-audit --no-fund
fi

npm run build
npm link --force --no-audit --no-fund

PREFIX="$(npm prefix -g)"
BIN_PATH="$PREFIX/bin/yoinks"
if [ ! -x "$BIN_PATH" ] && [ -x "$PREFIX/yoinks" ]; then
  BIN_PATH="$PREFIX/yoinks"
fi

EXPECTED_VERSION="$(node -p "require('./package.json').version")"
INSTALLED_VERSION="$("$BIN_PATH" --version)"

if [ "$INSTALLED_VERSION" != "$EXPECTED_VERSION" ]; then
  echo "Expected yoinks $EXPECTED_VERSION at $BIN_PATH, got $INSTALLED_VERSION" >&2
  exit 1
fi

echo "Installed yoinks $INSTALLED_VERSION -> $BIN_PATH"

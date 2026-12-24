#!/bin/sh
# Builds the server binary with the commit and build time that google_version reports.
# usage: ./build.sh [output-path]
set -eu
cd "$(dirname "$0")"
out="${1:-mcp-google}"
info=src/build_info.blood
commit=$(git rev-parse --short HEAD 2>/dev/null || echo unknown)
built=$(date -u +%Y-%m-%dT%H:%M:%S.000Z)
cp "$info" "$info.orig"
trap 'mv "$info.orig" "$info"' EXIT
sed -e "s/^pub const COMMIT: str = .*/pub const COMMIT: str = \"$commit\"/" \
    -e "s/^pub const BUILD_DATE: str = .*/pub const BUILD_DATE: str = \"$built\"/" "$info.orig" > "$info"
blood build mcpg.main -o "$out"

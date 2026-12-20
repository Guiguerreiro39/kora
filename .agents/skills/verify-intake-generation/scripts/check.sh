#!/usr/bin/env bash
set -euo pipefail

SKILL_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
SPEC_FILE="$SKILL_DIR/model/IntakeGeneration.tla"
CFG_FILE="$SKILL_DIR/model/IntakeGeneration.cfg"

while [[ $# -gt 0 ]]; do
  case "$1" in
    --config)
      CFG_FILE="$2"
      shift 2
      ;;
    *)
      echo "Usage: $0 [--config FILE]" >&2
      exit 2
      ;;
  esac
done

TLC_TOOL='http:tla2tools[url=https://github.com/tlaplus/tlaplus/releases/download/v1.7.4/tla2tools.jar,checksum=sha256:936a262061c914694dfd669a543be24573c45d5aa0ff20a8b96b23d01e050e88]@1.7.4'
JAVA_TOOL='java@temurin-25'

if [[ -n "${TLA2TOOLS:-}" ]]; then
  TLC_JAR="$TLA2TOOLS"
  JAVA_BIN="${JAVA:-java}"
else
  if ! command -v mise >/dev/null 2>&1; then
    echo "Error: mise is not installed. Install mise (e.g. 'brew install mise') or set TLA2TOOLS and JAVA." >&2
    exit 2
  fi
  TLC_DIR="$(mise where "$TLC_TOOL" 2>/dev/null || true)"
  JAVA_BIN="${JAVA:-$(mise which java --tool "$JAVA_TOOL" 2>/dev/null || true)}"
  if [[ -z "$TLC_DIR" || -z "$JAVA_BIN" ]]; then
    mise install "$JAVA_TOOL" "$TLC_TOOL"
    TLC_DIR="$(mise where "$TLC_TOOL")"
    JAVA_BIN="${JAVA:-$(mise which java --tool "$JAVA_TOOL")}"
  fi
  TLC_JAR="$TLC_DIR/tla2tools.jar"
fi

WORKDIR="$(mktemp -d)"
trap 'rm -rf "$WORKDIR"' EXIT

cp "$SPEC_FILE" "$WORKDIR/IntakeGeneration.tla"
cp "$CFG_FILE" "$WORKDIR/IntakeGeneration.cfg"

"$JAVA_BIN" -XX:+UseParallelGC -cp "$TLC_JAR" tlc2.TLC \
  -workers 1 \
  -fp 0 \
  -metadir "$WORKDIR/states" \
  -config "$WORKDIR/IntakeGeneration.cfg" \
  "$WORKDIR/IntakeGeneration.tla"

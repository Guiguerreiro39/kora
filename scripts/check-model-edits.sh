#!/usr/bin/env bash
set -euo pipefail

blocked=()
for raw_path in "$@"; do
  rel="${raw_path#./}"
  case "$rel" in
    tools/flow-studio/tests/*|*/node_modules/*|node_modules/*)
      continue
      ;;
    *.tla.ts|*.machine.ts|*.view.mjs|*.tla|*/model/*.cfg|.agents/hooks.json|.agents/hooks/guard-models.mjs|scripts/check-model-edits.sh|lefthook.yml)
      blocked+=("$rel")
      ;;
  esac
done

if [ "${#blocked[@]}" -eq 0 ]; then
  exit 0
fi

if [ "${ALLOW_MODEL_EDIT:-0}" = "1" ]; then
  exit 0
fi

echo "" >&2
echo "ERROR: Protected formal model file(s) staged for commit:" >&2
for f in "${blocked[@]}"; do
  echo "  - $f" >&2
done
echo "" >&2
echo "Formal model files are human-gated. Ask the user for explicit approval, then commit with: ALLOW_MODEL_EDIT=1 git commit ..." >&2
echo "" >&2
exit 1

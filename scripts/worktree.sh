#!/usr/bin/env bash
set -euo pipefail

SCRIPT_DIR="$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")" && pwd)"
REPO_ROOT="$(cd -- "${SCRIPT_DIR}/.." && pwd)"
WORKTREES_DIR="${REPO_ROOT}/.worktrees"

usage() {
  cat <<'EOF' >&2
Usage:
  scripts/worktree.sh add <branch> [base] [slug]   Create a worktree under .worktrees/<slug> and symlink node_modules
  scripts/worktree.sh detach <slug> [base]         Create a detached worktree (for /interrogate) and symlink node_modules
  scripts/worktree.sh rm <slug>...                 Force-remove one or more worktrees under .worktrees/<slug>
EOF
  exit 2
}

link_node_modules() {
  local target_dir="$1"
  for pkg in api web e2e tools/flow-studio; do
    if [[ -d "${REPO_ROOT}/${pkg}/node_modules" && -d "${target_dir}/${pkg}" && ! -e "${target_dir}/${pkg}/node_modules" ]]; then
      ln -s "${REPO_ROOT}/${pkg}/node_modules" "${target_dir}/${pkg}/node_modules"
    fi
  done
}

slug_from_branch() {
  printf '%s' "$1" | tr '/ ' '--' | tr -cd 'A-Za-z0-9._-'
}

cmd="${1:-}"
shift || true

case "$cmd" in
  add)
    branch="${1:-}"
    base="${2:-HEAD}"
    slug="${3:-$(slug_from_branch "$branch")}"
    [[ -n "$branch" && -n "$slug" ]] || usage
    target="${WORKTREES_DIR}/${slug}"
    mkdir -p "$WORKTREES_DIR"
    git -C "$REPO_ROOT" worktree add -b "$branch" "$target" "$base"
    link_node_modules "$target"
    echo "$target"
    ;;
  detach)
    slug="${1:-}"
    base="${2:-HEAD}"
    [[ -n "$slug" ]] || usage
    target="${WORKTREES_DIR}/${slug}"
    mkdir -p "$WORKTREES_DIR"
    git -C "$REPO_ROOT" worktree add --detach "$target" "$base"
    link_node_modules "$target"
    echo "$target"
    ;;
  rm)
    [[ $# -ge 1 ]] || usage
    for slug in "$@"; do
      git -C "$REPO_ROOT" worktree remove --force "${WORKTREES_DIR}/${slug}"
    done
    ;;
  *)
    usage
    ;;
esac

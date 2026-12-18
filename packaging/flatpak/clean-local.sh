#!/usr/bin/env bash
set -euo pipefail

SCRIPT_DIR="$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")" && pwd)"
REPO_ROOT="$(cd -- "$SCRIPT_DIR/../.." && pwd)"

APP_ID="com.codedead.deadhash"
BUILD_DIR="${FLATPAK_BUILD_DIR:-$REPO_ROOT/builddir}"
STATE_DIR="${FLATPAK_STATE_DIR:-$REPO_ROOT/.flatpak-builder}"
REPO_DIR="${FLATPAK_REPO_DIR:-$REPO_ROOT/repo}"
CARGO_SOURCES="$SCRIPT_DIR/cargo-sources.json"
NODE_SOURCES="$SCRIPT_DIR/node-sources.json"

KEEP_SOURCES=0
UNINSTALL_APP=0
DELETE_DATA=0
INSTALL_SCOPE="--user"
DRY_RUN=0

usage() {
  cat <<EOF
Usage: $(basename "$0") [OPTIONS]

Remove local Flatpak build artifacts, flatpak-builder cache/state files,
the local OSTree repository, and generated offline source manifests so you
can start fresh.

Options:
  --keep-sources  Keep cargo-sources.json and node-sources.json
  --uninstall     Also uninstall $APP_ID and remove its local origin remote
  --delete-data   Pass --delete-data to flatpak uninstall (requires --uninstall)
  --user          Use user Flatpak installation for --uninstall (default)
  --system        Use system Flatpak installation for --uninstall
  -n, --dry-run   Show what would be removed without deleting anything
  -h, --help      Show this help message

Environment variables:
  FLATPAK_BUILD_DIR  Build directory to remove (default: <repo>/builddir)
  FLATPAK_STATE_DIR  flatpak-builder state/cache directory (default: <repo>/.flatpak-builder)
  FLATPAK_REPO_DIR   Local OSTree repo directory (default: <repo>/repo)
EOF
}

while (($# > 0)); do
  case "$1" in
    --keep-sources)
      KEEP_SOURCES=1
      shift
      ;;
    --uninstall)
      UNINSTALL_APP=1
      shift
      ;;
    --delete-data)
      DELETE_DATA=1
      shift
      ;;
    --user)
      INSTALL_SCOPE="--user"
      shift
      ;;
    --system)
      INSTALL_SCOPE="--system"
      shift
      ;;
    -n | --dry-run)
      DRY_RUN=1
      shift
      ;;
    -h | --help)
      usage
      exit 0
      ;;
    *)
      echo "Error: unknown option: $1" >&2
      usage >&2
      exit 1
      ;;
  esac
done

if ((DELETE_DATA)) && ((!UNINSTALL_APP)); then
  echo "Error: --delete-data requires --uninstall." >&2
  exit 1
fi

require_cmd() {
  if ! command -v "$1" >/dev/null 2>&1; then
    echo "Error: required command '$1' was not found in PATH." >&2
    exit 1
  fi
}

if ((UNINSTALL_APP)); then
  require_cmd flatpak
fi

RESOLVED_REPO_ROOT="$(realpath -m -- "$REPO_ROOT")"
RESOLVED_HOME="${HOME:+$(realpath -m -- "$HOME")}"

safe_remove_dir() {
  local target="$1"
  if [[ -z "$target" ]]; then
    echo "Error: refusing to remove an empty path." >&2
    exit 1
  fi

  if [[ ! -e "$target" && ! -L "$target" ]]; then
    echo "Already absent: $target"
    return 0
  fi

  local resolved
  resolved="$(realpath -m -- "$target")"
  if [[ "$resolved" == "/" || "$resolved" == "$RESOLVED_REPO_ROOT" || (-n "$RESOLVED_HOME" && "$resolved" == "$RESOLVED_HOME") ]]; then
    echo "Error: refusing to remove protected path: $resolved" >&2
    exit 1
  fi

  if ((DRY_RUN)); then
    echo "[dry-run] Would remove directory: $target"
  else
    rm -rf -- "$target"
    echo "Removed directory: $target"
  fi
}

safe_remove_file() {
  local target="$1"
  if [[ ! -e "$target" && ! -L "$target" ]]; then
    echo "Already absent: $target"
    return 0
  fi

  if ((DRY_RUN)); then
    echo "[dry-run] Would remove file: $target"
  else
    rm -f -- "$target"
    echo "Removed file: $target"
  fi
}

safe_remove_dir "$BUILD_DIR"
safe_remove_dir "$STATE_DIR"
safe_remove_dir "$REPO_DIR"

if ((!KEEP_SOURCES)); then
  safe_remove_file "$CARGO_SOURCES"
  safe_remove_file "$NODE_SOURCES"
fi

if ((UNINSTALL_APP)); then
  if flatpak info "$INSTALL_SCOPE" "$APP_ID" >/dev/null 2>&1; then
    UNINSTALL_ARGS=("$INSTALL_SCOPE" -y)
    if ((DELETE_DATA)); then
      UNINSTALL_ARGS+=(--delete-data)
    fi

    if ((DRY_RUN)); then
      echo "[dry-run] Would run: flatpak uninstall ${UNINSTALL_ARGS[*]} $APP_ID"
    else
      flatpak uninstall "${UNINSTALL_ARGS[@]}" "$APP_ID"
      echo "Uninstalled $APP_ID ($INSTALL_SCOPE)"
    fi
  else
    echo "App not installed ($INSTALL_SCOPE): $APP_ID"
  fi

  for remote in "${APP_ID}-origin" "deadhash-origin"; do
    if flatpak remotes "$INSTALL_SCOPE" --columns=name 2>/dev/null | grep -Fxq "$remote"; then
      if ((DRY_RUN)); then
        echo "[dry-run] Would remove Flatpak remote ($INSTALL_SCOPE): $remote"
      else
        flatpak remote-delete "$INSTALL_SCOPE" --force "$remote"
        echo "Removed Flatpak remote ($INSTALL_SCOPE): $remote"
      fi
    fi
  done
fi

echo "Done."

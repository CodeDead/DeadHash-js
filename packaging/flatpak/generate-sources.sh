#!/usr/bin/env bash
set -euo pipefail

SCRIPT_DIR="$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")" && pwd)"
REPO_ROOT="$(cd -- "$SCRIPT_DIR/../.." && pwd)"

CARGO_LOCK="$REPO_ROOT/src-tauri/Cargo.lock"
YARN_LOCK="$REPO_ROOT/yarn.lock"
CARGO_OUT="$SCRIPT_DIR/cargo-sources.json"
NODE_OUT="$SCRIPT_DIR/node-sources.json"

PYTHON="${PYTHON:-python3}"
TOOLS_REPO="${FLATPAK_BUILDER_TOOLS_REPO:-https://github.com/flatpak/flatpak-builder-tools.git}"
TOOLS_REF="${FLATPAK_BUILDER_TOOLS_REF:-master}"
TOOLS_DIR_OVERRIDE="${FLATPAK_BUILDER_TOOLS_DIR:-}"

GENERATE_CARGO=1
GENERATE_NODE=1

usage() {
  cat <<EOF
Usage: $(basename "$0") [OPTIONS]

Regenerate Flatpak offline source manifests (cargo-sources.json and
node-sources.json) from src-tauri/Cargo.lock and yarn.lock using
flatpak/flatpak-builder-tools.

Options:
  --cargo-only   Regenerate only cargo-sources.json
  --node-only    Regenerate only node-sources.json
  -h, --help     Show this help message

Environment variables:
  PYTHON                      Python interpreter to use (default: python3)
  FLATPAK_BUILDER_TOOLS_REPO  Git URL for flatpak-builder-tools
  FLATPAK_BUILDER_TOOLS_REF   Git branch, tag, or commit (default: master)
  FLATPAK_BUILDER_TOOLS_DIR   Use an existing local clone instead of cloning
EOF
}

while (($# > 0)); do
  case "$1" in
    --cargo-only)
      GENERATE_CARGO=1
      GENERATE_NODE=0
      shift
      ;;
    --node-only)
      GENERATE_CARGO=0
      GENERATE_NODE=1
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

require_cmd() {
  if ! command -v "$1" >/dev/null 2>&1; then
    echo "Error: required command '$1' was not found in PATH." >&2
    exit 1
  fi
}

require_cmd "$PYTHON"
if [[ -z "$TOOLS_DIR_OVERRIDE" ]]; then
  require_cmd git
fi

if ((GENERATE_CARGO)) && [[ ! -f "$CARGO_LOCK" ]]; then
  echo "Error: Cargo.lock not found at $CARGO_LOCK" >&2
  exit 1
fi

if ((GENERATE_NODE)) && [[ ! -f "$YARN_LOCK" ]]; then
  echo "Error: yarn.lock not found at $YARN_LOCK" >&2
  exit 1
fi

WORK_DIR="$(mktemp -d "${TMPDIR:-/tmp}/deadhash-flatpak-sources.XXXXXX")"
cleanup() {
  rm -rf "$WORK_DIR"
}
trap cleanup EXIT

if [[ -n "$TOOLS_DIR_OVERRIDE" ]]; then
  TOOLS_DIR="$TOOLS_DIR_OVERRIDE"
  if [[ ! -d "$TOOLS_DIR" ]]; then
    echo "Error: FLATPAK_BUILDER_TOOLS_DIR does not exist: $TOOLS_DIR" >&2
    exit 1
  fi
else
  TOOLS_DIR="$WORK_DIR/flatpak-builder-tools"
  echo "Fetching flatpak-builder-tools ($TOOLS_REF)..."
  git init --quiet "$TOOLS_DIR"
  git -C "$TOOLS_DIR" remote add origin "$TOOLS_REPO"
  git -C "$TOOLS_DIR" fetch --quiet --depth=1 origin "$TOOLS_REF"
  git -C "$TOOLS_DIR" checkout --quiet FETCH_HEAD
fi

VENV_DIR="$WORK_DIR/venv"
echo "Setting up temporary Python virtual environment..."
"$PYTHON" -m venv "$VENV_DIR"

PIP_PKGS=()
if ((GENERATE_NODE)); then
  PIP_PKGS+=("$TOOLS_DIR/node")
fi
if ((GENERATE_CARGO)); then
  PIP_PKGS+=("aiohttp>=3.9.5,<4.0.0" "tomlkit>=0.13.3,<1.0" "PyYAML>=6.0.2,<7.0.0")
fi

"$VENV_DIR/bin/pip" install --quiet --disable-pip-version-check "${PIP_PKGS[@]}"

if ((GENERATE_CARGO)); then
  echo "Generating cargo-sources.json from src-tauri/Cargo.lock..."
  CARGO_TMP="$WORK_DIR/cargo-sources.json"
  "$VENV_DIR/bin/python" "$TOOLS_DIR/cargo/flatpak-cargo-generator.py" \
    "$CARGO_LOCK" \
    -o "$CARGO_TMP"
  mv "$CARGO_TMP" "$CARGO_OUT"
  echo "Wrote $CARGO_OUT"
fi

if ((GENERATE_NODE)); then
  echo "Generating node-sources.json from yarn.lock..."
  NODE_TMP="$WORK_DIR/node-sources.json"
  "$VENV_DIR/bin/flatpak-node-generator" \
    yarn \
    "$YARN_LOCK" \
    -o "$NODE_TMP"
  mv "$NODE_TMP" "$NODE_OUT"
  echo "Wrote $NODE_OUT"
fi

echo "Done."

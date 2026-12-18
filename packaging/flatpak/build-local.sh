#!/usr/bin/env bash
set -euo pipefail

SCRIPT_DIR="$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")" && pwd)"
REPO_ROOT="$(cd -- "$SCRIPT_DIR/../.." && pwd)"

APP_ID="com.codedead.deadhash"
MANIFEST_PATH="$SCRIPT_DIR/${APP_ID}.yml"
GENERATE_SOURCES_SCRIPT="$SCRIPT_DIR/generate-sources.sh"
CLEAN_LOCAL_SCRIPT="$SCRIPT_DIR/clean-local.sh"

CARGO_LOCK="$REPO_ROOT/src-tauri/Cargo.lock"
YARN_LOCK="$REPO_ROOT/yarn.lock"
CARGO_SOURCES="$SCRIPT_DIR/cargo-sources.json"
NODE_SOURCES="$SCRIPT_DIR/node-sources.json"

BUILD_DIR="${FLATPAK_BUILD_DIR:-$REPO_ROOT/builddir}"
STATE_DIR="${FLATPAK_STATE_DIR:-$REPO_ROOT/.flatpak-builder}"
REPO_DIR="${FLATPAK_REPO_DIR:-$REPO_ROOT/repo}"
DEPS_REMOTE="${FLATPAK_DEPS_REMOTE:-flathub}"
FLATHUB_REPO_URL="https://dl.flathub.org/repo/flathub.flatpakrepo"

INSTALL_SCOPE="--user"
DO_INSTALL=1
RUN_AFTER_INSTALL=0
REGENERATE_SOURCES=0
SKIP_SOURCES=0
FROM_MANIFEST=0
INSTALL_DEPS=1
DISABLE_CACHE=0
CLEAN_FIRST=0

usage() {
  cat <<EOF
Usage: $(basename "$0") [OPTIONS]

Build and install the DeadHash Flatpak locally from the current working tree
using packaging/flatpak/com.codedead.deadhash.yml.

Missing or stale offline source manifests (cargo-sources.json and
node-sources.json) are automatically generated via generate-sources.sh.

Options:
  --user                  Install to the user Flatpak installation (default)
  --system                Install to the system-wide Flatpak installation
  --no-install            Build and export to repo/ without installing
  --run                   Launch $APP_ID after installation
  --regenerate-sources    Force regeneration of cargo-sources.json and node-sources.json
  --skip-sources          Do not run generate-sources.sh (fail if sources are missing)
  --from-manifest         Build the untouched com.codedead.deadhash.yml (upstream git commit)
  --no-install-deps       Skip --install-deps-from (offline builds when SDKs are installed)
  --deps-remote <name>    Remote to install runtime/SDK dependencies from (default: flathub)
  --disable-cache         Pass --disable-cache to flatpak-builder
  --clean                 Clean builddir/, repo/, and .flatpak-builder/ before building
  -h, --help              Show this help message

Environment variables:
  FLATPAK_BUILD_DIR    Build directory (default: <repo>/builddir)
  FLATPAK_STATE_DIR    flatpak-builder state/cache directory (default: <repo>/.flatpak-builder)
  FLATPAK_REPO_DIR     Local OSTree repo directory (default: <repo>/repo)
  FLATPAK_DEPS_REMOTE  Default remote for --install-deps-from (default: flathub)
EOF
}

while (($# > 0)); do
  case "$1" in
    --user)
      INSTALL_SCOPE="--user"
      shift
      ;;
    --system)
      INSTALL_SCOPE="--system"
      shift
      ;;
    --no-install)
      DO_INSTALL=0
      shift
      ;;
    --run)
      RUN_AFTER_INSTALL=1
      shift
      ;;
    --regenerate-sources)
      REGENERATE_SOURCES=1
      shift
      ;;
    --skip-sources)
      SKIP_SOURCES=1
      shift
      ;;
    --from-manifest)
      FROM_MANIFEST=1
      shift
      ;;
    --no-install-deps)
      INSTALL_DEPS=0
      shift
      ;;
    --deps-remote)
      if (($# < 2)) || [[ -z "$2" ]]; then
        echo "Error: --deps-remote requires a remote name." >&2
        exit 1
      fi
      DEPS_REMOTE="$2"
      shift 2
      ;;
    --deps-remote=*)
      DEPS_REMOTE="${1#*=}"
      if [[ -z "$DEPS_REMOTE" ]]; then
        echo "Error: --deps-remote requires a non-empty remote name." >&2
        exit 1
      fi
      shift
      ;;
    --disable-cache)
      DISABLE_CACHE=1
      shift
      ;;
    --clean)
      CLEAN_FIRST=1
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

if ((RUN_AFTER_INSTALL)) && ((!DO_INSTALL)); then
  echo "Error: --run cannot be combined with --no-install." >&2
  exit 1
fi

if ((REGENERATE_SOURCES)) && ((SKIP_SOURCES)); then
  echo "Error: --regenerate-sources cannot be combined with --skip-sources." >&2
  exit 1
fi

require_cmd() {
  if ! command -v "$1" >/dev/null 2>&1; then
    echo "Error: required command '$1' was not found in PATH." >&2
    exit 1
  fi
}

require_cmd flatpak
require_cmd flatpak-builder
if ((!FROM_MANIFEST)); then
  require_cmd awk
  require_cmd tar
fi

if [[ ! -f "$MANIFEST_PATH" ]]; then
  echo "Error: Flatpak manifest not found at $MANIFEST_PATH" >&2
  exit 1
fi

if ((CLEAN_FIRST)); then
  if [[ ! -x "$CLEAN_LOCAL_SCRIPT" ]]; then
    echo "Error: cleanup script not found or not executable at $CLEAN_LOCAL_SCRIPT" >&2
    exit 1
  fi
  echo "Cleaning local Flatpak build artifacts..."
  FLATPAK_BUILD_DIR="$BUILD_DIR" \
    FLATPAK_STATE_DIR="$STATE_DIR" \
    FLATPAK_REPO_DIR="$REPO_DIR" \
    "$CLEAN_LOCAL_SCRIPT" --keep-sources
fi

if ((SKIP_SOURCES)); then
  if [[ ! -f "$CARGO_SOURCES" || ! -f "$NODE_SOURCES" ]]; then
    echo "Error: offline source manifests are missing in $SCRIPT_DIR." >&2
    echo "Run $GENERATE_SOURCES_SCRIPT or re-run without --skip-sources." >&2
    exit 1
  fi
else
  NEED_CARGO=0
  NEED_NODE=0

  if ((REGENERATE_SOURCES)); then
    NEED_CARGO=1
    NEED_NODE=1
  elif ((FROM_MANIFEST)); then
    [[ ! -f "$CARGO_SOURCES" ]] && NEED_CARGO=1
    [[ ! -f "$NODE_SOURCES" ]] && NEED_NODE=1
  else
    [[ ! -f "$CARGO_SOURCES" || "$CARGO_LOCK" -nt "$CARGO_SOURCES" ]] && NEED_CARGO=1
    [[ ! -f "$NODE_SOURCES" || "$YARN_LOCK" -nt "$NODE_SOURCES" ]] && NEED_NODE=1
  fi

  if ((NEED_CARGO || NEED_NODE)); then
    if [[ ! -x "$GENERATE_SOURCES_SCRIPT" ]]; then
      echo "Error: source generator not found or not executable at $GENERATE_SOURCES_SCRIPT" >&2
      exit 1
    fi

    if ((NEED_CARGO && NEED_NODE)); then
      echo "Generating cargo-sources.json and node-sources.json..."
      "$GENERATE_SOURCES_SCRIPT"
    elif ((NEED_CARGO)); then
      echo "Generating cargo-sources.json..."
      "$GENERATE_SOURCES_SCRIPT" --cargo-only
    else
      echo "Generating node-sources.json..."
      "$GENERATE_SOURCES_SCRIPT" --node-only
    fi
  else
    echo "Using existing up-to-date offline source manifests."
  fi
fi

WORK_DIR=""
cleanup() {
  if [[ -n "$WORK_DIR" && -d "$WORK_DIR" ]]; then
    rm -rf -- "$WORK_DIR"
  fi
}
trap cleanup EXIT

if ((FROM_MANIFEST)); then
  BUILD_MANIFEST="$MANIFEST_PATH"
  echo "Building directly from manifest: $BUILD_MANIFEST"
else
  WORK_DIR="$(mktemp -d "${TMPDIR:-/tmp}/deadhash-flatpak-build.XXXXXX")"
  STAGE_DIR="$WORK_DIR/src"
  BUILD_MANIFEST="$WORK_DIR/${APP_ID}.yml"
  mkdir -p "$STAGE_DIR"

  echo "Staging local working tree into $STAGE_DIR..."
  if command -v git >/dev/null 2>&1 && git -C "$REPO_ROOT" rev-parse --is-inside-work-tree >/dev/null 2>&1; then
    FILE_LIST="$WORK_DIR/files.lst"
    : >"$FILE_LIST"
    while IFS= read -r -d '' rel_path; do
      if [[ -e "$REPO_ROOT/$rel_path" || -L "$REPO_ROOT/$rel_path" ]]; then
        printf '%s\0' "$rel_path" >>"$FILE_LIST"
      fi
    done < <(git -C "$REPO_ROOT" ls-files -z --cached --others --exclude-standard)

    if [[ ! -s "$FILE_LIST" ]]; then
      echo "Error: no source files found to stage from $REPO_ROOT" >&2
      exit 1
    fi

    tar -C "$REPO_ROOT" --null -T "$FILE_LIST" -cf - | tar -C "$STAGE_DIR" -xf -
  else
    tar -C "$REPO_ROOT" \
      --exclude=.git \
      --exclude=node_modules \
      --exclude=dist \
      --exclude=build \
      --exclude=coverage \
      --exclude=src-tauri/target \
      --exclude=.yarn/cache \
      --exclude=.yarn/unplugged \
      --exclude=.yarn/install-state.gz \
      --exclude=.flatpak-builder \
      --exclude=builddir \
      --exclude=repo \
      --exclude=packaging/flatpak/cargo-sources.json \
      --exclude=packaging/flatpak/node-sources.json \
      -cf - . | tar -C "$STAGE_DIR" -xf -
  fi

  if ! awk '
    BEGIN {
      in_git_source = 0
      git_indent = 0
      replaced = 0
    }
    {
      if (in_git_source) {
        match($0, /^[[:space:]]*/)
        indent = RLENGTH
        if ($0 ~ /^[[:space:]]*$/ || (indent > git_indent && $0 !~ /^[[:space:]]*-([[:space:]]|$)/)) {
          next
        }
        in_git_source = 0
      }
      if (!replaced && $0 ~ /^[[:space:]]*-[[:space:]]+type:[[:space:]]*git[[:space:]]*$/) {
        match($0, /^[[:space:]]*/)
        git_indent = RLENGTH
        prefix = substr($0, 1, git_indent)
        print prefix "- type: dir"
        print prefix "  path: src"
        in_git_source = 1
        replaced = 1
        next
      }
      print
    }
    END {
      if (!replaced) {
        exit 42
      }
    }
  ' "$MANIFEST_PATH" >"$BUILD_MANIFEST"; then
    echo "Error: failed to rewrite git source in $MANIFEST_PATH for local build." >&2
    exit 1
  fi

  ln -s "$CARGO_SOURCES" "$WORK_DIR/cargo-sources.json"
  ln -s "$NODE_SOURCES" "$WORK_DIR/node-sources.json"
fi

if ((INSTALL_DEPS)) && [[ "$INSTALL_SCOPE" == "--user" ]] && [[ "$DEPS_REMOTE" == "flathub" ]]; then
  if ! flatpak remotes --user --columns=name 2>/dev/null | grep -Fxq "flathub"; then
    echo "Adding Flathub user remote..."
    flatpak remote-add --user --if-not-exists flathub "$FLATHUB_REPO_URL"
  fi
fi

BUILDER_ARGS=(
  --force-clean
  --assumeyes
  --state-dir="$STATE_DIR"
  --repo="$REPO_DIR"
  "$INSTALL_SCOPE"
)

if ((INSTALL_DEPS)); then
  BUILDER_ARGS+=(--install-deps-from="$DEPS_REMOTE")
fi

if ((DISABLE_CACHE)); then
  BUILDER_ARGS+=(--disable-cache)
fi

if ((DO_INSTALL)); then
  BUILDER_ARGS+=(--install)
fi

echo "Building Flatpak ($APP_ID)..."
flatpak-builder "${BUILDER_ARGS[@]}" "$BUILD_DIR" "$BUILD_MANIFEST"

if ((DO_INSTALL)); then
  echo "Installed $APP_ID ($INSTALL_SCOPE)."
  if ((RUN_AFTER_INSTALL)); then
    echo "Launching $APP_ID..."
    exec flatpak run "$INSTALL_SCOPE" "$APP_ID"
  else
    echo "Run with: flatpak run $INSTALL_SCOPE $APP_ID"
  fi
else
  echo "Build exported to local repo: $REPO_DIR"
fi

# Flatpak Packaging

This directory contains the Flathub manifest and helper scripts for building, installing, and cleaning local DeadHash Flatpak builds.

## Files

- `com.codedead.deadhash.yml` – Flathub Flatpak manifest
- `build-local.sh` – Build and install the Flatpak locally from the current working tree
- `clean-local.sh` – Remove local Flatpak build caches, build directories, and generated offline sources
- `generate-sources.sh` – Regenerate offline `cargo-sources.json` and `node-sources.json` manifests from `src-tauri/Cargo.lock` and `yarn.lock`

## Prerequisites

- `flatpak`
- `flatpak-builder`
- `python3` and `git` (for regenerating offline Cargo/Yarn source manifests)

## Building and Installing Locally

Run `build-local.sh` from the repository root:

```bash
./packaging/flatpak/build-local.sh
```

By default, the script:

1. Automatically generates or refreshes `cargo-sources.json` and `node-sources.json` via `generate-sources.sh` when missing or older than `src-tauri/Cargo.lock` / `yarn.lock`.
2. Stages a clean snapshot of your local working tree (respecting `.gitignore`, including uncommitted changes) and rewrites a temporary copy of `com.codedead.deadhash.yml` to build from it.
3. Ensures the `flathub` `--user` remote exists and lets `flatpak-builder` install the required GNOME SDK and Rust/Node extensions if missing.
4. Builds DeadHash, exports it to `<repo>/repo`, and installs `com.codedead.deadhash` in the `--user` Flatpak scope.

Launch the installed application with:

```bash
flatpak run --user com.codedead.deadhash
```

### Common Build Options

```bash
# Build, install, and launch immediately
./packaging/flatpak/build-local.sh --run

# Clear builddir/, repo/, and .flatpak-builder/ before building
./packaging/flatpak/build-local.sh --clean

# Force regeneration of cargo-sources.json and node-sources.json
./packaging/flatpak/build-local.sh --regenerate-sources

# Build offline when sources and SDKs are already present
./packaging/flatpak/build-local.sh --skip-sources --no-install-deps

# Build and export to repo/ without installing
./packaging/flatpak/build-local.sh --no-install

# Install system-wide instead of --user
./packaging/flatpak/build-local.sh --system

# Build the untouched com.codedead.deadhash.yml manifest (pinned upstream git commit)
./packaging/flatpak/build-local.sh --from-manifest

# View all flags and environment variables
./packaging/flatpak/build-local.sh --help
```

## Cleaning Up Local Build Files

Run `clean-local.sh` from the repository root to start fresh:

```bash
./packaging/flatpak/clean-local.sh
```

By default, this removes:

- `<repo>/builddir`
- `<repo>/.flatpak-builder` (local `flatpak-builder` cache and build state)
- `<repo>/repo` (local OSTree export repository)
- `packaging/flatpak/cargo-sources.json`
- `packaging/flatpak/node-sources.json`

The installed Flatpak application is kept unless `--uninstall` is passed.

### Common Cleanup Options

```bash
# Preview what would be removed without deleting anything
./packaging/flatpak/clean-local.sh --dry-run

# Keep cargo-sources.json and node-sources.json
./packaging/flatpak/clean-local.sh --keep-sources

# Also uninstall com.codedead.deadhash and remove its local origin remote
./packaging/flatpak/clean-local.sh --uninstall

# Uninstall and remove application user data as well
./packaging/flatpak/clean-local.sh --uninstall --delete-data

# View all flags and environment variables
./packaging/flatpak/clean-local.sh --help
```

## Environment Variables

Both `build-local.sh` and `clean-local.sh` honor the following optional overrides:

- `FLATPAK_BUILD_DIR` – Build directory (default: `<repo>/builddir`)
- `FLATPAK_STATE_DIR` – `flatpak-builder` state/cache directory (default: `<repo>/.flatpak-builder`)
- `FLATPAK_REPO_DIR` – Local OSTree repo directory (default: `<repo>/repo`)
- `FLATPAK_DEPS_REMOTE` – Default remote for `--install-deps-from` in `build-local.sh` (default: `flathub`)

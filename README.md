![DeadHash](docs/screenshots/text.png)

# DeadHash

![GitHub package.json version](https://img.shields.io/github/package-json/v/CodeDead/DeadHash-js)
![GitHub](https://img.shields.io/github/license/CodeDead/DeadHash-js)
![GitHub all releases](https://img.shields.io/github/downloads/CodeDead/DeadHash-js/total)

<a href="https://flathub.org/apps/com.codedead.deadhash"><img height="50" alt="Get it on Flathub" src="https://flathub.org/api/badge?svg&amp;locale=en"/></a>

DeadHash is a free and open-source desktop utility to calculate file and text hashes and checksums. The following calculations are supported:

- SHA-224
- SHA-256
- SHA-384
- SHA-512
- SHA3-256
- SHA3-512
- BLAKE2b-512
- BLAKE2s-256
- BLAKE3
- MD4
- MD5
- SHA-1
- RIPEMD-160
- CRC1
- CRC8
- CRC16
- CRC24
- CRC32
- XXH32
- XXH3-64
- XXH3-128

Built with [Tauri v2](https://v2.tauri.app/) (Rust `1.100.1`), [Vite](https://vite.dev/), [React](https://react.dev/), and [Mantine](https://mantine.dev/).

## Features

- Parallel multi-core native streaming hashing in Rust with pipelined I/O (including slice-by-16 CRC8/CRC16/CRC24, hardware-accelerated SHA-1/SHA-2, and SIMD-accelerated BLAKE3, CRC32, XXH3-64, and XXH3-128), overall and per-file completed-bytes progress bars, mid-calculation cancellation for single files, batches, and text, and post-calculation size/speed stats
- Multi-file batch hashing table with recursive folder selection and drag-and-drop expansion, sticky file column and header, filename disambiguation, search/status filtering, sorting, automatic duplicate-file detection (matching size and hash set), and cancellable row-level retry/removal
- Case-insensitive hash comparison (normalizing optional `0x` prefixes and whitespace/colon separators) with match/mismatch banners, live hash-length hints, recalculate hints, and disabled-algorithm warnings
- Quick algorithm presets, per-group toggles, inline algorithm popover selector, and background calculation indicators in the navigation sidebar
- One-click VirusTotal lookup for calculated file hashes (using SHA-256, SHA-1, or MD5)
- Native file and folder pickers, window drag-and-drop (disabled in sandboxed Flatpak builds), one-click Copy all, uppercase/lowercase hash output toggle, and atomic single-file and multi-file CSV/JSON/HTML/TXT export
- Automatic system Light/Dark theme detection with manual override
- Persistent navigation sidebar, optional page headers, and configurable header shortcuts for theme switching and language selection
- Localized in 11 languages (Deutsch, English, Español, Français, Italiano, 日本語, Nederlands, Português, Русский, Türkçe, Українська)
- Bundled local help documentation

## Documentation

User documentation is included in the repository and bundled with the application:

- [Help Documentation (PDF)](docs/help.pdf)
- [Help Documentation (ODF)](docs/help.odt)

## Prerequisites

- [Node.js](https://nodejs.org/) 24+
- [Yarn](https://yarnpkg.com/) 4 (managed via `.yarnrc.yml`)
- [Rust](https://www.rust-lang.org/) `1.100.1` (pinned via `rust-toolchain.toml`)
- [Tauri v2 system prerequisites](https://v2.tauri.app/start/prerequisites/) for your platform

## Development

Install dependencies using Yarn:

```shell
yarn install
```

Start the desktop application in development mode:

```shell
yarn tauri:dev
```

## Building

Build the production frontend and optimized native desktop bundle:

```shell
yarn tauri:build
```

Desktop bundle targets are configured per OS in `src-tauri/`:

- **Windows** (`tauri.windows.conf.json`): `nsis`, `msi`
- **macOS** (`tauri.macos.conf.json`): `dmg`, `app`
- **Linux** (`tauri.linux.conf.json`): `appimage`, `deb`, `rpm`
- **Linux Flatpak** (`packaging/flatpak/com.codedead.deadhash.yml`): built with `--no-default-features --features flatpak,tauri/custom-protocol` and installed via `Makefile` (regenerate offline Cargo/Yarn manifests with `packaging/flatpak/generate-sources.sh`)

## Releasing

To create a GitHub release, update the version in `package.json`, `src-tauri/tauri.conf.json`, and `src-tauri/Cargo.toml`, then push a `v*` tag:

```shell
# Stable release
git tag v3.0.0 && git push origin v3.0.0

# Pre-release (any tag containing a hyphen is automatically marked as a pre-release)
git tag v3.0.0-beta.1 && git push origin v3.0.0-beta.1
```

You can also trigger the **Release** workflow manually via GitHub Actions (`workflow_dispatch`) and toggle the **Pre-release** checkbox. All releases are created as drafts so you can verify assets before publishing.

> **Note:** Because Windows MSI (WiX) installers only accept numeric versions (`major.minor.patch[.build]`), the release workflow automatically derives `bundle.windows.wix.version` (for example, `3.0.0-beta.1` → `3.0.0.1`) during Windows pre-release builds. If building a pre-release MSI locally on Windows, pass `--config '{"bundle":{"windows":{"wix":{"version":"3.0.0.1"}}}}'` or `--bundles nsis`.

## Code Quality

```shell
yarn lint
yarn format:check
yarn test
cargo fmt --manifest-path src-tauri/Cargo.toml --all -- --check
cargo clippy --manifest-path src-tauri/Cargo.toml --all-targets -- -D warnings -D dead_code
cargo clippy --manifest-path src-tauri/Cargo.toml --all-targets --no-default-features --features flatpak -- -D warnings -D dead_code
cargo test --manifest-path src-tauri/Cargo.toml
```

## AI Disclosure

AI tools may be used in this project to assist with translations, code refactoring and generating commit messages. All changes are reviewed and verified before being committed.

## About

This project is maintained by CodeDead. You can find more about us using the following links:

- [Website](https://codedead.com)
- [Bluesky](https://bsky.app/profile/codedead.com)
- [Facebook](https://facebook.com/deadlinecodedead)
- [Reddit](https://reddit.com/r/CodeDead)

Copyright © 2026 CodeDead

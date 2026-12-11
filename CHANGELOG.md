# Changelog

All notable changes to **GemLatch AI Studio Bridge** are documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/).

## [Unreleased]

### Added
- Official Chinese localization and live `EN` / `中文` language toggle in `gemlatch-aistudio.user.js` (`v0.2.5`), defaulting automatically to Chinese on Chinese browsers.
- `rust-toolchain.toml`, `SECURITY.md`, `CONTRIBUTING.md`, `CHANGELOG.md`, Dependabot config, and Issue/PR templates.
- Pre-publish verification gate and automatic GitHub Release notes in `.github/workflows/release.yml`, plus graceful `Cargo.lock` detection (`--locked` enforced automatically once `Cargo.lock` is committed).
- Built-in local script copy page (`npm run dev` -> `http://localhost:3000`) highlighting copy-paste installation to avoid Tampermonkey single-file import issues.

### Changed
- Upgraded GitHub Actions workflows to Node 24-compatible action versions (`checkout@v7`, `upload-artifact@v7`, `download-artifact@v8`, `attest-build-provenance@v4`, `action-gh-release@v3`).
- Cleaned repository of legacy Gemini Web / ngrok / Chrome CDP artifacts and rewrote `README.md` with both a quick-start guide and developer documentation.

### Fixed
- Live Google AI Studio `Tools -> Function calling` card detection (`v0.2.2`–`v0.2.4`): Send-button-anchored scanning, Shadow DOM & deep ancestor traversal, Material Symbol ligature handling (`functionworkspace_snapshotdownload`), tightened generating-state check, and automatic turn-counter reset.
- Prevented Chinese panel action buttons from wrapping mid-word and fixed escaped Windows path display on the local preview page.

## [0.6.7] - 2026-12-11

### Fixed
- Accept and echo varying request origins in authenticated LAN bridge mode, supporting iOS userscript managers while retaining private-peer, Host, and Bearer checks.

## [0.6.6] - 2026-12-11

### Fixed
- Include a safe bridge-policy reason code in 403 responses and display it in the userscript, without logging or returning request headers, client addresses, or credentials.
- Accept opaque `Origin: null` from iOS userscript-manager requests when the authenticated LAN bridge is enabled.

## [0.6.5] - 2026-12-11

## [0.6.4] - 2026-12-11

### Added
- Opt-in private LAN gateway access for trusted same-network mobile clients, with private-IP/Host checks, authenticated bridge requests, and private-network preflight support; loopback-only behavior remains the default.
- The MCP endpoint and administrative endpoints remain loopback-only when LAN bridge access is enabled.
- Mobile-adapted userscript interface and iOS userscript-manager request support.
- Windows launcher LAN toggle and automatic port fallback (3006 to 3008, then the next available port), with the active desktop/mobile connection URL displayed.

## [0.6.3] - 2026-12-11

### Added
- Windows launcher port status, cleanup, custom port selection, and port-conflict recovery commands.

### Fixed
- `git_diff` now returns a concise error outside Git repositories instead of dumping `git diff --no-index` help.
- `rollback_last` now gives revalidation guidance appropriate to the workspace and recorded verification history.

## [0.6.2] - 2026-12-11

### Fixed
- Windows launcher safely trims quotes from workspace paths without breaking cmd.exe line continuation.

## [0.6.1] - 2026-12-10

### Added
- Local Rust MCP & HTTP Bridge Gateway (`gemlatch`) with `/bridge/health`, `/bridge/tools`, `/bridge/tools/declarations`, `/bridge/tools/call`, `/bridge/workspace`, `/bridge/tasks`, and `/bridge/abort`.
- Security hardening: loopback-only binding, forwarding-header rejection, `Origin` enforcement, constant-time 256-bit Bearer `secret.key`, sandboxed workspace access, redaction, snapshots, and cancellation.
- GitHub Release pipeline for Windows (`x86_64`) and Linux (`x86_64-musl` static) with `SHA256SUMS.txt` and build provenance attestation.

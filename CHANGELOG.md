# Changelog

All notable changes to **GemLatch AI Studio Bridge** are documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/).

## [Unreleased]

### Added
- Windows launcher (`scripts/start-aistudio.bat`) now displays real-time port status, supports one-key port cleanup (`k` / `kill [port]`), custom port switching (`p [port]`), and automatic port-conflict kill-and-launch prompts.
- Official Chinese localization and live `EN` / `中文` language toggle in `gemlatch-aistudio.user.js` (`v0.2.5`), defaulting automatically to Chinese on Chinese browsers.
- `rust-toolchain.toml`, `SECURITY.md`, `CONTRIBUTING.md`, `CHANGELOG.md`, Dependabot config, and Issue/PR templates.
- Pre-publish verification gate and automatic GitHub Release notes in `.github/workflows/release.yml`, plus graceful `Cargo.lock` detection (`--locked` enforced automatically once `Cargo.lock` is committed).
- Built-in local script copy page (`npm run dev` -> `http://localhost:3000`) highlighting copy-paste installation to avoid Tampermonkey single-file import issues.

### Changed
- Upgraded GitHub Actions workflows to Node 24-compatible action versions (`checkout@v7`, `upload-artifact@v7`, `download-artifact@v8`, `attest-build-provenance@v4`, `action-gh-release@v3`).
- Cleaned repository of legacy Gemini Web / ngrok / Chrome CDP artifacts and rewrote `README.md` with both a quick-start guide and developer documentation.

### Fixed
- `git_diff` now checks `git rev-parse --is-inside-work-tree` before invoking `git diff`, returning a concise `[ERROR] not a git repository` in non-Git folders instead of dumping 130+ lines of `--no-index` usage help.
- `rollback_last` now tailors its revalidation hint based on prior check/verification history and whether `Cargo.toml` exists, avoiding misleading `cargo_check` prompts in non-Rust workspaces.
- Live Google AI Studio `Tools -> Function calling` card detection (`v0.2.2`–`v0.2.4`): Send-button-anchored scanning, Shadow DOM & deep ancestor traversal, Material Symbol ligature handling (`functionworkspace_snapshotdownload`), tightened generating-state check, and automatic turn-counter reset.
- Prevented Chinese panel action buttons from wrapping mid-word and fixed escaped Windows path display on the local preview page.

## [0.6.2] - 2026-12-11

### Fixed
- Windows launcher safely trims quotes from workspace paths without breaking cmd.exe line continuation.

## [0.6.1] - 2026-12-10

### Added
- Local Rust MCP & HTTP Bridge Gateway (`gemlatch`) with `/bridge/health`, `/bridge/tools`, `/bridge/tools/declarations`, `/bridge/tools/call`, `/bridge/workspace`, `/bridge/tasks`, and `/bridge/abort`.
- Security hardening: loopback-only binding, forwarding-header rejection, `Origin` enforcement, constant-time 256-bit Bearer `secret.key`, sandboxed workspace access, redaction, snapshots, and cancellation.
- GitHub Release pipeline for Windows (`x86_64`) and Linux (`x86_64-musl` static) with `SHA256SUMS.txt` and build provenance attestation.

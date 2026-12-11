# Contributing to GemLatch AI Studio Bridge

Thanks for your interest in contributing! This repository contains two tightly paired components:

- **Rust MCP / Bridge Gateway (`src/`, `Cargo.toml`)** — local HTTP/MCP server (`gemlatch`)
- **AI Studio Userscript (`gemlatch-aistudio.user.js`)** — Tampermonkey bridge with bilingual (`中文` / `EN`) UI and local preview server (`scripts/preview-server.mjs`)

## Prerequisites

- **Rust**: Stable toolchain (`rust-version = "1.96"`, edition 2024; `rust-toolchain.toml` installs `rustfmt` and `clippy`)
- **Node.js**: `>= 20` (zero npm dependencies required for userscript linting, tests, and preview server)
- **Browser**: Chrome / Edge / Brave with Tampermonkey for live AI Studio testing

## Local Verification Commands

Before opening a Pull Request, run the same checks that CI runs:

```bash
# Rust formatting, lint, and tests
cargo fmt --all -- --check
cargo clippy --workspace --all-targets -- -D warnings
cargo test

# Userscript syntax checks and unit tests
npm run lint
npm run build
```

To inspect or copy the userscript locally via the built-in preview page:

```bash
npm run dev
# Open http://localhost:3000
```

## Security & Code Rules

- Keep `/bridge/*` restricted to loopback hosts, valid `Origin: https://aistudio.google.com`, and constant-time Bearer auth.
- Never introduce `innerHTML`, `outerHTML`, `insertAdjacentHTML`, `eval`, or `new Function` in `gemlatch-aistudio.user.js`.
- Keep Chinese (`I18N.zh`) and English (`I18N.en`) translation keys in 100% parity (enforced by `tests/aistudio_bridge_test.js`).
- Never commit `secret.key`, `.runtime/`, local screenshots, or workspace logs.

## Release Maintainer Checklist

Before tagging a formal release (`git tag vX.Y.Z && git push origin vX.Y.Z`):

1. Generate and commit `Cargo.lock` (`cargo generate-lockfile`) so CI and release builds run in strict `--locked` mode.
2. Update `CHANGELOG.md` and bump versions in `Cargo.toml` / `gemlatch-aistudio.user.js` if applicable.
3. Verify `ci.yml` is green on `main`.
4. Push the `v*` tag to trigger `.github/workflows/release.yml` (cross-platform archives, `SHA256SUMS.txt`, provenance attestation, and GitHub Release notes).

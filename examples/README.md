# Allowlist Examples

The repository root [`allowlist.toml`](../allowlist.toml) is the default
read-only Rust-focused configuration. These files are opt-in templates; keep
the selected allowlist outside the workspace passed to `--root`.

| File | Purpose |
|---|---|
| [`allowlist.writable.toml`](allowlist.writable.toml) | Opt-in writable Rust and Git presets. Commands still require approval and are not covered by snapshot rollback. |
| [`allowlist.python.toml`](allowlist.python.toml) | Python presets for Ruff, mypy, pytest, and read-only Git operations. |
| [`allowlist.node.toml`](allowlist.node.toml) | Node.js/TypeScript presets for tsc, ESLint, Vitest, npm test, and read-only Git operations. |
| [`allowlist.go.toml`](allowlist.go.toml) | Go presets for go vet, go test, and read-only Git operations. |

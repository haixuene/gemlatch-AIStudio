## Summary
- What changed and why?

## Verification
- [ ] `cargo fmt --all -- --check` (if Rust files changed)
- [ ] `cargo clippy --workspace --all-targets -- -D warnings` (if Rust files changed)
- [ ] `cargo test` (if Rust files changed)
- [ ] `npm run lint` and `npm run build`
- [ ] Verified in Google AI Studio (`https://aistudio.google.com`) if userscript DOM/UI changed

## Security Checklist
- [ ] No `secret.key` or credentials committed
- [ ] No `innerHTML` / `outerHTML` / `insertAdjacentHTML` / `eval` added to `gemlatch-aistudio.user.js`
- [ ] Loopback-only & `Origin` restrictions preserved

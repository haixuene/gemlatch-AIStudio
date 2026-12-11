# Security Policy

## Supported Versions

Security fixes are applied to the latest release on the `main` branch:

| Component | Supported Version |
| --- | --- |
| GemLatch Gateway (`gemlatch`) | `0.6.x` |
| AI Studio Userscript (`gemlatch-aistudio.user.js`) | `0.2.x` |

## Security Model

GemLatch is designed as a **local-only** bridge between Google AI Studio (`https://aistudio.google.com`) and a single user's workspace:

- **Loopback-only binding**: Binds to `127.0.0.1` only, rejects non-loopback `Host` headers and proxy forwarding headers (`X-Forwarded-*`, `Forwarded`, `CF-Connecting-IP`).
- **Strict Origin allowlist**: `/bridge/*` endpoints only accept requests from `https://aistudio.google.com`.
- **Constant-time Bearer auth**: Uses a 256-bit random `secret.key` (43-char URL-safe base64) generated locally and excluded from Git.
- **Safe by default**: Shell execution (`--enable-shell-exec`) and delegation (`--enable-delegate`) are disabled unless explicitly opted in.
- **Workspace sandboxing**: Paths are canonicalized inside `--root`, protected control files cannot be read/modified, and write/exec actions trigger human approval in the userscript by default.
- **No unsafe DOM execution**: `gemlatch-aistudio.user.js` avoids `innerHTML`, `outerHTML`, `insertAdjacentHTML`, and `eval`.

> **Never commit `secret.key` or paste it into GitHub Issues, PRs, or screenshots.** If you suspect a key leak, delete `secret.key` and restart `gemlatch` to rotate it immediately.

## Reporting a Vulnerability

Please do **not** report security vulnerabilities through public GitHub Issues.

1. Use **GitHub Security Advisories** (**Security -> Advisories -> Report a vulnerability**) on this repository if enabled.
2. Include the affected version, reproduction steps, impact assessment, and any suggested mitigation.
3. Avoid attaching real `secret.key` values or private workspace contents—use sanitized logs or the userscript's **Copy DOM Debug** output instead.

We aim to acknowledge reports within 72 hours and coordinate a fix and disclosure timeline.

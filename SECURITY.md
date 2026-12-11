# Security Policy

## Supported Versions

Security fixes are applied to the latest release on the `main` branch:

| Component | Supported Version |
| --- | --- |
| GemLatch Gateway (`gemlatch`) | `0.6.x` |
| AI Studio Userscript (`gemlatch-aistudio.user.js`) | `0.2.x` |

## Security Model

GemLatch is designed as a **local-first** bridge between Google AI Studio (`https://aistudio.google.com`) and a single user's workspace:

- **Loopback-only by default (opt-in `--allow-lan`)**: By default, GemLatch binds strictly to `127.0.0.1` and rejects non-loopback peers and `Host` headers. When explicitly launched with `--allow-lan` for same-Wi-Fi mobile usage, only authenticated `/bridge/*` requests from RFC1918 (`10/8`, `172.16/12`, `192.168/16`) or IPv6 ULA (`fc00::/7`) private addresses are permitted; public IPs, link-local metadata ranges (`169.254.0.0/16`), proxy forwarding headers (`X-Forwarded-*`, `Forwarded`, `CF-Connecting-IP`), and non-private `Host` headers are still rejected. Administrative endpoints (`/health`, `/local/*`, `/abort`) always remain strictly loopback-only.
- **Strict Origin allowlist**: `/bridge/*` endpoints only accept requests from `https://aistudio.google.com` (or requests without an `Origin` header such as userscript XHR / CLI).
- **Constant-time Bearer auth**: Uses a 256-bit random `secret.key` (43-char URL-safe base64) generated locally and excluded from Git. Note that LAN HTTP traffic is unencrypted on Wi-Fi, so only enable `--allow-lan` on trusted private networks.
- **Safe by default**: LAN mode (`--allow-lan`), shell execution (`--enable-shell-exec`), and delegation (`--enable-delegate`) are disabled unless explicitly opted in.
- **Workspace sandboxing**: Paths are canonicalized inside `--root`, protected control files cannot be read/modified, and write/exec actions trigger human approval in the userscript by default.
- **No unsafe DOM execution**: `gemlatch-aistudio.user.js` avoids `innerHTML`, `outerHTML`, `insertAdjacentHTML`, and `eval`, and restricts gateway URLs to `http://` loopback, RFC1918 LAN IPv4, or single-label `.local` hosts.

> **Never commit `secret.key` or paste it into GitHub Issues, PRs, or screenshots.** If you suspect a key leak, delete `secret.key` and restart `gemlatch` to rotate it immediately.

## Reporting a Vulnerability

Please do **not** report security vulnerabilities through public GitHub Issues.

1. Use **GitHub Security Advisories** (**Security -> Advisories -> Report a vulnerability**) on this repository if enabled.
2. Include the affected version, reproduction steps, impact assessment, and any suggested mitigation.
3. Avoid attaching real `secret.key` values or private workspace contents—use sanitized logs or the userscript's **Copy DOM Debug** output instead.

We aim to acknowledge reports within 72 hours and coordinate a fix and disclosure timeline.

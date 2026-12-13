---
status: active
read-when: Questioning why a foundational choice was made, or recording one.
related: [log.md, ../rules/register/README.md]
updated: 2026-11-18
---

# Decisions

One ADR per foundational either/or choice, `NNNN-short-name.md`: the decision, why, and what we don't do. A changed
decision rewrites its ADR in place. Each is listed here, one line with its status. Day-to-day decisions are in `log.md`.

- [0002](0002-extension-never-touches-cw-credentials.md) — the browser extension never holds a ConnectWise credential or replays its private protocol. Accepted.
- [0004](0004-monorepo-with-artifacts-only-public-surface.md) — one private monorepo; only CI-built artifacts are public. Accepted.
- [0006](0006-web-app-stack-vite-react-express.md) — Vite + React SPA, Express API, pnpm + turbo, JWT cookie auth, nginx + compose. Accepted.
- [0007](0007-web-app-design-system.md) — Triton's palette, CAST's own token names, `ui/` primitives, light now and dark ready. Accepted.

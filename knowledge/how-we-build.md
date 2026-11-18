---
status: active
read-when: Before writing, testing or releasing any code: the stack, the commands, where code lives and which paths are shared.
related: [design-rules.md, naming-lexicon.md, decisions/0006-web-app-stack-vite-react-express.md, areas/cast-web-app-deployment.md]
updated: 2026-11-18
---

# How we build

CAST is a pnpm + turbo TypeScript monorepo (`pnpm@11.9.0`, Node 22 or later); the reasons for the stack are in `decisions/0006-web-app-stack-vite-react-express.md`.
Code follows the shared building standard (`F-BLD`); this file holds only what is CAST's own.

## Commands

| Task | Command |
|---|---|
| Install | `pnpm install` (`better-sqlite3` and `esbuild` build native code, so a C++ toolchain is needed) |
| Run the web app and API for development | `pnpm dev` (Vite on 5173 proxies `/api` to the API on 3001) |
| Typecheck, build, test | `pnpm typecheck`, `pnpm build`, `pnpm test` (turbo runs each package's script) |
| Repack the browser extension | `scripts/pack-extension.sh` (`.crx`, update manifest, rules JSON) |
| Deploy to `trt-cast-01` | `scripts/deploy.sh`, run on the host as `tritonadmin`; `scripts/cast-autoupdate.sh` follows the latest GA tag. Details: `areas/cast-web-app-deployment.md` |
| Back up and restore the host | `scripts/backup.sh`, `scripts/restore.sh` |

The API reads its settings from `components/api/.env` (copy `.env.example`); integration credentials are entered in the app and stored encrypted, never in `.env`.
The version and build are in `build-info.json`; the release gateway numbers each release.

## Where code lives

| Path | What |
|---|---|
| `components/web/` | The web app: `src/ui/` primitives, `src/styles/` tokens, `src/pages/` screens |
| `components/api/src/` | The API: auth, routes, store (SQLite), jobs, vessels, health, pdf, connectwise, integrations |
| `components/browser-extension/` | The extension: popup, injected UI, ConnectWise page rules in `src/` |
| `packages/config-schema/` | The Zod config contract shared by the web app (author) and the extension (consumer) |
| `components/deploy-agent/`, `components/deploy-monitor/` | The redeploy sidecars behind System Health's buttons |
| `docker-compose.yml`, `components/*/Dockerfile`, `components/web/nginx.conf`, `scripts/` | Build, deploy, backup, TLS and the systemd units |

## Shared hotspots

A change to one of these touches every area, so make it small and announce it on the topic: `packages/config-schema/` (the contract between web app and extension),
`components/web/src/styles/tokens.css`, the SQLite schema in `components/api/src/store/`, `build-info.json`, `pnpm-lock.yaml`, the router and `knowledge/`.

## Specialist agents

Besides the shared agents, CAST has its own in `.claude/agents/`: `api` (back end, data, sign-in), `integrations` (ConnectWise, aisstream, TrackingMore), `finance` (costs and pricing proposals; the owner decides every price),
`security-reviewer` (a read-only gate at MAJOR and MINOR version bumps and when the owner asks) and `ux-designer` (a browser-driven UI review on request).

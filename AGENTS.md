# CAST

The foundation, the rules that always apply, and where to read next. Read this first, then the files below that your work touches. This file is a router, so it stays small: the always-true essentials plus an index of the on-demand docs in `docs/`; read an individual file only when a task needs it.

---

## What CAST is

**CAST** — **C**onnectWise **A**ugmentation **S**uite for **T**riton — is an internal Triton Technical toolset that extends and customizes the appearance, behavior, and capabilities of the ConnectWise platform — initially PSA, with other ConnectWise products likely to follow — to better align it with Triton's own workflows. It combines a browser extension that reshapes the ConnectWise UI per role/department with scheduled backend jobs that pull external data and push it into the ConnectWise instance via API.

---

## North Star — the vision that must permeate everything

> **Customize and extend ConnectWise so that it allows for greater functionality for Triton than is natively provided.**

One private monorepo, three components developed together — see `docs/decisions/0004-monorepo-with-artifacts-only-public-surface.md`:

- **CAST** (browser extension) — reshapes what users see and click. No ConnectWise credentials, ever. Source lives at `components/browser-extension/`. **Committed browser scope: Chrome + Edge** (nearly-shared Chromium build); Firefox (`INIT-0010`) and Shift (`INIT-0011`, opportunistic only) are deferred. Nothing here is ever published as source — only CI-generated build artifacts (`.crx`, update manifest, rules JSON) reach an unlisted public host, since Chrome/Edge's auto-update mechanism requires an unauthenticated-fetchable URL for those specifically, not a public repo. See `INIT-0001`.
- **CAST web app** — centralized, web-based configuration UI for the extension above, replacing its planning-phase manual "export JSON, commit to repo" workflow. Always developed in lockstep with the extension (shared config schema). Not yet designed — see `INIT-0008`.
- **Scheduled data-sync services** — reach into ConnectWise via its real, credentialed API. Not yet designed — see `INIT-0002`.

Design laws carried over from the first component's completed design phase (full detail: `docs/architecture/browser-extension.md`, `docs/decisions/0002-*.md`):

- Never store ConnectWise API credentials or secrets in client-side or publicly-hosted code. Credentials live server-side only, encrypted.
- Prefer ConnectWise's own supported extension points (Hosted APIs, real trusted-input UI flows) over reverse-engineering internal/private protocols — the latter breaks silently on every platform upgrade.
- Standardize per role/department rather than leaving customization to individual users — consistency is the product.
- Automated actions never bypass a platform's own destructive-action confirmations, and never act on an ambiguous/unconfirmed UI target.

<!-- TODO: these design laws were drafted from the browser extension's design record. Revisit once the scheduled-sync component's own constraints are known — they may add laws of their own (e.g. data-retention, rate-limiting). -->

**Guiding heuristic (apply to every decision):** *Does this give Triton capability ConnectWise doesn't natively provide, without storing credentials insecurely or fighting the platform's own trusted-action model?*

<!-- TODO: proposed default, inferred from the security/credentials constraints emphasized throughout the extension's design record. Confirm or refine once more of the roadmap (scheduled sync, other CW products) is real. -->

---

## Always-on essentials

- **Naming:** never hardcode user-facing strings arbitrarily; use canonical keys from the naming lexicon, listed in the index below.
- **Credentials:** ConnectWise API credentials and other secrets live server-side only, encrypted, in the web app's own settings; never in the extension, the repo or a public host (`docs/decisions/0002-extension-never-touches-cw-credentials.md`).
- **Stability:** HELM replaces CAST once CAST's functions are folded into it; keep CAST stable and ask Matt before opening a large new CAST feature (`docs/decisions/log.md`, D-01).

---

## Index: read on demand (not all of it each session)

Every rules file has one line here, with when to read it. `rules/` is this project's pinned copy of the project base (the owner's
standard for every product, cited by its `F-` ids), written by a tool and never edited by hand; its index is `rules/README.md`.
The project's own rules are in `docs/rules/`.

### The project base

- `rules/building.md`: Deciding to add, change or remove anything; writing, changing or reviewing any code, script, test or config; before calling work done; or running git.
- `rules/design.md`: Before designing, building or reviewing any screen, component or style in any product, adding or changing a design token, or a token lint or token build failure.
- `rules/documentation.md`: Writing, moving or reviewing any documentation, rule, decision record or AGENTS.md in a product, or a docs lint failure.
- `rules/releases.md`: Landing a change, cutting a release, deciding a version bump, writing a changelog entry or release notes, or a release check failure.
- `rules/speed.md`: Building or changing anything a person waits on (a screen, a route, a command, a job, a check, a deploy, a migration); adding a check or a gate; deleting files from a script or job; or fixing something slow, stuck or repeatedly broken.

### The project's rules

- `docs/rules/api.md`: Building or changing anything under components/api/: auth, routes, config, store, vessel sync.
- `docs/rules/design-rules.md`: Writing or reviewing ANY CAST web UI — a screen, a component, or a style: the tokens, the `ui/` primitives and the rules for adding either.
- `docs/rules/develop-and-deploy.md`: Setting up a machine to work on CAST, running it, running its checks, cutting a release, deploying, or running a production procedure.
- `docs/rules/how-we-build.md`: Before writing, testing or releasing any code: the stack, the commands, where code lives and which paths are shared.
- `docs/rules/naming-lexicon.md`: Naming anything in code, database, API, or UI.
- `docs/rules/web.md`: Building or changing anything under components/web/: pages, UI primitives, styles, sign-in screen.

### Everything else

**Architecture** (`docs/architecture/`)

- [browser-extension.md](docs/architecture/browser-extension.md) — full design/decision record for the **CAST browser extension** (role/department UI standardization, pod detection, config distribution, deployment, multi-browser scope). READ WHEN: working on that extension, or making a decision that touches it even from this repo (e.g. shared config hosting, naming).
- [extension-telemetry-and-identity.md](docs/architecture/extension-telemetry-and-identity.md) — the extension's update-freshness banner, device/user identity mechanism, and the CAST web app's check-in catalog. READ WHEN: touching update-staleness detection, identity reporting, or the check-in catalog.
- [cast-web-app-status.md](docs/architecture/cast-web-app-status.md) — what the web app and the extension do today, page by page. READ WHEN: asking what is built, what is live, or which pages exist.
- [cast-web-app-auth.md](docs/architecture/cast-web-app-auth.md) — AD LDAPS and local break-glass sign-in, the JWT cookie, the recovery path. READ WHEN: touching sign-in, sessions, roles or break-glass recovery.
- [cast-web-app-mockup.md](docs/architecture/cast-web-app-mockup.md) — the **CAST web app's** first mockup: information architecture, AD + local-account login design, visual identity. READ WHEN: working on the CAST web app's UI/IA, login screen, or Vessel Location Updating page.
- [cast-web-app-vm-provisioning.md](docs/architecture/cast-web-app-vm-provisioning.md) — the CAST web app's deploy host `trt-cast-01`: identity/sizing, network (static `10.20.30.231`), Tailscale access, Docker stack. READ WHEN: deploying to, accessing, or changing the network/host of the web app VM.
- [cast-web-app-deployment.md](docs/architecture/cast-web-app-deployment.md) — Docker/compose topology, TLS-terminating nginx, **acme-dns DNS-01 TLS** (LC's method), and the **GA-only auto-update** timer. READ WHEN: deploying CAST or changing container/nginx/TLS/update config.
- [connectwise-api-integration.md](docs/architecture/connectwise-api-integration.md) — the **ConnectWise PSA REST API** integration pattern (auth header, base URL, custom-field read via `customFieldConditions`, write via JSON-Patch), mirroring LogisticsCoordinator's live integration. READ WHEN: building/changing CAST's credentialed CW read-write path (`INIT-0002/0012/0014`) or the `ManageCwClient`.
- [vessel-location-updating-aisstream.md](docs/architecture/vessel-location-updating-aisstream.md) — the AIS data source (**aisstream.io**) for Vessel Location Updating (`INIT-0012`): the WebSocket API model, where the key lives, the design consequences and the built pipeline. READ WHEN: designing/building the vessel sync pipeline or the CW address write-back.
- [vessel-location-updating-history.md](docs/architecture/vessel-location-updating-history.md) — position history, the Vessel Location screen, the confidence-tiered CW write, the Time Zone field, the write allowlist and go-live. READ WHEN: working on vessel history, the Vessel Location UI or CW writes for vessels.
- [shipment-tracking-trackingmore.md](docs/architecture/shipment-tracking-trackingmore.md) — the **TrackingMore** data source for Shipment Tracking (`INIT-0018`): the register-then-track API model, the inbound (native PO fields) vs outbound (ticket + LogisticsCoordinator) CW field design, PO status lifecycle, carrier code mapping, and the provider-abstraction interface. READ WHEN: building/changing the shipment-tracking sync, the `Carrier Status`/`Shipment Carrier`/`Shipment Tracking #` fields, or the TrackingMore integration.
- [logistics-packing-shipping-behavior-spec.md](docs/architecture/logistics-packing-shipping-behavior-spec.md) — per-interaction behavior spec for LogisticsCoordinator's Assembly (packing) workspace, read from LC's source: the reference `INIT-0026`'s Phase 4 (not yet built) is validated against. READ WHEN: building/changing the Assembly workspace.
- [logistics-documents-behavior-spec.md](docs/architecture/logistics-documents-behavior-spec.md) — the same spec for Document generation (Commercial Invoice/Packing List): price sources, the modified-field pattern, the PDF pipeline; `INIT-0026`'s Phase 3 (built) is validated against it. READ WHEN: building/changing Logistics document generation.

**Decisions** (`docs/decisions/`)

- [log.md](docs/decisions/log.md) — the decision log (D-NN): each decision dated, in the owner's words, with the rules it made or changed. READ WHEN: someone says "we agreed this", or before revisiting a decision.
- [README.md](docs/decisions/README.md) — the ADRs, one line each. READ WHEN: revisiting *why* a foundational choice was made.

---

## Repository map

- `AGENTS.md` — this router.
- `CHANGELOG.md` — every release, categorized; `RELEASE_NOTES.md` — the user-facing story per release; `build-info.json` — the version and build.
- `docs/` — `docs/rules/` (the project's rules files and the rules register), `docs/architecture/` (the design record per area) and `docs/decisions/` (the ADRs and decision log).
- `components/` — this repo's own components — real source, not references. See `docs/decisions/0004-monorepo-with-artifacts-only-public-surface.md`.
  - `components/browser-extension/` — the browser extension (a working MV3 runtime, packed with `scripts/pack-extension.sh`).
  - `components/web/` — the **CAST web app frontend** (`@cast/web`, Vite + React SPA).
  - `components/api/` — the **CAST web app backend** (`@cast/api`, Express + TypeScript, run via tsx): auth, extension config, vessel sync.
  - `components/deploy-agent/`, `components/deploy-monitor/` — the redeploy sidecars behind System Health's buttons.
- `packages/` — shared workspace packages.
  - `packages/config-schema/` — `@cast/config-schema` (Zod), the config contract shared by the web app (author) and extension (consumer).
- Root is a **pnpm + turbo TypeScript monorepo** (`pnpm-workspace.yaml`, `turbo.json`, `tsconfig.base.json`), mirroring Limnode's conventions. Stack rationale: `docs/decisions/0006-web-app-stack-vite-react-express.md`. Deploy: `docker-compose.yml` (nginx serving the SPA + proxying `/api` to the Express container, SOC-style).

> Version `v0.22.2` runs at `cast.tritontechnical.com` on `trt-cast-01`; deploy is manual, so the live site can lag the repo (`docs/architecture/cast-web-app-vm-provisioning.md`). What is built: `docs/architecture/cast-web-app-status.md`.

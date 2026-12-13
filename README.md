# CAST

**C**onnectWise **A**ugmentation **S**uite for **T**riton

> **Customize and extend ConnectWise so that it allows for greater functionality for Triton than is natively provided.**

CAST is an internal Triton Technical toolset that extends and customizes the appearance, behavior, and capabilities of the ConnectWise platform — initially PSA, with other ConnectWise products likely to follow — to better align it with Triton's own workflows. It combines a browser extension that reshapes the ConnectWise UI per role/department with scheduled backend jobs that pull external data and push it into the ConnectWise instance via API.

## Status

In internal use at `cast.tritontechnical.com`. The current version and what is built are in `docs/architecture/cast-web-app-status.md` and `CHANGELOG.md`; the ideas and what is planned are on the project's idea board (the `INIT-` ids).

## Build, check and ship

Everything needed from a clone of this repository, with credentials from 1Password, is in `docs/rules/develop-and-deploy.md`: machine setup, running, every check (`pnpm check`), releases and deploying to the production host. Start with `AGENTS.md`, the guide to the rest of the docs.

| Path | What |
|---|---|
| `AGENTS.md` | Read this first: vision, guiding heuristic, index of the docs |
| `docs/rules/` | How we build, design rules, the naming lexicon, folder guides, develop and deploy |
| `docs/architecture/` | The big-picture design, one file per area |
| `docs/decisions/` | ADRs and the decision log: *why* each foundational choice was made |
| `CHANGELOG.md` | Every publish, categorized |

## Components

One private monorepo — see `docs/decisions/0004-monorepo-with-artifacts-only-public-surface.md` for why, given the extension and its config app must always be developed together.

- **CAST browser extension** — Chrome + Edge extension standardizing ConnectWise PSA's UI per role/department (Firefox and Shift deferred — `INIT-0010`/`INIT-0011`). Source: `components/browser-extension/`. Only CI-generated build artifacts (never source) reach a public, unlisted host, to satisfy the browsers' auto-update mechanism — `INIT-0001`. Design record: `docs/architecture/browser-extension.md`; telemetry/identity design: `docs/architecture/extension-telemetry-and-identity.md`.
- **CAST web app** — centralized, web-based configuration UI for the extension above, developed in lockstep with it. Hosted internally via Docker on a Linux VM at `cast.tritontechnical.com`. Not yet designed — `INIT-0008`.
- **Scheduled data-sync services** — not yet designed. Will gather external data on a schedule and push it into the ConnectWise instance via its credentialed API. See `INIT-0002`.

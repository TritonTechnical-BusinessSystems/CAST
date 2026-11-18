# CAST

**C**onnectWise **A**ugmentation **S**uite for **T**riton

> **Customize and extend ConnectWise so that it allows for greater functionality for Triton than is natively provided.**

CAST is an internal Triton Technical toolset that extends and customizes the appearance, behavior, and capabilities of the ConnectWise platform — initially PSA, with other ConnectWise products likely to follow — to better align it with Triton's own workflows. It combines a browser extension that reshapes the ConnectWise UI per role/department with scheduled backend jobs that pull external data and push it into the ConnectWise instance via API.

## Status

In internal use at `cast.tritontechnical.com`. The current version and what is built are in `CLAUDE.md` and `CHANGELOG.md`; the ideas and what is planned are on the project's idea board (the `INIT-` ids).

## How this repo is developed

AI-co-developed against a **containerized knowledge base** — a thin router (`CLAUDE.md`) plus many small, on-demand docs. The goal is to keep always-loaded AI context minimal while never losing rigor.

| Path | What |
|---|---|
| `CLAUDE.md` | Router: vision, guiding heuristic, knowledge index |
| `knowledge/` | Product knowledge: design rules, how we build, the naming lexicon |
| `knowledge/areas/` | The big-picture design, one file per area |
| `knowledge/decisions/` | ADRs — *why* each foundational choice was made |
| `CHANGELOG.md` | Every publish, categorized |

## Components

One private monorepo — see `knowledge/decisions/0004-monorepo-with-artifacts-only-public-surface.md` for why, given the extension and its config app must always be developed together.

- **CAST browser extension** — Chrome + Edge extension standardizing ConnectWise PSA's UI per role/department (Firefox and Shift deferred — `INIT-0010`/`INIT-0011`). Source: `components/browser-extension/`. Only CI-generated build artifacts (never source) reach a public, unlisted host, to satisfy the browsers' auto-update mechanism — `INIT-0001`. Design record: `knowledge/areas/browser-extension.md`; telemetry/identity design: `knowledge/areas/extension-telemetry-and-identity.md`.
- **CAST web app** — centralized, web-based configuration UI for the extension above, developed in lockstep with it. Hosted internally via Docker on a Linux VM at `cast.tritontechnical.com`. Not yet designed — `INIT-0008`.
- **Scheduled data-sync services** — not yet designed. Will gather external data on a schedule and push it into the ConnectWise instance via its credentialed API. See `INIT-0002`.

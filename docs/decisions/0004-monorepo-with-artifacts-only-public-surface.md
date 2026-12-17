---
status: active
read-when: Deciding where the extension's source lives, what is published publicly for Chrome's auto-update, or how the repo is split.
related: [0002-extension-never-touches-cw-credentials.md, ../architecture/browser-extension.md]
updated: 2026-11-18
---

# ADR 0004 — Single private monorepo; the extension's public surface is CI-generated artifacts only

## Why

Two things drive it:

1. The browser extension and the new **CAST web app** must always be developed together — a change to one routinely requires a change to the other, not occasionally. Cross-repo atomicity (one commit/PR spanning both) is now a real, recurring need, not a nice-to-have — separate repos would cost two commits, two PRs and manual cross-linking on every coupled change, forever.
2. The *only* reason any part of this needs to be public at all is Chrome's extension auto-update mechanism: it fetches an `update_url`-referenced manifest and a `.crx` over plain, unauthenticated HTTPS. It does not require the extension's *source* to be public, does not require GitHub specifically, and there is no plan for external/community contributions to the extension that would otherwise justify an open, browsable repo.

## Decision

1. **CAST is a single private monorepo.** All source — the extension, the CAST web app, the scheduled data-sync service, and this canon — lives here, one history, real atomic commits/PRs across coupled changes. `components/browser-extension/` is the extension's actual source location, not a reference-only pointer.
2. **The extension's public-facing surface is CI-generated build output only** — the packaged `.crx`, `update-manifest.xml`, and the runtime rules JSON — never source code, never a browsable repository. This output is published by an automated release step; nobody hand-edits or hand-pushes it.
3. **The publish target should be as undiscoverable as the update mechanism allows.** Prefer an unlisted static host (e.g. a storage bucket/container with directory listing disabled, no public links pointing to it, no listing anywhere) over a public GitHub repo — a public repo is inherently more discoverable (the org's public-repos page, GitHub search) with no corresponding benefit, since no external contribution is wanted. Exact hosting mechanism is not yet chosen — tracked in `INIT-0001`'s fleshing-out notes.
4. **A hard floor applies regardless of hosting choice:** the artifacts must be fetchable by anyone with the exact URL, since Chrome's updater can't authenticate. "Hidden" here means *unlisted/undiscoverable*, not *access-controlled*. If genuine access control is ever required, that means restricting reachability at the network layer instead (internal/VPN/IP-allowlisted, viable since all deployment targets are AD-joined and org-controlled) — held as a future hardening option, not the default, since it adds real infrastructure and risks update failures for any device off that network at check time.

## Consequences

- (+) Single repo/history gives real atomic commits/PRs across the extension and CAST web app — directly serves the "always developed together" requirement.
- (+) No source code, and no browsable repo UI, is ever public — with no loss of update functionality.
- (+) No submodule/subtree/dual-history coordination tax at all — it is one repo.
- (−) Requires a release/CI pipeline to build and publish the artifacts — a one-time setup cost, though some form of this exists under every option considered.
- (−) "Unlisted" is not "access-controlled" — anyone who obtains the exact artifact URL can fetch it. Consistent with the existing threat model (`docs/decisions/0002-extension-never-touches-cw-credentials.md`): this content is already low-sensitivity, no credentials.

## What we don't do

- **Separate repos** (the extension public and everything else private, plus a reference-only local folder, the config schema as the real coupling point) — "always developed together" is an ongoing requirement, and the coordination tax of sibling repos is what a single monorepo avoids.
- **Monorepo + source mirrored out to a public repo** (raised mid-discussion) — rejected: unnecessarily exposes source when Chrome's update mechanism only ever needs build *artifacts*.
- **Public GitHub repo as the artifacts host** — viable, but not the default: more discoverable than an unlisted static host for no corresponding benefit, given no external-contribution use case.
- **Network-restricted (VPN/IP-allowlisted) hosting** — the strongest privacy option, held back as a future upgrade rather than the default: adds infrastructure and risks update-delivery failures for any device off that network.

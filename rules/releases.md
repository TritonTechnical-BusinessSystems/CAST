---
read-when: Landing a change, cutting a release, deciding a version bump, writing a changelog entry or release notes, or a release check failure.
applies-to:
  - "CHANGELOG.md"
  - "**/CHANGELOG.md"
  - "build-info.json"
  - "**/build-info.json"
---

# Builds, versions and changelogs

Every release of every product has a correct build number and version and a clear changelog. This page is the
standard; the repository's own checks enforce it. A product may override a part of it: the override is recorded with
its reason in the product's `AGENTS.md` (F-KNW-010), and its settings for the checks live in its repository's own
configuration (F-KNW-023).

## Two numbers

**F-REL-001** Every product has two identifiers, kept together in `build-info.json` at its root, the one source: a
**version** (`MAJOR.MINOR.PATCH`) and a **build** number. Three parts are the common standard that app stores and
package tools expect; a product keeps a fourth part, CORRECTION, only by a recorded decision. A four-part version reads
with its correction added into its patch, so `0.26.0.3` reads as `0.26.3` and never lower.

**F-REL-002** What each part of the version means:

| Part | Meaning | Who changes it |
| --- | --- | --- |
| **MAJOR** | The stage the product promises (F-REL-011), and breaking or fundamental shifts after general release | The owner only, by hand |
| **MINOR** | A new capability, backward compatible | Whoever builds it proposes, the owner approves |
| **PATCH** | A fix to a defect in existing behaviour, or a change with no functional effect (copy, styling, docs, packaging, reverting a bad release); nothing new | Whoever builds it proposes, the owner approves |

Raising a part resets every part below it to 0. The first version is `0.1`.

**F-REL-003** Which part a change raises, in order: a breaking or fundamental change the owner has authorised is MAJOR;
otherwise a new capability is MINOR; otherwise PATCH.

**F-REL-004** A version is written without its trailing zero parts, keeping at least `MAJOR.MINOR`: `0.1.0` is `v0.1`,
`1.0.0` is `v1.0`, `0.1.1` stays `v0.1.1`. This is the one written form, everywhere.

**F-REL-005** The build number is the year, month and day (`YYMMDD`) followed by a three-digit sequence within that day,
starting at `001` and restarting each day: `261117001` is the first build of 17 November 2026. It is always nine digits, so
builds compare as plain numbers and as text alike. A build in a shorter form (`YYMM` and a four-digit sequence, such as
`26110228`, or `26K17001`) is older than any nine-digit build. This is every product's numbering; a product numbers
differently only by a recorded decision (its decision log, citing this rule).

## Every landing is numbered

**F-REL-006** Every change that lands carries at least a one-line `Release-note:` in its commit message, saying what
changed for the people who use the product, and may name its level with `Version: minor|patch` (patch when absent;
`Version: correction` counts as patch).

**F-REL-007** Each landing is numbered by the repository's commit hook: it raises the build by one and the version by
the highest level the landing's commits name. MAJOR is raised only by the owner.

**F-REL-008** A deploy is refused unless both the build and the version are higher than the deployed release's, when
anything that reaches the running product changed; the check runs in the product's own deploy. Changes only to
documentation and rules need no release.

## Every release is recorded

**F-REL-009** Every release, at every level, gets:

1. **A changelog entry** in `CHANGELOG.md`, headed `## v<version> — build <build> — <ISO-8601 UTC>`, grouped under
   `Added`, `Changed`, `Fixed`, `Removed`, `Deprecated` and `Security`, each line tagged with one category from a closed
   list. The default list is `UX`, `Frontend`, `Backend`, `Database`, `API`, `Integrations`, `Design-System`, `Docs`,
   `Security`, `Performance`, `Infra`; a product changes its list deliberately, never ad hoc.
2. **Release notes** for the people who use it, written in their words from the release notes and changelog entries
   since the previous release.
3. **The staleness check** of its documentation (F-KNW-020), recorded as a dated note.

**F-REL-010** Whoever builds the release proposes the version and assembles the changelog entry and release notes; the
owner approves before the release is published.

## What each version promises

**F-REL-011** The major version says what people can rely on, and matches the product's stage:

- **0.x, alpha (only the owner uses it):** anything may change.
- **1.x, beta or limited release (the owner and named testers, who know it is not fully stable):** change freely, but
  warn the people using it before changing anything they rely on.
- **2.0 and later, general release (real users):** nothing people rely on breaks or disappears; a removal is announced
  in advance, in proportion to its impact.

## What enforces it

The repository's own checks: numbering a landing and the release-note check, as commit-message hooks; the release-note
check over a range; the changelog check; and the deploy check (F-REL-008). Each runs in the product's push check.

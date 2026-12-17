---
read-when: Starting, adopting or reviewing any project; finding which page of the project base governs a piece of work; taking a newer rule into a project.
---

# The project base

The rules that anyone working on a project follows, whoever they are and whatever machine or AI they use: how code,
design, documentation and releases are done. Each project carries its own copy of these pages in its `rules/` folder,
listed in its `AGENTS.md`, and adds its own rules beside them.

**The owner** is the person who directs the work on a project: they decide what it does, and every page here that says
"the owner" means them.

## The pages

| Page | Ids | Read when |
| --- | --- | --- |
| [building.md](building.md) | `F-BLD`, `F-PRJ` | Deciding to add, change or remove anything; writing, changing or reviewing code, scripts, tests or config; before calling work done; running git. |
| [design.md](design.md) | `F-DES` | Before designing, building or reviewing any screen, component or style, adding or changing a design token, or a token lint or token build failure. |
| [releases.md](releases.md) | `F-REL` | Landing a change, cutting a release, deciding a version bump, writing a changelog entry or release notes, or a release check failure. |
| [documentation.md](documentation.md) | `F-KNW` | Writing, moving or reviewing any documentation, rule, decision record or `AGENTS.md`; a docs lint failure. |
| [speed.md](speed.md) | `F-SPD` | Building anything a person waits on; adding a check or a gate; fixing something slow, stuck or repeatedly broken; deleting files from a script or job. |

## How to read it

Read the project's `AGENTS.md`, then every page whose read-when matches the work in hand, before planning or designing.
A page with an `applies-to:` list governs those files: read it again whenever a matching file is touched.

## Ids

Every rule opens with a permanent id in bold, `F-XXX-NNN`. A project's own rules use `R-XXX-NNN` ids (F-KNW-009), so
the two never collide. An id is never reused or renumbered.

**Standards and overrides.** Where a page says a rule is "the owner's standard", a project may override it: the
project's own rule cites the id and says what differs, and the difference is recorded with its reason in the
project's `AGENTS.md` (F-KNW-010). Every other rule holds for every project.

## A project's copy

A project's copy is never edited by hand: a change to a rule is made here and offered to each project. A project that
declines a rule records it in its own rules as "`<id>` v`<n>`: not taken here", with the owner's reason, and is not
asked again until that rule's next version.

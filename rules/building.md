---
read-when: Deciding to add, change or remove anything; writing, changing or reviewing any code, script, test or config; before calling work done; or running git.
---

# How code is built

How every product's code is written, checked and handed over. A product's stack, commands and conventions are in its
own rules (F-KNW-001). The rules under "Code craft" and "Tests and checks" are the owner's standard: a product may
override one, citing its id and recording the difference in its `AGENTS.md` with a reason (F-KNW-010).

## Before adding, changing or removing anything

**F-BLD-032** Every change is an intentional decision made with the whole product in mind. Before the code changes, it
answers five questions:

1. **Purpose.** Why the thing exists and why it should change, learned from its history (the git log, its decision
   records, its documentation), never guessed. Not knowing why something exists is a reason to find out, not to
   remove it.
2. **Extend, don't add.** What already does this job, or most of it: extend it, merge the two into one, or delete the
   weaker. A second mechanism for the same job is never added (F-BLD-002, F-BLD-006, F-BLD-008, F-BLD-011).
3. **Impact.** Everything that calls it, reads it or relies on it, across the whole product and every product it
   serves, and what changes or breaks for each.
4. **Fast, stable, secure.** Whether it makes the product faster, simpler, more stable or more secure, or only
   different. A change that adds a gate, a wait or a second path says what it pays for (F-SPD-008, F-SPD-009). A new
   mechanism names the alternatives considered and why this one wins.
5. **Fresh install.** How it is created on a fresh deployment from the repository alone (the product's own install
   or deploy), with nothing made by hand on a machine. What a fresh deployment cannot recreate is history, not
   product: it moves into the repository's install or it is removed.

**F-BLD-033** The answers are in proportion to the change. A small fix answers them in the author's head. A new part,
a new mechanism, a removal or a change that crosses areas writes them down in its commit message, or in a decision
record when the choice is foundational (F-KNW-015), and updates the area's documentation in the same change
(F-BLD-031). A string of fixes on one flow is answered as one change (F-SPD-011).

## Code craft

**F-BLD-001** All code (application, scripts, tests, configuration, SQL, pipelines) is made with care. Working is the
floor.

**F-BLD-002** Names say what a thing is, in the product's own words; where the product keeps a lexicon, its terms are
the names. A name that needs a comment is the wrong name. Near-duplicate concepts become one concept with one name;
search the rules and the code before naming a new one.

**F-BLD-003** A function does one thing at one level; a file has one reason to change.

**F-BLD-004** Shape data so the code becomes obvious: a table of rules beats a chain of conditions.

**F-BLD-005** The core is pure and the edges are thin: files, network, database and process exit live at the edges.

**F-BLD-006** Every fact has one source; everything else is generated from it or reads it. A generated file says so on
its first line and is never edited by hand.

**F-BLD-007** The least code that states the idea completely: no speculative abstractions, unused options, dead code or
commented-out code.

**F-BLD-034** Key a cache on the bytes (a content hash, or an inode from an atomic replace plus the writer's own
counter), never on mtime and size alone: a same-size rewrite within the clock's tick is missed.

**F-BLD-035** Choose how work starts on purpose. A trigger is the default when something can announce the change; a clock
is right when the work is about time (a schedule, a deadline, sampling, a timeout or retry) or when nothing can announce
it; an event-driven design keeps a slow backstop for missed events. Whichever you choose, say at that spot in the code
which it is and why, and make its timing fit the need (how soon you must see the change), not "as often as possible". A
state file is written only when its bytes change.

**F-BLD-008** Prefer what the platform already offers. A dependency earns its place by replacing meaningful code or
risk, and the reason is in the commit or a decision record.

**F-BLD-009** Validate input at the boundary and trust it inside. Types model the domain; the escape-hatch type
(`any` or its equivalent) is not used, and an assertion that a value is present is used only where an invariant
guarantees it.

**F-BLD-010** Fail loudly and helpfully: an error says what was wrong and what to do next.

**F-BLD-011** Match the file's existing style. There is one way to do a thing; when a second way is better, migrate to
it rather than mix the two.

**F-BLD-012** A formatter and a linter run at commit and in the product's checks. A lint rule that fires wrongly is
fixed or removed. An exception to a rule carries a reason a stranger can read.

**F-BLD-013** Comments say why: the purpose, a non-obvious decision, a domain rule, an edge case, a trade-off. They
never narrate the obvious, and a vague TODO is not a comment. A public interface states its inputs, outputs and
invariants. A comment changes in the same change as its code.

**F-BLD-014** Before calling work done, reread the diff as its reviewer would: simple where cleverness crept in,
anything removable, names and tests that say why, failure paths handled, touched code left clearer without widening
scope, documentation changed in the same change, and every screen right at the three widths of F-DES-023.

## Tests and checks

**F-BLD-015** A test reads as a sentence about behaviour and proves each rule both ways: it fires on the bad case and
stays quiet on the good one.

**F-BLD-016** No check fails silently. Where a misconfiguration could switch a check off, a test proves it cannot. We
trusted a lint whose configuration had an unknown option and it ran with the rule off, so a check is trusted only after
it is proven to fire.

**F-BLD-017** Before landing, run the checks for what you changed; the product's pipeline runs everything else.

## Git

**F-BLD-024** Where a session or tool pushes: fetch and merge the remote's main immediately before the push, because
other sessions push constantly. Never push from a stale copy.

**F-BLD-025** Stage files by name and read `git status --short` before committing. A bulk add after a generator ran
committed another session's edits and a cache folder, so we do not stage everything after running generators.

**F-BLD-026** A hung push is stopped by its process id, never by a name pattern, which can match and kill the calling
shell. A network push has a timeout of 200 to 240 seconds, retries at 2, 4, 8 and 16 seconds, and its real exit status
is checked: piping its output into a pager or `tail` hides a failure.

**F-BLD-027** The GitHub account and credentials belong to the product. Confirm the product's credential before any
push; never assume the shell's default.

## The repository

**F-PRJ-019** The product repository holds only what a new developer on the product would need: its code, rules,
decisions, docs, and an `AGENTS.md` with its conventions. The tools, sessions and process that built it, and working
notes about them, stay outside the repository.

## Finishing work

**F-BLD-031** Documentation is part of the deliverable. User-facing documentation (help pages, feature documentation,
release notes) is written with the feature, in the same change, and the feature is not done without it. Keeping
documentation true is F-KNW-019 and F-KNW-020.

**F-BLD-037** A piece of work ends by checking it fits the whole product, not just itself: two ways of doing one job, a
fix at a symptom where a shared cause exists, a special case for one thing, new beside old, names that drifted, docs or
rules that do not match what is true now. Each issue found is fixed in the same work.

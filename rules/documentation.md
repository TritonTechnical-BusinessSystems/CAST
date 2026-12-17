---
read-when: Writing, moving or reviewing any documentation, rule, decision record or AGENTS.md in a product, or a docs lint failure.
applies-to:
  - "AGENTS.md"
  - "**/AGENTS.md"
  - "docs/**"
---

# How a product documents itself

Every product's documentation is one set of plain Markdown files in its repository, read the same way by people on its
site and by any person or AI working on it, and kept with standard tools. The docs lint checks what a script can
(F-KNW-021).

## The layout

**F-KNW-001** A product's documentation has three places:

1. **The index**, `AGENTS.md` at the root: what the product is, the rules that hold in every piece of work, and the
   index of the rules files (F-KNW-006). Whoever works on the product reads it first.
2. **Rules**, `docs/rules/<area>.md`: each area's rules, one file per area. A file whose rules govern only some files
   names them in an `applies-to:` list of globs; a file with no `applies-to:` holds for all work, so it stays short.
   The same file is the area's rules page on the site.
3. **Documentation**, `docs/`, in the four Diátaxis kinds (`tutorials/`, `how-to/`, `reference/`, `explanation/`), with
   the system's architecture in arc42 sections (`docs/architecture/`, diagrams in C4 drawn with Mermaid) and the
   decisions in `docs/decisions/` (F-KNW-014, F-KNW-015). `docs/index.md` is the site's front page.

**F-KNW-002** The index names each rules file with its read-when line. Whoever works reads the index, then, before
planning or designing in an area, every rules file whose read-when matches the work, and reads a file again whenever
a file in its `applies-to:` list is touched. `AGENTS.md` stays an index: it links the rules files and never copies or
embeds them, because everything in it is read in every piece of work.

**F-KNW-003** An invariant local to one folder or package is a rules file in `docs/rules/` whose read-when line names
the folder and whose `applies-to:` list covers it.

**F-KNW-004** `AGENTS.md` and every rules file stay within 200 lines, so each is short enough to read whole. Over that
means something is restated, belongs in a narrower rules file, or is explanation that belongs in `docs/`.

**F-KNW-005** A rules file's frontmatter has `read-when:` (one line, which the index carries and the site shows) and,
where its rules govern only some files, an `applies-to:` list of globs; nothing else. A decision record's frontmatter
is MADR's (`status`, `date`, `decision-makers`); a docs page may set the site's keys (`title`, `description`,
`sidebar_position`).

**F-KNW-006** `AGENTS.md` keeps the index: one line per rules file, naming it and carrying its read-when line. The
docs lint checks every rules file has exactly one line and every line names a file that exists.

## Every statement once

**F-KNW-007** Every statement is made once, in the one place it belongs: a rule in its rules file, an explanation in
`docs/`, a decision in its record. Everything else cites the rule's id. A line whose only content is "see X" is deleted.

**F-KNW-008** The placement test: a rule that holds in every piece of work goes in `AGENTS.md`; one that holds
wherever certain files are touched goes in a rules file with an `applies-to:` list; reasoning, how-tos and
descriptions go in `docs/`.

**F-KNW-009** Each rule has one home and a permanent id, `R-XXX-NNN`: three capital letters for the area it was first
filed under and a three-digit number. An id is never reused or renumbered, even when the rule moves or is retired. A
new rule takes the next number after the highest ever used for its prefix, retired ids included. A rule opens its line
with its id in bold (`**R-XXX-NNN**`) or is the first cell of a table row; every other mention cites it.

**F-KNW-010** A product's rule that adds to a project base rule cites its `F-` id and states only what the product
adds. A product that overrides the owner's standard says so in its rule, citing the id, and the difference is recorded
with its reason in the product's `AGENTS.md`.

**F-KNW-011** A rule is one idea in plain words. A rule not yet decided starts with "(proposed)" or "(open)", and is asked
about before anything is built on it. A rule cites the decision behind it (its record or log entry), and a test that
enforces a rule names its id, so either can be found from the other.

**F-KNW-013** Adding, changing or retiring a rule: search first and change the existing rule rather than add a second. A
changed meaning is made in the same change as its decision. A retired rule is deleted, with every mention of it (git keeps it, and
its id is never reused); the docs lint fails on any citation of an id no rule defines.

## Decisions

**F-KNW-014** Small decisions go in one log, `docs/decisions/log.md`: each entry is `D-NN`, dated, quoting the decider's
words, naming the rules it made or changed.

**F-KNW-015** A foundational either/or choice is a decision record in MADR's form, `docs/decisions/NNNN-title.md`: the
context, the options considered, the decision and why, its consequences, and what we don't do. The rule it produces
lives in its rules file and cites the record. A changed decision rewrites the record in place.

## How it reads

**F-KNW-016** The text states what is true now. A change rewrites the statement in place: no struck text, no `was`,
`renamed`, `amended`, `superseded` or `no longer`, no dated notes; git and the decision records keep the history. A
lesson may stay, written "We did X and it caused Y, so we don't do X".

**F-KNW-017** A "never" or "don't" appears only where it guards against a real risk or a lesson learned. Ruling out
what nobody would do adds words and suggests a risk that isn't there.

**F-KNW-018** Plain, short and exact: one idea per rule, exact numbers, a testable bar where there is one. Written for a
reader who has read `AGENTS.md` and nothing else in this area.

## Keeping it true

**F-KNW-019** Stale documentation is a defect. A change that makes a page or rule inaccurate updates it in the same
change, never in a follow-up. Anything found inaccurate is added, updated or removed.

**F-KNW-020** Every release runs a staleness check and records it as a dated note in the release: each rules file and page
accurate, every `applies-to:` list still matching the files it governs, decision records current, user documentation
current. The release's checklist includes it (F-REL-009).

**F-KNW-024** Reference that has a source (settings, commands, schemas, an install manifest, an API) is generated from it,
never written by hand; a generated file says so on its first line (F-BLD-006).

**F-KNW-025** A broken link between pages fails the docs build.

## The checks

**F-KNW-021** The docs lint runs in the product's fast check, as the repository's own check: markdownlint-cli2, Vale
with the owner's style (history wording, dated notes, the product's spelling), lychee for every link between the
product's own files, and a check of rule ids (defined once, every cited id defined and not retired), the index
(F-KNW-006), struck text and F-KNW-004's limit.

**F-KNW-023** The product's settings for its checks (its spelling, its rule-id shape, the paths the lint skips) live in
its repository's own configuration, never in the project base.

---
read-when: Building or changing anything a person waits on (a screen, a route, a command, a job, a check, a deploy, a migration); adding a check or a gate; deleting files from a script or job; or fixing something slow, stuck or repeatedly broken.
applies-to:
  - "**/*.{ts,tsx,js,jsx,mjs,cjs,py,sh,go,rs,php,rb,java,kt,swift,vue,svelte,css,scss,html,sql}"
  - "**/*.{json,yaml,yml,toml}"
  - "**/Dockerfile"
  - "**/Makefile"
---

# Speed

Everything is judged by whether it makes building and using the product faster or slower; a process that is correct
but slow is a defect. These rules are the owner's standard for every product; a product may tighten a budget, citing
its id.

## A fast, responsive interface

**F-SPD-001** Every interaction has a time budget, measured at the 95th percentile on the owner's usual connection:

| What | Budget |
| --- | --- |
| Visible response to a key press, click or tap (pressed state, typed character, opened menu) | 50 ms |
| Search, filter or sort of a list | 200 ms to results |
| A read from the server (a list, a record, a status) | 200 ms |
| A change saved and confirmed | 500 ms |
| Moving between pages already loaded | 300 ms |
| A page's first load, usable | 1 s |
| A change on the server shown in an open page | 2 s |
| Starting background work: acknowledged, and shown as queued or running | 200 ms, and 1 s |
| A message sent in a chat shown in the conversation | 100 ms |

**F-SPD-002** Work that cannot meet its budget moves to the background, shown with what it is and how far along,
instead of making the person wait; nothing long runs in the request a person is waiting on.

**F-SPD-003** A missed budget is a defect, recorded with the measurement and the place, never accepted as "it works".

## Check only what the task needs

**F-SPD-008** A blocking check covers only what the change can affect. Every other check (full suites, audits, wider
lints) runs on purpose, separately and without blocking, as a listed item that says what it checks, where it came from
and why; its failure becomes a tracked item, not a wall.

## Fix the chain, not the symptom

**F-SPD-011** Before fixing a slow, stuck or repeatedly broken thing, state the whole flow and the result wanted, then
make the change that removes the kind of problem. A string of small fixes on one flow is a sign to stop and do this.
Each fix is checked against the rest of the chain so fixes do not pile up and hide the cause.

## Speed never costs safety

**F-SPD-012** A delete never uses a path built from a value that could be empty, and never reaches outside its own
folder. One job's cleanup deleted everything its account could write, so we do not.

// Known findings recorded in a baseline file: a count per finding key, committed with the project, that only ever shrinks.
// A finding is { key, file, line, message }; its key is stable across line moves.
import { existsSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { git } from './files.mjs'

/** Counts per key. */
export function tally(findings) {
  const t = {}
  for (const f of findings) t[f.key] = (t[f.key] ?? 0) + 1
  return t
}

/** Findings beyond what the baseline allows: for each key, the ones past its recorded count. */
export function newFindings(findings, baseline) {
  const left = { ...baseline }
  return findings.filter((f) => {
    if ((left[f.key] ?? 0) > 0) {
      left[f.key]--
      return false
    }
    return true
  })
}

/** Keys whose count grew from `before` to `after` (a baseline must only shrink). */
export const grown = (before, after) => Object.keys(after).filter((k) => after[k] > (before[k] ?? 0))

/** The baseline as committed at `ref`, or null when it has none there. */
function baselineAt(root, ref, path) {
  try {
    return JSON.parse(git(root, 'show', `${ref}:${path}`))
  } catch {
    return null
  }
}

/** Problems for a landing: findings past the baseline at `path` (each shown by `show`), and baseline keys that grew since `base`. */
export function landingProblems(root, findings, base, path, show = (f) => `${f.file}:${f.line}: ${f.message}`) {
  const file = join(root, path)
  const baseline = existsSync(file) ? JSON.parse(readFileSync(file, 'utf8')) : {}
  const problems = newFindings(findings, baseline).map(show)
  const before = base && baselineAt(root, base, path)
  if (before)
    for (const k of grown(before, baseline))
      problems.push(`${path}: "${k}" grew; the baseline only shrinks (fix the finding instead)`)
  return problems
}

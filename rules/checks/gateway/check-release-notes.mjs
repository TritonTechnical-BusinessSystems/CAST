#!/usr/bin/env node
// The gate that makes every release-affecting change carry a release note. Usage:
//   node rules/checks/gateway/check-release-notes.mjs --message <file>        commit-msg hook: staged files against the message
//   node rules/checks/gateway/check-release-notes.mjs <base-ref> [head-ref]   checks each commit since <base-ref>
// A commit that changes release-affecting code (gateway.codePaths, default gateway.releasePaths, default everything but
// docs and markdown; tests excepted) needs a `Release-note:` line (gateway.releaseNoteTrailer): at least one line of
// plain words (more lines may follow), or `none` for a change nobody would notice. An empty note fails. A note must not name a rule id.
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { loadConfig } from '../config.mjs'
import { git } from '../files.mjs'
import { releaseMatcher } from './release-paths.mjs'

const TEST = /(\.test\.|\.spec\.|\/__tests__\/|\/tests?\/|^tests?\/)/

export const needsNote = (files, cfg) => {
  const code = releaseMatcher(cfg, cfg.gateway.codePaths ?? cfg.gateway.releasePaths)
  return files.some((f) => code(f) && !TEST.test(f))
}

/** Null when the message is fine for these files, otherwise what to fix. */
export function verdict(files, message, cfg) {
  if (!needsNote(files, cfg)) return null
  const t = cfg.gateway.releaseNoteTrailer
  const m = new RegExp(`^${t}:[ \\t]*(.*)$`, 'im').exec(message)
  if (!m?.[1].trim()) return `it changes the product but has no \`${t}:\` line`
  const note = m[1].trim()
  if (/^none$/i.test(note)) return null
  const id = new RegExp(`\\b${cfg.docs.idPattern.replace(/^\^/, '').replace(/\$$/, '')}\\b`)
  if (id.test(note)) return 'the release note names a rule id; write it in plain words a user understands'
  return null
}

const fix = (t) =>
  `Add a last line in plain words, e.g. \`${t}: Quotes can now be duplicated.\` (what a user would notice), or \`${t}: none\` when nobody would notice (a refactor, a test, a fix to something not yet shown).`

function main() {
  const root = process.cwd()
  const cfg = loadConfig(root)
  const t = cfg.gateway.releaseNoteTrailer
  const args = process.argv.slice(2)
  if (args[0] === '--message') {
    const files = git(root, 'diff', '--cached', '--name-only').split('\n').filter(Boolean)
    const message = readFileSync(args[1], 'utf8')
    if (/^(Merge|Revert|fixup!|squash!)/.test(message)) return
    const why = verdict(files, message, cfg)
    if (why) {
      console.error(`Release note missing: ${why}.\n${fix(t)}`)
      process.exit(1)
    }
    return
  }
  const [base, head = 'HEAD'] = args
  if (!base) {
    console.error('usage: check-release-notes.mjs --message <file> | <base-ref> [head-ref]')
    process.exit(2)
  }
  if (/^0+$/.test(base)) return
  let bad = false
  for (const sha of git(root, 'rev-list', '--no-merges', `${base}..${head}`).split('\n').filter(Boolean)) {
    const files = git(root, 'diff-tree', '--no-commit-id', '--name-only', '-r', sha).split('\n').filter(Boolean)
    const why = verdict(files, git(root, 'log', '-1', '--format=%B', sha), cfg)
    if (why) {
      console.error(`${sha.slice(0, 7)}: ${why}`)
      bad = true
    }
  }
  if (bad) {
    console.error(fix(t))
    process.exit(1)
  }
  console.log('check-release-notes: ok.')
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  try {
    main()
  } catch (e) {
    console.error(`check-release-notes: ${e.message}`)
    process.exit(2)
  }
}

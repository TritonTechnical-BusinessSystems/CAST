#!/usr/bin/env node
// The numbering gateway: assigns the next version and build into build-info.json, so nobody picks numbers by hand.
//   node rules/checks/gateway/number.mjs --base origin/main   level = the highest `Version: minor|patch|correction`
//                                                            line among the commits since the base (patch when none)
//   node rules/checks/gateway/number.mjs patch|minor|correction|major [--base <ref>]   an explicit level
//   --dry-run   print the result, write nothing
// With --base the new numbers are raised from the base's build-info.json, so numbering twice gives the same answer; a
// working file already above the base in both build and version is left alone. Without --base they are raised from
// the working file. MAJOR is only ever given explicitly. Nothing is committed.
import { writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { loadConfig } from '../config.mjs'
import { git } from '../files.mjs'
import { bumpVersion, compareBuilds, compareVersions, formatInfo, LEVELS, nextBuild, readInfo, showVersion } from './build-info.mjs'

const AUTO = ['minor', 'patch', 'correction'] // highest first

/** The level to raise: the highest one the commit messages name, patch when none does. */
export function levelOf(messages) {
  const named = messages.flatMap((m) => [...m.matchAll(/^Version:\s*(\w+)\s*$/gim)].map((x) => x[1].toLowerCase()))
  const known = named.filter((l) => AUTO.includes(l))
  return known.length ? AUTO.find((l) => known.includes(l)) : 'patch'
}

/** The next numbers: { info, level, skipped }. `was` and `now` are build-info objects (`was` null without a base). */
export function next({ level, messages = [], was, now, date = new Date(), opts = {} }) {
  if (was && !level && compareBuilds(now.build, was.build, opts) > 0 && compareVersions(now.version, was.version, opts) > 0)
    return { info: now, level: null, skipped: true }
  const chosen = level ?? levelOf(messages)
  const from = was ?? now
  return {
    info: { version: bumpVersion(from.version, chosen, opts), build: nextBuild(from.build, date, opts) },
    level: chosen,
    skipped: false,
  }
}

function main() {
  const root = process.cwd()
  const cfg = loadConfig(root)
  const args = process.argv.slice(2)
  const bi = args.indexOf('--base')
  const base = bi >= 0 ? args[bi + 1] : null
  const level = args.find((a, i) => !a.startsWith('--') && (bi < 0 || i !== bi + 1))
  if (level && !LEVELS.includes(level)) {
    console.error(`number: level must be one of ${LEVELS.join(', ')}`)
    process.exit(2)
  }
  if (!level && !base) {
    console.error('usage: number.mjs [major|minor|patch|correction] [--base <ref>] [--dry-run]\n(without a level, --base <ref> is needed to read the commits)')
    process.exit(2)
  }
  const now = readInfo(root, cfg)
  const was = base ? JSON.parse(git(root, 'show', `${base}:${cfg.gateway.buildFile}`)) : null
  const messages = base && !level ? git(root, 'log', '--format=%B%x00', `${base}..HEAD`).split('\0') : []
  const r = next({ level, messages, was, now, opts: cfg.gateway })
  if (r.skipped) return console.log(`number: ${cfg.gateway.buildFile} is already raised (${showVersion(now.version, cfg.gateway)}, build ${now.build}).`)
  if (!args.includes('--dry-run')) writeFileSync(join(root, cfg.gateway.buildFile), formatInfo(r.info))
  console.log(`number: ${showVersion(r.info.version, cfg.gateway)} (build ${r.info.build}), a ${r.level} after ${showVersion((was ?? now).version, cfg.gateway)} (${(was ?? now).build})`)
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  try {
    main()
  } catch (e) {
    console.error(`number: ${e.message}`)
    process.exit(2)
  }
}

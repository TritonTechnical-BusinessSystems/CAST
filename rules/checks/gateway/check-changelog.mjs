#!/usr/bin/env node
// The changelog gate. Every release, at every level (MAJOR, MINOR, PATCH, CORRECTION), needs an entry for the version
// and build in build-info.json.
//   node rules/checks/gateway/check-changelog.mjs
// The entry (gateway.changelog, default CHANGELOG.md) starts `## v<version> — build <build> — <ISO-8601 UTC>` (the
// version without trailing .0 parts, at least MAJOR.MINOR; gateway.changelogHeading overrides the pattern) and holds
// `### <change type>` sections (gateway.changeTypes), each with at least one bullet tagged `[Category]` from the closed
// set gateway.categories.
import { existsSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { loadConfig } from '../config.mjs'
import { compareVersions, parseBuild, parseVersion, readInfo, showVersion } from './build-info.mjs'

/** Problems with the changelog text for `version` (empty when it has a good entry). */
export function changelogProblems(text, version, build, cfg) {
  const g = cfg.gateway
  const heading = new RegExp(g.changelogHeading)
  const shown = showVersion(version, g)
  const lines = text.split('\n')
  const at = lines.findIndex((l) => {
    const m = heading.exec(l)
    return m?.groups && compareVersions(m.groups.version, version, g) === 0 && m.groups.build === String(build)
  })
  if (at < 0) return [`${g.changelog} has no entry for v${shown} build ${build} (expected "## v${shown} — build ${build} — <ISO-8601 UTC date>")`]
  const problems = []
  const { groups } = heading.exec(lines[at])
  // an entry written for a version in the earlier four parts (as build-info.json still holds it) stands as written: it was right when it
  // was released (TIDE, 2026-11-17: v0.27.2.22 is not rewritten as v0.27.24)
  const asStored = String(version).split('.').length > (g.versionParts ?? 3) && groups.version === showVersion(version, { ...g, versionParts: 4 })
  if (groups.version !== shown && !asStored)
    problems.push(`entry header writes v${groups.version}; write the version without trailing .0 parts: v${shown}`)
  try {
    parseBuild(groups.build, g)
  } catch (e) {
    problems.push(`entry header: ${e.message}`)
  }
  if (Number.isNaN(Date.parse(groups.date))) problems.push(`entry header: "${groups.date}" is not an ISO-8601 date`)
  const end = lines.findIndex((l, i) => i > at && /^(## |---\s*$)/.test(l))
  const body = lines.slice(at + 1, end < 0 ? undefined : end)
  let type = null
  let bullets = 0
  for (const l of body) {
    const h = /^###\s+(.*?)\s*$/.exec(l)
    if (h) {
      type = h[1]
      if (!g.changeTypes.includes(type)) problems.push(`"### ${type}" is not a change type (${g.changeTypes.join(', ')})`)
      continue
    }
    if (!/^\s*[-*]\s+/.test(l)) continue
    if (!type) {
      problems.push(`bullet outside a change type section: ${l.trim().slice(0, 60)}`)
      continue
    }
    bullets++
    const lead = /^\s*[-*]\s+((?:\[[^\]]+\]\s*)+)/.exec(l)?.[1]
    if (!lead) problems.push(`bullet has no [Category] tag: ${l.trim().slice(0, 60)}`)
    else
      for (const [, c] of lead.matchAll(/\[([^\]]+)\]/g))
        if (!g.categories.includes(c)) problems.push(`category [${c}] is not in the set (${g.categories.join(', ')})`)
  }
  if (!bullets) problems.push(`the entry for v${shown} has no change bullets under ### ${g.changeTypes.slice(0, 3).join(' | ')} …`)
  return problems
}

function main() {
  const root = process.cwd()
  const cfg = loadConfig(root)
  const now = readInfo(root, cfg)
  const file = join(root, cfg.gateway.changelog)
  const problems = existsSync(file)
    ? changelogProblems(readFileSync(file, 'utf8'), now.version, now.build, cfg)
    : [`${cfg.gateway.changelog} does not exist`]
  if (problems.length) {
    for (const p of problems) console.error(`${cfg.gateway.changelog}: ${p}`)
    process.exit(1)
  }
  console.log(`check-changelog: entry for v${showVersion(now.version, cfg.gateway)} (build ${now.build}) found.`)
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  try {
    main()
  } catch (e) {
    console.error(`check-changelog: ${e.message}`)
    process.exit(2)
  }
}

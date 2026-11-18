#!/usr/bin/env node
// The gate that stops a release without a new version and build. Usage: node tools/canon/gateway/check-version.mjs <base-ref> [head-ref]
// Passes when nothing release-affecting changed (gateway.releasePaths; by default everything except knowledge/**, docs/**
// and markdown). Otherwise build-info.json must hold a higher build AND a higher version than at <base-ref>.
import { fileURLToPath } from 'node:url'
import { loadConfig } from '../config.mjs'
import { git } from '../files.mjs'
import { compareBuilds, compareVersions, parseBuild, parseVersion, showVersion } from './build-info.mjs'
import { touchesRelease } from './release-paths.mjs'

/** Null when fine, otherwise why not. `base` and `head` are build-info objects. */
export function verdict(files, base, head, cfg) {
  if (!touchesRelease(files, cfg)) return null
  const opts = cfg.gateway
  try {
    parseBuild(head.build, opts)
    parseVersion(head.version, opts)
  } catch (e) {
    return e.message
  }
  const problems = []
  if (compareBuilds(head.build, base.build, opts) <= 0) problems.push(`build is ${head.build}, not above ${base.build}`)
  if (compareVersions(head.version, base.version, opts) <= 0)
    problems.push(`version is ${showVersion(head.version, opts)}, not above ${showVersion(base.version, opts)}`)
  return problems.length ? problems.join('; ') : null
}

function main() {
  const root = process.cwd()
  const cfg = loadConfig(root)
  const [base, head = 'HEAD'] = process.argv.slice(2)
  if (!base) {
    console.error('usage: check-version.mjs <base-ref> [head-ref]')
    process.exit(2)
  }
  if (/^0+$/.test(base)) return // an all-zero base (a new branch) has nothing to compare with
  const files = git(root, 'diff', '--name-only', `${base}...${head}`).split('\n').filter(Boolean)
  const info = (ref) => JSON.parse(git(root, 'show', `${ref}:${cfg.gateway.buildFile}`))
  let before
  try {
    before = info(base)
  } catch {
    return // the commit that introduced the build file has nothing before it to be compared with
  }
  let after
  try {
    after = info(head)
  } catch {
    after = null
  }
  const why = after ? verdict(files, before, after, cfg) : touchesRelease(files, cfg) ? `${cfg.gateway.buildFile} is missing at ${head}` : null
  if (why) {
    console.error(`Version/build not raised: ${why}.\nEvery release needs a new version and build: run  node tools/canon/gateway/number.mjs --base ${base}  and commit ${cfg.gateway.buildFile}.`)
    process.exit(1)
  }
  console.log('check-version: ok.')
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  try {
    main()
  } catch (e) {
    console.error(`check-version: ${e.message}`)
    process.exit(2)
  }
}

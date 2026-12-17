#!/usr/bin/env node
// Runs every check that applies to this project and exits non-zero if any fails: the copy check (when rules/base.json exists),
// docs lint, secret scan (always; staged files with --staged), token lint (when there are UI files), token build check (when the
// token source exists), version, build-info, changelog and release-note checks (when build-info.json exists).
//   node rules/checks/check.mjs [--base <ref>] [--staged]   run from the project root
//   node rules/checks/check.mjs --update-baselines          record today's docs and token findings as the known ones, then stop
//                                                           (for adopting a project, and after fixing; baselines only shrink)
// With --base <ref> the gateway also compares against the base: version/build raised, a release note on every
// release-affecting commit. Without it the build-info.json and its changelog entry (every release needs one) are checked.
import { spawnSync } from 'node:child_process'
import { existsSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { loadConfig, tokensSource } from './config.mjs'
import { uiFiles } from './lint-tokens.mjs'
import { parseBuild, parseVersion } from './gateway/build-info.mjs'

// Its own scripts are found beside this file, wherever the project keeps it (rules/checks/).
const here = (p) => fileURLToPath(new URL(p, import.meta.url))

/** The steps that apply: [{ name, args }] (each run as `node <script> ...args` in the product root). */
export function plan(root, cfg, base, staged = false) {
  const steps = [
    ...(existsSync(join(root, 'rules', 'base.json')) ? [{ name: 'copy check', args: [here('./lint-copy.mjs')] }] : []),
    { name: 'docs lint', args: [here('./lint-docs.mjs'), ...(base ? ['--base', base] : [])] },
    { name: 'secret scan', args: [here('./secret-scan.mjs'), ...(staged ? ['--staged'] : [])] },
  ]
  if (uiFiles(root, cfg).some((f) => /\.(css|tsx?|jsx?|mjs|html|mdx?)$/.test(f)))
    steps.push({ name: 'token lint', args: [here('./lint-tokens.mjs'), ...(base ? ['--base', base] : [])] })
  if (existsSync(join(root, tokensSource(cfg)))) steps.push({ name: 'token build', args: [here('./tokens/build.mjs'), '--check'] })
  if (existsSync(join(root, cfg.gateway.buildFile))) {
    steps.push({ name: 'build info', inline: () => {
      const info = JSON.parse(readFileSync(join(root, cfg.gateway.buildFile), 'utf8'))
      parseVersion(info.version, cfg.gateway)
      parseBuild(info.build, cfg.gateway)
    } })
    steps.push({ name: 'changelog', args: [here('./gateway/check-changelog.mjs')] })
    if (base) {
      steps.push({ name: 'version', args: [here('./gateway/check-version.mjs'), base] })
      steps.push({ name: 'release notes', args: [here('./gateway/check-release-notes.mjs'), base] })
    }
  }
  return steps
}

function main() {
  const root = process.cwd()
  const cfg = loadConfig(root)
  const bi = process.argv.indexOf('--base')
  const base = bi >= 0 ? process.argv[bi + 1] : null
  const failed = []
  if (process.argv.includes('--update-baselines')) {
    const steps = plan(root, cfg, null).filter((st) => ['docs lint', 'token lint'].includes(st.name))
    for (const st of steps)
      if (spawnSync(process.execPath, [...st.args, '--update-baseline'], { cwd: root, stdio: 'inherit' }).status !== 0) failed.push(st.name)
    if (failed.length) process.exit(1)
    return
  }
  for (const step of plan(root, cfg, base, process.argv.includes('--staged'))) {
    if (step.inline) {
      try {
        step.inline()
        console.log(`check: ${step.name}: ok`)
      } catch (e) {
        console.error(`check: ${step.name}: ${e.message}`)
        failed.push(step.name)
      }
      continue
    }
    const r = spawnSync(process.execPath, step.args, { cwd: root, stdio: 'inherit' })
    if (r.status !== 0) failed.push(step.name)
  }
  if (failed.length) {
    console.error(`\ncheck: FAILED: ${failed.join(', ')}`)
    process.exit(1)
  }
  console.log('\ncheck: all applicable checks passed.')
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  try {
    main()
  } catch (e) {
    console.error(`check: ${e.message}`)
    process.exit(2)
  }
}

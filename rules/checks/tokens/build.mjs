#!/usr/bin/env node
// Token build. Reads the product's DTCG tokens.json (tokens.source in rules.config.json) and writes, under
// <tokens.package>/dist/:
//   tokens.css           custom properties in @layer tokens; default theme on :root, others on [data-theme]
//   tokens.mjs/.d.mts    resolved values per theme, CSS names and ramps
//   manifest.json        CSS names with layer and type, plus breakpoints (read by the token lint)
//   contrast-report.md   every pair in every theme
// and, when tokens.reference is set, the committed reference markdown. It FAILS when a layer rule is broken or any
// contrast pair misses WCAG 2.2 AA (text 4.5:1; 3:1 for non-text pairs).
//   node rules/checks/tokens/build.mjs           write everything
//   node rules/checks/tokens/build.mjs --check   validate and compare the reference file; write nothing
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { loadConfig, tokensSource } from '../config.mjs'
import { checkContrast, contrastReport } from './emit/contrast.mjs'
import { css } from './emit/css.mjs'
import { manifest } from './emit/manifest.mjs'
import { declarations, module } from './emit/module.mjs'
import { reference } from './emit/reference.mjs'
import { buildModel, validate } from './model.mjs'

/** Builds in memory: { model, problems, failures, checks, outputs } where outputs maps a path (from the root) to text. */
export function build(source, cfg) {
  const model = buildModel(source, cfg.tokens)
  const problems = validate(model)
  const out = { model, problems, failures: [], checks: [], outputs: {} }
  if (problems.length) return out
  const checks = checkContrast(model)
  const dist = join(cfg.tokens.package, 'dist')
  out.checks = checks
  out.failures = checks.filter((c) => !c.ok)
  out.outputs = {
    [join(dist, 'tokens.css')]: css(model),
    [join(dist, 'tokens.mjs')]: module(model),
    [join(dist, 'tokens.d.mts')]: declarations(model),
    [join(dist, 'manifest.json')]: manifest(model),
    [join(dist, 'contrast-report.md')]: contrastReport(model, checks),
  }
  if (cfg.tokens.reference) out.outputs[cfg.tokens.reference] = reference(model)
  return out
}

function main() {
  const root = process.cwd()
  const cfg = loadConfig(root)
  const check = process.argv.includes('--check')
  const file = join(root, tokensSource(cfg))
  if (!existsSync(file)) {
    console.error(`tokens: no token source at ${tokensSource(cfg)}`)
    process.exit(2)
  }
  const r = build(JSON.parse(readFileSync(file, 'utf8')), cfg)
  for (const p of r.problems) console.error(`  FAIL ${p}`)
  if (r.problems.length) {
    console.error(`tokens: ${r.problems.length} layer problem(s)`)
    process.exit(1)
  }
  const stale = []
  for (const [path, text] of Object.entries(r.outputs)) {
    const abs = join(root, path)
    if (check) {
      if (path === cfg.tokens.reference && (!existsSync(abs) || readFileSync(abs, 'utf8') !== text)) stale.push(path)
      continue
    }
    mkdirSync(dirname(abs), { recursive: true })
    writeFileSync(abs, text)
  }
  const m = r.model
  console.log(
    `tokens: ${m.primitives.length} primitive, ${m.semantic.length} semantic, ${m.component.length} component · themes: ${m.themeNames.join(', ')} · contrast ${r.checks.length - r.failures.length}/${r.checks.length} pass`,
  )
  for (const f of r.failures) console.error(`  FAIL ${f.theme}: ${f.fg} on ${f.bg} is ${f.ratio.toFixed(2)}, needs ${f.min} (${f.level})`)
  for (const p of stale) console.error(`  STALE ${p}: run the token build (without --check) and commit it`)
  if (r.failures.length || stale.length) process.exit(1)
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  try {
    main()
  } catch (e) {
    console.error(`tokens: ${e.message}`)
    process.exit(2)
  }
}

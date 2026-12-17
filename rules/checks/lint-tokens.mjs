#!/usr/bin/env node
// Token lint: fails when UI code styles anything outside the token system.
//   Stylesheets go through Stylelint (the product's stylelint config, or stylelint.base.mjs when it has none).
//   Script and markup go through tokens-lint/markup.mjs.
//   Global stylesheets are limited to tokens.globalCss; everything else is a CSS Module beside its component.
// Settings: rules.config.json, key "tokens". Stylelint is only needed when the product has stylesheets.
// Without a token source the rules that need the token manifest (unknown token, color primitive in app code, breakpoint
// value) are skipped with a note; every other rule still runs.
// Known findings are recorded in a baseline (tokens.baseline, default tools/tokens-baseline.json) that only shrinks.
//   node rules/checks/lint-tokens.mjs                    fail on findings not in the baseline
//   node rules/checks/lint-tokens.mjs --base origin/main also fail if the baseline grew
//   node rules/checks/lint-tokens.mjs --update-baseline  record today's findings (only after fixing, or when adopting)
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { dirname, join, relative } from 'node:path'
import { fileURLToPath } from 'node:url'
import { globToRegExp, loadConfig } from './config.mjs'
import { projectFiles } from './files.mjs'
import { landingProblems, tally } from './baseline.mjs'

const MARKUP = /\.(tsx?|jsx?|mjs|html|mdx?)$/
const STYLELINT_CONFIGS = [
  'stylelint.config.mjs', 'stylelint.config.js', 'stylelint.config.cjs',
  '.stylelintrc', '.stylelintrc.json', '.stylelintrc.js', '.stylelintrc.cjs', '.stylelintrc.mjs', '.stylelintrc.yml', '.stylelintrc.yaml',
]

/** The UI files the lint reads: tracked files under the UI paths, minus the tokens package and ignores. */
export function uiFiles(root, cfg) {
  const { uiPaths, package: pkg, ignore } = cfg.tokens
  const skip = [/(^|\/)(node_modules|dist)\//, /^(tools|rules)\//, new RegExp(`^${pkg.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}/`), ...ignore.map(globToRegExp)]
  return projectFiles(root, uiPaths).filter((f) => !skip.some((re) => re.test(f)))
}

async function loadStylelint() {
  const stylelint = (await import('./stylelint-load.mjs')).default
  if (!stylelint) throw new Error('the project has stylesheets and no Stylelint: install the rules toolkit with `node rules/checks/tools/install.mjs`')
  return stylelint
}

const norm = (text) => text.replace(/\s+/g, ' ').trim()

/** A finding with its stable key: file + rule + the normalized source text, never the line number. */
export function finding(file, line, rule, message, sourceText) {
  return { file, line, rule, message, key: `tokens|${file}|${rule}|${norm(sourceText ?? '')}` }
}

/** Lints the product; returns { findings, skipped, stylesheets, markup, tokens } (tokens is null without a token source; `empty` without UI files). */
export async function lintTokens(root = process.cwd(), cfg = loadConfig(root)) {
  const files = uiFiles(root, cfg)
  const stylesheets = files.filter((f) => f.endsWith('.css'))
  const markup = files.filter((f) => MARKUP.test(f))
  if (!stylesheets.length && !markup.length) return { empty: true, findings: [], skipped: false, stylesheets: 0, markup: 0, tokens: null }
  const globalCss = new Set(cfg.tokens.globalCss)
  const { lintMarkup } = await import('./tokens-lint/markup.mjs')
  const { tokenCount } = await import('./tokens-lint/manifest.mjs')
  const lines = new Map()
  const lineOf = (file, n) => {
    if (!lines.has(file)) lines.set(file, readFileSync(join(root, file), 'utf8').split('\n'))
    return lines.get(file)[n - 1] ?? ''
  }
  const findings = []
  for (const f of stylesheets)
    if (!f.endsWith('.module.css') && !globalCss.has(f))
      findings.push(finding(f, 1, 'global-stylesheet', 'global stylesheet; component styles are CSS Modules (Name.module.css beside Name.tsx)', ''))
  for (const f of markup)
    for (const { line, message } of lintMarkup(readFileSync(join(root, f), 'utf8')))
      findings.push(finding(f, line, message.split(':')[0], message, lineOf(f, line)))
  if (stylesheets.length) {
    const stylelint = await loadStylelint()
    const own = STYLELINT_CONFIGS.some((c) => existsSync(join(root, c)))
    const config = own ? undefined : (await import('./stylelint.base.mjs')).default
    const { results } = await stylelint.lint({ files: stylesheets.map((f) => join(root, f)), ...(config ? { config } : {}) })
    for (const r of results)
      for (const w of r.warnings) {
        const file = relative(root, r.source)
        findings.push(finding(file, w.line, w.rule, w.text.replace(/\s*\([^()]*\)$/, ''), lineOf(file, w.line)))
      }
  }
  const tokens = tokenCount()
  return { findings, skipped: tokens === null, stylesheets: stylesheets.length, markup: markup.length, tokens }
}

async function main() {
  const root = process.cwd()
  const cfg = loadConfig(root)
  const args = process.argv.slice(2)
  const r = await lintTokens(root, cfg)
  if (r.empty) return console.log('lint-tokens: no stylesheets or markup under the UI paths; nothing to check.')
  if (args.includes('--update-baseline')) {
    const file = join(root, cfg.tokens.baseline)
    mkdirSync(dirname(file), { recursive: true })
    writeFileSync(file, `${JSON.stringify(Object.fromEntries(Object.entries(tally(r.findings)).sort()), null, 2)}\n`)
    return console.log(`lint-tokens: baseline recorded, ${r.findings.length} known finding(s).`)
  }
  if (r.skipped) console.log('lint-tokens: note: no token source, so unknown-token, color-primitive and breakpoint checks are skipped.')
  const base = args.includes('--base') && args[args.indexOf('--base') + 1]
  const problems = landingProblems(root, r.findings.map((f) => ({ ...f, message: `${f.message} [${f.rule}]` })), base, cfg.tokens.baseline)
  if (problems.length) {
    for (const p of problems) console.error(p)
    console.error(`\nlint-tokens: ${problems.length} new problem(s); every style comes from a token.`)
    process.exit(1)
  }
  console.log(
    `lint-tokens: ${r.stylesheets} stylesheet(s) and ${r.markup} script/markup file(s) checked${r.tokens === null ? '' : ` against ${r.tokens} tokens`}; ${r.findings.length} known finding(s) in the baseline, none new.`,
  )
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  try {
    await main()
  } catch (e) {
    console.error(`lint-tokens: ${e.message}`)
    process.exit(2)
  }
}

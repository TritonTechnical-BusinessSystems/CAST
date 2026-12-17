#!/usr/bin/env node
// Secret scan: fails if a tracked or staged file contains something that looks like a credential.
// No dependencies, so it runs in a pre-commit hook and in CI without installs.
//   node rules/checks/secret-scan.mjs [--staged]   (default: every tracked file)
// Extra rules and ignored paths come from rules.config.json, key "secrets" (patterns, ignore).
// A line containing "secret-scan: allow" is skipped (test fixtures, documented examples).
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { DEFAULTS, globToRegExp, loadConfig } from './config.mjs'
import { git, projectFiles } from './files.mjs'

const SKIP = /(^|\/)(pnpm-lock\.yaml|package-lock\.json|yarn\.lock|\.env\.example)$|\.(png|jpe?g|gif|webp|woff2?|ico|pdf)$/i

export const RULES = [
  ['private key block', /-----BEGIN (?:RSA |EC |DSA |OPENSSH |PGP )?PRIVATE KEY(?: BLOCK)?-----/],
  ['AWS access key id', /\b(?:AKIA|ASIA)[0-9A-Z]{16}\b/],
  ['GitHub token', /\b(?:gh[pousr]_[A-Za-z0-9]{36,}|github_pat_[A-Za-z0-9_]{60,})\b/],
  ['Slack token', /\bxox[abprs]-[A-Za-z0-9-]{10,}\b/],
  ['Stripe live key', /\b(?:sk|rk)_live_[A-Za-z0-9]{16,}\b/],
  ['Google API key', /\bAIza[0-9A-Za-z_-]{35}\b/],
  ['npm access token', /\bnpm_[A-Za-z0-9]{36}\b/],
  ['SendGrid API key', /\bSG\.[A-Za-z0-9_-]{16,}\.[A-Za-z0-9_-]{16,}\b/],
  ['Twilio API key', /\bSK[0-9a-f]{32}\b/],
  ['API key (sk- style)', /\bsk-(?:ant-|proj-)?[A-Za-z0-9_-]{32,}\b/],
  [
    'password in a connection string',
    /\b[a-z][a-z0-9+.-]*:\/\/[^\s:@/]+:(?!\$\{|<|%7B|password@|postgres@)[^\s:@/]{6,}@[^\s/]+/i,
  ],
  [
    'hard-coded secret assignment',
    /\b(?:secret|token|api[_-]?key|password|passwd)\b["']?\s*[:=]\s*["'][A-Za-z0-9+/_=-]{20,}["']/i,
  ],
]
const ALLOW = /secret-scan:\s*allow/

/** The rules in force: the built-in set plus the product's secrets.patterns. */
export const rulesFor = (cfg = DEFAULTS) => [
  ...RULES,
  ...cfg.secrets.patterns.map((p) => [p.name ?? p.pattern, new RegExp(p.pattern, p.flags ?? '')]),
]

/** Findings in one file's text: [{ line, name }]. */
export function scanText(text, rules = RULES) {
  if (text.includes('\0')) return []
  return text.split('\n').flatMap((line, i) => {
    if (ALLOW.test(line)) return []
    const hit = rules.find(([, re]) => re.test(line))
    return hit ? [{ line: i + 1, name: hit[0] }] : []
  })
}

function main() {
  const root = process.cwd()
  const cfg = loadConfig(root)
  const staged = process.argv.includes('--staged')
  const ignore = cfg.secrets.ignore.map(globToRegExp)
  const files = (staged
    ? git(root, 'diff', '--cached', '--name-only', '--diff-filter=ACMR', '-z').split('\0').filter(Boolean)
    : projectFiles(root)
  ).filter((f) => !SKIP.test(f) && !ignore.some((re) => re.test(f)))
  const rules = rulesFor(cfg)
  let hits = 0
  for (const file of files) {
    let text
    try {
      text = staged ? git(root, 'show', `:${file}`) : readFileSync(join(root, file), 'utf8')
    } catch {
      continue
    }
    for (const { line, name } of scanText(text, rules)) {
      hits++
      console.error(`${file}:${line}: possible ${name}`)
    }
  }
  if (hits) {
    console.error(`\nsecret-scan: ${hits} possible secret(s). Remove them, or add "secret-scan: allow" on the line if it is a fake.`)
    process.exit(1)
  }
  console.log(`secret-scan: ${files.length} files checked, nothing found.`)
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  try {
    main()
  } catch (e) {
    console.error(`secret-scan: ${e.message}`)
    process.exit(2)
  }
}

// Reads the project's rules.config.json (at the project root; the project owns it). Every key has a default, so an
// empty {} works. Objects merge key by key; arrays and scalars replace the default.
import { existsSync, readFileSync } from 'node:fs'
import { join } from 'node:path'

export const DEFAULTS = {
  docs: {
    dirs: ['docs', 'rules'], // the documentation folders (the router is always read)
    router: 'AGENTS.md', // the router file at the root: one line per rules file
    skip: [], // regular expressions (as strings) of paths the docs lint never reads (generated reference)
    idPattern: '^R-[A-Z]{3}-\\d{3}$', // the project's own rule ids; any other id comes from outside and is checked against RULES_IDS
    lines: 200, // the most lines in a file loaded into every session (F-KNW-004)
    // places that no longer exist, each { pattern: a regular expression as a string, instead: what replaced it }: a page that sends a reader there is wrong
    retired: [],
    baseline: 'tools/docs-baseline.json', // known docs-lint findings; only ever shrinks
  },
  language: { spelling: null }, // "en-US" turns on the UK-to-US spelling list
  tokens: {
    uiPaths: ['apps', 'packages', 'src'],
    globalCss: [],
    package: 'packages/tokens',
    source: null, // default <package>/tokens.json
    reference: null, // path of the generated reference markdown; null = none
    ignore: [], // globs/prefixes of tracked files the token lint never reads
    baseline: 'tools/tokens-baseline.json', // known token-lint findings; only ever shrinks
    ramps: {}, // { name: { "1": "color.white", "12": "color.ink" } } 12-step data ramps; none by default
    remPrefixes: ['font.size.'], // px values under these keys are emitted as rem
    breakpointPrefix: 'breakpoint.',
    reducedMotionPrefix: 'motion.duration.',
    layerOrder: ['tokens', 'base'],
    generatedNote: 'GENERATED from tokens.json by the token build. Do not edit.',
  },
  secrets: {
    patterns: [], // extra rules: [{ name, pattern, flags }]
    ignore: [], // globs of files the secret scan never reads
  },
  gateway: {
    buildFile: 'build-info.json',
    versionParts: 3, // MAJOR.MINOR.PATCH (F-REL-001); a product sets 4 only by a recorded decision
    buildDigits: 4,
    changelog: 'CHANGELOG.md',
    changelogHeading: '^## v(?<version>\\d+(?:\\.\\d+){1,3}) — build (?<build>\\d{2}[A-L]?\\d+) — (?<date>\\d{4}-\\d{2}-\\d{2}T[\\d:.]+Z)\\s*$',
    changeTypes: ['Added', 'Changed', 'Fixed', 'Removed', 'Deprecated', 'Security'],
    categories: ['UX', 'Frontend', 'Backend', 'Database', 'API', 'Integrations', 'Design-System', 'Docs', 'Security', 'Performance', 'Infra'],
    releasePaths: null, // list of globs; null = everything except docs/**, rules/**, *.md at any depth, and the build file
    codePaths: null, // paths whose commits need a Release-note line; null = same as release paths
    releaseNoteTrailer: 'Release-note',
  },
}

const isObj = (v) => v && typeof v === 'object' && !Array.isArray(v)
export function merge(base, over) {
  if (!isObj(base) || !isObj(over)) return over === undefined ? base : over
  const out = { ...base }
  for (const [k, v] of Object.entries(over)) out[k] = k in base ? merge(base[k], v) : v
  return out
}

export function loadConfig(root = process.cwd()) {
  const file = join(root, 'rules.config.json')
  if (!existsSync(file)) return structuredClone(DEFAULTS)
  let user
  try {
    user = JSON.parse(readFileSync(file, 'utf8'))
  } catch (e) {
    throw new Error(`rules.config.json is not valid JSON: ${e.message}`)
  }
  if (!isObj(user)) throw new Error('rules.config.json must hold a JSON object')
  return merge(structuredClone(DEFAULTS), user)
}

/** The token source file for a config. */
export const tokensSource = (cfg) => cfg.tokens.source ?? `${cfg.tokens.package}/tokens.json`

/** A glob to a RegExp: ** crosses folders, * stays within one. */
export function globToRegExp(glob) {
  let o = ''
  for (let i = 0; i < glob.length; i++) {
    if (glob.startsWith('**/', i)) { o += '(?:.*/)?'; i += 2 }
    else if (glob.startsWith('**', i)) { o += '.*'; i += 1 }
    else if (glob[i] === '*') o += '[^/]*'
    else o += glob[i].replace(/[.+^${}()|[\]\\?]/g, '\\$&')
  }
  return new RegExp(`^${o}$`)
}

// Reads the product's canon.config.json (at the product root; the product owns it). Every key has a default, so an
// empty {} works. Objects merge key by key; arrays and scalars replace the default.
import { existsSync, readFileSync } from 'node:fs'
import { join } from 'node:path'

export const DEFAULTS = {
  canon: {
    dirs: ['knowledge'], // folders whose markdown is the canon (the router file is always included)
    router: 'CLAUDE.md', // the router file name, at any depth
    tier2: null, // list of files with the tier 2 budget; null = every .md directly in knowledge/ except CLAUDE.md, README.md
    areaDir: 'knowledge/areas/', // area files, with the area budget
    baseline: 'tools/canon-baseline.json',
    skip: [], // regular expressions (as strings) of paths no canon check reads
    records: [], // regular expressions of records that govern nothing (cited ids are not checked there)
    frozen: [], // regular expressions of paths whose spelling is never checked (applied migrations, outside data)
  },
  budgets: { router: 2500, tier2: 3000, area: 5000, files: {} },
  language: { spelling: null }, // "en-US" turns on the UK-to-US spelling list
  rules: {
    dir: 'knowledge/rules',
    areaDir: 'knowledge/areas',
    idPattern: '^R-[A-Z]{3}-\\d{3}$',
    statuses: ['decided', 'accepted', 'proposed', 'open', 'retired'],
    header: '| id | rule | status | decided | why | enforced by | reviewed |',
    areaHeader: '| id | rule | enforced by |',
    areaMarks: ['proposed', 'open'],
    forbidden: [], // [{ pattern, flags, unlessRowMatches, message }]
  },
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
    versionParts: 3, // MAJOR.MINOR.PATCH (canon F-REL-001, the owner 2026-11-17); a product sets 4 only by a recorded decision
    buildDigits: 4,
    changelog: 'CHANGELOG.md',
    changelogHeading: '^## v(?<version>\\d+(?:\\.\\d+){1,3}) — build (?<build>\\d{2}[A-L]?\\d+) — (?<date>\\d{4}-\\d{2}-\\d{2}T[\\d:.]+Z)\\s*$',
    changeTypes: ['Added', 'Changed', 'Fixed', 'Removed', 'Deprecated', 'Security'],
    categories: ['UX', 'Frontend', 'Backend', 'Database', 'API', 'Integrations', 'Design-System', 'Docs', 'Security', 'Performance', 'Infra'],
    releasePaths: null, // list of globs; null = everything except knowledge/**, docs/**, *.md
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
  const file = join(root, 'canon.config.json')
  if (!existsSync(file)) return structuredClone(DEFAULTS)
  let user
  try {
    user = JSON.parse(readFileSync(file, 'utf8'))
  } catch (e) {
    throw new Error(`canon.config.json is not valid JSON: ${e.message}`)
  }
  if (!isObj(user)) throw new Error('canon.config.json must hold a JSON object')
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

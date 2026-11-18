#!/usr/bin/env node
// Canon lint: keeps the canon stated once and current.
//
// It finds: a rule id defined twice; a cited rule id that is not defined (or is retired); history wording in the canon;
// pointer rows in a rules table; a tiered file over its word budget; and, when the product asks for it
// (language.spelling in canon.config.json), spellings outside the chosen variant.
// It also lists, for information only, rules cited from three or more areas (candidates for a global document).
//
// Findings already recorded in the baseline (default tools/canon-baseline.json) are known work and do not fail; a new
// one fails. The baseline only shrinks: with --base <ref>, a baseline that grew against <ref> fails too.
//
//   node tools/canon/lint-canon.mjs                    fail on findings not in the baseline
//   node tools/canon/lint-canon.mjs --base origin/main also fail if the baseline grew
//   node tools/canon/lint-canon.mjs --json             every finding, as JSON
//   node tools/canon/lint-canon.mjs --update-baseline  record today's findings (only after fixing, so it shrinks)
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { basename, dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { DEFAULTS, loadConfig } from './config.mjs'
import { git, projectFiles } from './files.mjs'

/** UK spellings and their US forms. The common slips, not every UK word. Matched as whole words, any case. */
export const UK = {
  colour: 'color',
  colours: 'colors',
  coloured: 'colored',
  behaviour: 'behavior',
  behaviours: 'behaviors',
  favour: 'favor',
  favourite: 'favorite',
  favourites: 'favorites',
  honour: 'honor',
  honoured: 'honored',
  labour: 'labor',
  neighbour: 'neighbor',
  neighbours: 'neighbors',
  neighbourhood: 'neighborhood',
  rumour: 'rumor',
  humour: 'humor',
  centre: 'center',
  centres: 'centers',
  centred: 'centered',
  metre: 'meter',
  licence: 'license',
  licences: 'licenses',
  defence: 'defense',
  offence: 'offense',
  catalogue: 'catalog',
  catalogues: 'catalogs',
  dialogue: 'dialog',
  programme: 'program',
  analyse: 'analyze',
  analysed: 'analyzed',
  organise: 'organize',
  organised: 'organized',
  organising: 'organizing',
  organisation: 'organization',
  organisations: 'organizations',
  recognise: 'recognize',
  recognised: 'recognized',
  realise: 'realize',
  realised: 'realized',
  prioritise: 'prioritize',
  prioritised: 'prioritized',
  minimise: 'minimize',
  maximise: 'maximize',
  summarise: 'summarize',
  summarised: 'summarized',
  optimise: 'optimize',
  optimised: 'optimized',
  customise: 'customize',
  customised: 'customized',
  apologise: 'apologize',
  emphasise: 'emphasize',
  normalise: 'normalize',
  normalised: 'normalized',
  initialise: 'initialize',
  authorise: 'authorize',
  authorised: 'authorized',
  authorisation: 'authorization',
  categorise: 'categorize',
  standardise: 'standardize',
  personalise: 'personalize',
  personalised: 'personalized',
  utilise: 'utilize',
  finalise: 'finalize',
  finalised: 'finalized',
  synchronise: 'synchronize',
  serialise: 'serialize',
  judgement: 'judgment',
  acknowledgement: 'acknowledgment',
  analysing: 'analyzing',
  recognising: 'recognizing',
  prioritising: 'prioritizing',
  summarising: 'summarizing',
  customising: 'customizing',
  personalising: 'personalizing',
  modelling: 'modeling',
  modelled: 'modeled',
  labelled: 'labeled',
  labelling: 'labeling',
  travelling: 'traveling',
  travelled: 'traveled',
  signalled: 'signaled',
  cancelled: 'canceled',
  cancelling: 'canceling',
  enrol: 'enroll',
  enrolment: 'enrollment',
  fulfil: 'fulfill',
  fulfilment: 'fulfillment',
  instalment: 'installment',
  artefact: 'artifact',
  artefacts: 'artifacts',
  grey: 'gray',
  cheque: 'check',
  whilst: 'while',
  amongst: 'among',
  learnt: 'learned',
  spelt: 'spelled',
  towards: 'toward',
  postcode: 'ZIP code',
}

const TEXT = /\.(md|mdx|ts|tsx|js|mjs|cjs|json|ya?ml|sql|html|css|txt)$/
/** Test files may use made-up ids. */
const FIXTURE = /\.test\.[cm]?[jt]sx?$/
const ALWAYS_SKIP = [/(^|\/)node_modules\//, /(^|\/)dist\//, /^tools\/canon\//, /(^|\/)pnpm-lock\.yaml$/, /(^|\/)package-lock\.json$/]

/** History wording. A lesson is exempt: "... caused Y, so we ...", or a line that starts "Lesson". */
export const HISTORY = [
  [/~~[^~]+~~/, 'struck text'],
  [/\(was\b|[;,] was\b|\bwas: /i, '"was" note'],
  [/\bformerly\b/i, '"formerly"'],
  [/\brenamed\b/i, '"renamed"'],
  [/\bamended\b|\bamends\b|\bamendment\b/i, 'amendment'],
  [/\bsuperseded\b|\bsupersedes\b/i, '"superseded"'],
  [/\bpreviously\b/i, '"previously"'],
  [/\bno longer\b(?! than)/i, '"no longer"'],
  [/\bused to (be|say|mean)\b/i, '"used to"'],
]
const LESSON = /\bcaused\b.*\bso we\b|^\W*lesson\b/i

/** A rules-table row whose rule only points somewhere else. */
export const POINTER =
  /^(\*\*[^*]+\*\*:?\s*)?(see|stated (once )?(in|by)|defined (in|by)|lives in|moved to|now in|covered (in|by)|→|cite)\b/i

const words = (s) => s.split(/\s+/).filter(Boolean).length
const cells = (line) =>
  line
    .trim()
    .replace(/^\||\|$/g, '')
    .split(/(?<!\\)\|/)
    .map((c) => c.trim())

const dirSlash = (d) => (d.endsWith('/') ? d : `${d}/`)

/** The checks' settings, compiled once from a config. */
export function compile(cfg = DEFAULTS) {
  const idBody = cfg.rules.idPattern.replace(/^\^/, '').replace(/\$$/, '')
  const spelling = cfg.language.spelling
  if (spelling && spelling !== 'en-US') throw new Error(`language.spelling "${spelling}" is not supported (use "en-US" or null)`)
  const dirs = cfg.canon.dirs.map(dirSlash)
  const rulesDir = dirSlash(cfg.rules.dir)
  const areaDir = dirSlash(cfg.canon.areaDir)
  const tier2 = cfg.canon.tier2 ? new Set(cfg.canon.tier2) : null
  return {
    cfg,
    ID: new RegExp(`\\b${idBody}\\b`, 'g'),
    ID_EXACT: new RegExp(`^${idBody}$`),
    BOLD_ID: new RegExp(`\\*\\*(${idBody})\\*\\*`, 'g'),
    dirs,
    rulesDir,
    areaDir,
    spelling,
    skip: [...ALWAYS_SKIP, new RegExp(`^${cfg.canon.baseline.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}$`), ...cfg.canon.skip.map((s) => new RegExp(s))],
    records: cfg.canon.records.map((s) => new RegExp(s)),
    frozen: cfg.canon.frozen.map((s) => new RegExp(s)),
    isCanon: (f) => basename(f) === cfg.canon.router || (dirs.some((d) => f.startsWith(d)) && /\.mdx?$/.test(f)),
    isTier2: (f) =>
      tier2
        ? tier2.has(f)
        : dirs.some((d) => f.startsWith(d) && !f.slice(d.length).includes('/')) &&
          f.endsWith('.md') &&
          !['CLAUDE.md', 'README.md'].includes(basename(f)),
  }
}

/** The lines (1-based) of the "## Retired ids" section of a rules index. */
function retiredSection(readme) {
  const lines = readme.split('\n')
  const at = lines.findIndex((l) => /^##\s+Retired ids\s*$/i.test(l))
  if (at < 0) return []
  const end = lines.findIndex((l, i) => i > at && /^#{1,2}\s/.test(l))
  return lines.map((_, i) => i + 1).slice(at + 1, end < 0 ? undefined : end)
}

/**
 * The ids the rules index lists as retired: the ids on its "**Retired ids:**" line, or in its "## Retired ids"
 * section (a "None." line there means no ids).
 */
export const retiredIds = (readme, ctx = compile()) => {
  const lines = readme.split('\n')
  const inline = readme.match(/\*\*Retired ids:\*\*.*$/m)?.[0] ?? ''
  const section = retiredSection(readme).map((n) => lines[n - 1]).join('\n')
  return new Set([...(inline + '\n' + section).matchAll(ctx.ID)].map((m) => m[0]))
}

/** Where each id is defined: a rules-table row (first cell) or a bold id in a canon file ("**R-XXX-NNN**"). */
function definitions(files, ctx) {
  const defs = new Map()
  const add = (id, at) => defs.set(id, [...(defs.get(id) ?? []), at])
  for (const { name, text } of files) {
    const lines = text.split('\n')
    if (name.startsWith(ctx.rulesDir) || name.startsWith(ctx.areaDir))
      lines.forEach((l, i) => {
        const id = l.startsWith('|') && cells(l)[0]
        if (id && ctx.ID_EXACT.test(id)) add(id, `${name}:${i + 1}`)
      })
    else if (ctx.isCanon(name))
      lines.forEach((l, i) => {
        for (const m of l.matchAll(ctx.BOLD_ID)) add(m[1], `${name}:${i + 1}`)
      })
  }
  return defs
}

/** The area a citing file belongs to, for the global-candidate count. */
export function areaOf(f) {
  const p = f.split('/')
  if (p[0] === 'knowledge' || p[0] === 'docs') return f.replace(/\.mdx?$/, '')
  if (p[2] === 'src') return p.slice(0, 4).join('/')
  return dirname(f)
}

/** Lines outside fenced code blocks, with their numbers. */
function proseLines(text) {
  let fenced = false
  return text.split('\n').flatMap((line, i) => {
    if (/^\s*```/.test(line)) {
      fenced = !fenced
      return []
    }
    return fenced ? [] : [[line, i + 1]]
  })
}

const UK_WORD = new RegExp(`\\b(${Object.keys(UK).join('|')})\\b`, 'gi')

/** One cited id: undefined or retired becomes a finding; defined elsewhere counts toward global candidates. */
function checkId(c, id, line, n) {
  const where = c.defs.get(id)
  if (where) {
    if (!where.some((d) => d.startsWith(`${c.name}:`)))
      c.citedFrom.set(id, (c.citedFrom.get(id) ?? new Set()).add(areaOf(c.name)))
    return
  }
  if (FIXTURE.test(c.name) || c.record || line.startsWith('**Retired ids:**')) return // made-up test ids, records, or the retired list itself
  if (c.retired.has(id)) c.add('retired-id', n, id, `${id} is retired; cite the rule that holds it now`)
  else c.add('unknown-id', n, id, `${id} is not defined anywhere`)
}

/** UK spellings on a line, outside URLs; an all-caps word is an outside standard's value (iCalendar's CANCELLED). */
function checkSpelling(c, line, n) {
  if (!c.ctx.spelling || c.frozen) return
  for (const [w] of line.replace(/https?:\/\/\S+/g, '').matchAll(UK_WORD))
    if (w !== w.toUpperCase())
      c.add('uk-spelling', n, w.toLowerCase(), `"${w}": US English is "${UK[w.toLowerCase()]}"`)
}

/** History wording in a canon file, outside quoted code; a lesson is exempt. */
function checkHistory(c, line, n) {
  if (!c.canon || LESSON.test(line)) return
  const prose = c.md ? line.replace(/`[^`]*`/g, '') : line
  for (const [re, what] of HISTORY)
    if (re.test(prose)) c.add('history', n, what, `history wording (${what}); state what is true now`)
}

/** A rules-table row that only points elsewhere. */
function checkPointer(c, line, n) {
  if (!(c.name.startsWith(c.ctx.rulesDir) || c.name.startsWith(c.ctx.areaDir)) || !line.startsWith('|')) return
  const [id = '', rule = ''] = cells(line)
  if (c.ctx.ID_EXACT.test(id) && POINTER.test(rule))
    c.add('pointer-row', n, id, `${id} only points elsewhere; state the rule once, in its home`)
}

/** A tiered file over its word budget. */
function checkBudget(c, text) {
  const { budgets } = c.ctx.cfg
  const own = budgets.files?.[c.name]
  let budget = 0
  if (own !== undefined) budget = own
  else if (c.name === c.ctx.cfg.canon.router) budget = budgets.router
  else if (c.name.startsWith(c.ctx.areaDir) && c.name.endsWith('.md') && basename(c.name) !== 'README.md') budget = budgets.area
  else if (c.ctx.isTier2(c.name)) budget = budgets.tier2
  const count = budget && words(text)
  if (budget && count > budget) c.add('over-budget', 1, 'words', `${count} words; the budget is ${budget}`)
}

const LINE_CHECKS = [checkSpelling, checkHistory, checkPointer]

/** Every check on one file; markdown is read outside its fenced code. */
function checkFile(shared, text) {
  const { ctx, name } = shared
  const md = /\.mdx?$/.test(name)
  const c = {
    ...shared,
    md,
    canon: ctx.isCanon(name),
    record: ctx.records.some((re) => re.test(name)),
    frozen: ctx.frozen.some((re) => re.test(name)),
  }
  const lines = md ? proseLines(text) : text.split('\n').map((l, i) => [l, i + 1])
  const listed = new Set(name === `${ctx.rulesDir}README.md` ? retiredSection(text) : [])
  for (const [line, n] of lines) {
    if (!listed.has(n)) for (const [id] of line.matchAll(ctx.ID)) checkId(c, id, line, n)
    for (const check of LINE_CHECKS) check(c, line, n)
  }
  checkBudget(c, text)
}

/**
 * Every finding in the given files ({ name, text }), as { kind, file, line, key, message }, plus the information-only
 * global candidates. `key` identifies a finding without its line number, so the baseline survives edits nearby.
 */
export function lintCanon(files, cfg = DEFAULTS) {
  const ctx = compile(cfg)
  const findings = []
  const defs = definitions(files, ctx)
  const readme = files.find((f) => f.name === `${ctx.rulesDir}README.md`)?.text ?? ''
  const shared = { ctx, defs, retired: retiredIds(readme, ctx), citedFrom: new Map() }
  const adder = (file) => (kind, line, token, message) =>
    findings.push({ kind, file, line, key: `${kind}|${file}|${token}`, message })

  for (const [id, at] of defs)
    if (at.length > 1) {
      const [file, line] = at[1].split(/:(?=\d+$)/)
      adder(file)('duplicate-id', +line, id, `${id} is defined more than once: ${at.join(', ')}`)
    }

  for (const { name, text } of files) checkFile({ ...shared, name, add: adder(name) }, text)

  const candidates = [...shared.citedFrom]
    .filter(([, areas]) => areas.size >= 3)
    .map(([id, areas]) => ({ id, home: defs.get(id)[0].replace(/:\d+$/, ''), areas: [...areas].sort() }))
    .sort((a, b) => b.areas.length - a.areas.length || a.id.localeCompare(b.id))
  return { findings, candidates, ids: defs.size }
}

/** Counts per key. */
export function tally(findings) {
  const t = {}
  for (const f of findings) t[f.key] = (t[f.key] ?? 0) + 1
  return t
}

/** Findings beyond what the baseline allows: for each key, the ones past its recorded count. */
export function newFindings(findings, baseline) {
  const left = { ...baseline }
  return findings.filter((f) => {
    if ((left[f.key] ?? 0) > 0) {
      left[f.key]--
      return false
    }
    return true
  })
}

/** Keys whose count grew from `before` to `after` (a baseline must only shrink). */
export const grown = (before, after) => Object.keys(after).filter((k) => after[k] > (before[k] ?? 0))

/** The baseline as committed at `ref`, or null when it has none there. */
function baselineAt(root, ref, path) {
  try {
    return JSON.parse(git(root, 'show', `${ref}:${path}`))
  } catch {
    return null
  }
}

/** Problems for a landing: findings past the baseline, and baseline keys that grew since `base`. */
export function landingProblems(root, cfg, findings, base, path = cfg.canon.baseline) {
  const file = join(root, path)
  const baseline = existsSync(file) ? JSON.parse(readFileSync(file, 'utf8')) : {}
  const problems = newFindings(findings, baseline).map((f) => `${f.file}:${f.line}: ${f.message}`)
  const before = base && baselineAt(root, base, path)
  if (before)
    for (const k of grown(before, baseline))
      problems.push(`${path}: "${k}" grew; the baseline only shrinks (fix the finding instead)`)
  return problems
}

/** Reads the product's text files and lints them. */
export function lintProject(root, cfg) {
  const ctx = compile(cfg)
  const names = projectFiles(root).filter((f) => TEXT.test(f) && !ctx.skip.some((re) => re.test(f)))
  const files = names.map((name) => ({ name, text: readFileSync(join(root, name), 'utf8') }))
  return { ...lintCanon(files, cfg), files: files.length }
}

function main() {
  const root = process.cwd()
  const cfg = loadConfig(root)
  const args = process.argv.slice(2)
  const { findings, candidates, ids } = lintProject(root, cfg)
  if (args.includes('--json')) return console.log(JSON.stringify({ findings, candidates, ids }, null, 1))
  if (args.includes('--update-baseline')) {
    const file = join(root, cfg.canon.baseline)
    mkdirSync(dirname(file), { recursive: true })
    writeFileSync(file, `${JSON.stringify(Object.fromEntries(Object.entries(tally(findings)).sort()), null, 2)}\n`)
    return console.log(`canon-lint: baseline recorded, ${findings.length} known finding(s).`)
  }
  const base = args.includes('--base') && args[args.indexOf('--base') + 1]
  const problems = landingProblems(root, cfg, findings, base)
  if (problems.length) {
    for (const p of problems) console.error(p)
    console.error(`\ncanon-lint: ${problems.length} new problem(s).`)
    process.exitCode = 1
    return
  }
  console.log(
    `canon-lint: ${ids} rule id(s); ${findings.length} known finding(s) in the baseline, none new; ${candidates.length} global candidate(s).`,
  )
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  try {
    main()
  } catch (e) {
    console.error(`canon-lint: ${e.message}`)
    process.exitCode = 2
  }
}

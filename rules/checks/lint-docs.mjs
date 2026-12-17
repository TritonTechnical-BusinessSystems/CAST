#!/usr/bin/env node
// Docs lint: a project's documentation (the router AGENTS.md, the rules files, docs/), checked by the shared linters and the
// small checks of its own:
//   Markdown   markdownlint-cli2 with the standard (docs-lint/markdownlint.jsonc; a project's own config adds to it)
//   prose      Vale with the style (docs-lint/vale/Rules: history wording, dated notes; US spelling when the project asks)
//   links      lychee, offline: every link between the project's own files resolves
//   frontmatter every rules file has `read-when:` and optionally `applies-to:`, nothing else, and it parses (F-KNW-005)
//   index      the router has exactly one line per rules file, carrying its read-when text, and names no file that is not there (F-KNW-006)
//   ids, size  every rule id defined once; every cited id defined and not retired; no struck text; the router and every rules
//              file within the line budget for a file loaded into every session (F-KNW-004)
//   retired    no page names a place that no longer exists (docs.retired lists them)
// Rules files are rules/*.md (the project base copy; rules/README.md is its own index, not a rules file) and docs/rules/*.md
// (the project's own). The linters come from the toolkit (see toolkit.mjs), never from the project.
// Known findings are recorded in a baseline (docs.baseline, default tools/docs-baseline.json) that only shrinks, as the token
// lint's: a project adopting the base records what it has, and every new finding fails.
//   node rules/checks/lint-docs.mjs [--base <ref>]   fail on findings not in the baseline (and, with --base, a baseline that grew)
//   node rules/checks/lint-docs.mjs --update-baseline   record today's findings (only after fixing, or when adopting)
//   node rules/checks/lint-docs.mjs --json              every finding, as JSON
import { spawnSync } from 'node:child_process'
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { landingProblems, tally } from './baseline.mjs'
import { loadConfig } from './config.mjs'
import { projectFiles } from './files.mjs'
import { INSTALL_COMMAND, loadToolkit, toolsDir } from './toolkit.mjs'

const here = (p) => fileURLToPath(new URL(p, import.meta.url))
const ID = /\b[A-Z]-[A-Z]{3}-\d{3}\b/g
const FENCE = /^\s*(```|~~~)/

/** The project's documentation files: the router, and the Markdown under the documentation folders. */
export function docFiles(root, cfg) {
  return projectFiles(root)
    .filter((f) => f === cfg.docs.router || (/\.mdx?$/.test(f) && cfg.docs.dirs.some((d) => f.startsWith(`${d}/`))))
    .filter((f) => !cfg.docs.skip.some((x) => new RegExp(x).test(f)))
    .sort()
}

/** The rules files among a set of paths: rules/*.md (the base copy, minus its own index) and docs/rules/*.md (the project's own). */
export const rulesFiles = (files) => files.filter((f) => /^(?:docs\/)?rules\/[^/]+\.md$/.test(f) && f !== 'rules/README.md').sort()

/** Each line outside fenced code, with its number, inline code removed (quoted code is a mention, not a use). */
function prose(text) {
  const out = []
  let inFence = false
  text.split('\n').forEach((line, i) => {
    if (FENCE.test(line)) { inFence = !inFence; return }
    if (!inFence) out.push([i + 1, line.replace(/`[^`]*`/g, '')])
  })
  return out
}

/** Where a line defines a rule id: `**X-XXX-NNN**` opening a line, or the first cell of a table row. */
const definedOn = (line) => (line.match(/^\s*(?:[-*]\s+)?\*\*([A-Z]-[A-Z]{3}-\d{3})\*\*/) || line.match(/^\|\s*([A-Z]-[A-Z]{3}-\d{3})\s*\|/))?.[1]

/** Rule ids defined in a set of files: { id: { file, line, retired } }, and the duplicates found on the way. */
export function definitions(texts) {
  const defs = {}
  const findings = []
  for (const [file, text] of Object.entries(texts))
    for (const [line, content] of prose(text)) {
      const id = definedOn(content)
      if (!id) continue
      if (defs[id]) findings.push({ file, line, check: 'ids', message: `${id} is defined twice (first at ${defs[id].file}:${defs[id].line})` })
      else defs[id] = { file, line, retired: /\(retired\)|\bretired\b/i.test(content) }
    }
  return { defs, findings }
}

/** The rule ids a project may cite from outside it, from their pages (RULES_IDS: folders joined by ':', each folder's *.md read);
 *  null when RULES_IDS is not set or names no folder. */
export function externalIds(env = process.env) {
  const found = (env.RULES_IDS ?? '').split(':').filter((d) => d && existsSync(d))
  if (!found.length) return null
  const texts = Object.fromEntries(found.flatMap((d) => readdirSync(d).filter((f) => f.endsWith('.md')).map((f) => [join(d, f), readFileSync(join(d, f), 'utf8')])))
  return definitions(texts).defs
}

/** The ids, struck-text and size findings for a set of files (no standard tool does this). Ids defined in the files count as
 *  defined; others are looked up in `external` (see externalIds). */
export function lintIds(texts, cfg, external = externalIds()) {
  const own = new RegExp(cfg.docs.idPattern)
  const { defs, findings } = definitions(texts)
  for (const [file, text] of Object.entries(texts)) {
    const loaded = file === cfg.docs.router || rulesFiles([file]).length > 0
    const lines = text.replace(/\n$/, '').split('\n').length
    if (loaded && lines > cfg.docs.lines)
      findings.push({ file, line: 1, check: 'size', message: `${lines} lines; a file the AI loads in every session stays within ${cfg.docs.lines} (F-KNW-004): move the rest to a rules file or to docs/` })
    for (const [line, content] of prose(text)) {
      // a decision record is where history belongs (F-KNW-015): its context may show what was struck
      if (!/(^|\/)docs\/decisions\//.test(file) && /~~[^~]+~~/.test(content)) findings.push({ file, line, check: 'history', message: 'struck text: delete what is no longer true; the history is in git' })
      if (definedOn(content)) continue
      for (const id of content.match(ID) ?? []) {
        const known = defs[id] ?? external?.[id]
        if (!known && !external && !own.test(id)) continue // no outside ids on this machine (RULES_IDS): they are checked where they are set
        if (!known) findings.push({ file, line, check: 'ids', message: `${id} is cited but not defined: define it in this project's rules, or fix the id` })
        else if (known.retired) findings.push({ file, line, check: 'ids', message: `${id} is retired: cite the rule that replaced it` })
      }
    }
  }
  return findings
}

/** Every mention of a retired place (docs.retired), code included: a path in backticks is still where a reader goes. */
export function lintRetired(texts, cfg) {
  const findings = []
  const retired = (cfg.docs.retired ?? []).map((r) => ({ rx: new RegExp(r.pattern), instead: r.instead }))
  for (const [file, text] of Object.entries(texts))
    text.split('\n').forEach((content, i) => {
      for (const r of retired)
        if (r.rx.test(content))
          findings.push({ file, line: i + 1, check: 'retired', message: `names a place that no longer exists (${r.rx.source}); point to ${r.instead}, or delete the page if it is a finished plan (git keeps it)` })
    })
  return findings
}

const FRONTMATTER = /^---\n([\s\S]*?)\n---\n/
const KEYS = ['read-when', 'applies-to']

/** A rules file's `read-when:` text, from its frontmatter; null when it has none. */
export function readWhenOf(text) {
  const line = text.match(FRONTMATTER)?.[1].split('\n').find((l) => l.startsWith('read-when:'))
  if (!line) return null
  const v = line.slice('read-when:'.length).trim()
  if (v.startsWith('"')) {
    try {
      return JSON.parse(v) || null // a double-quoted YAML string with JSON's escapes
    } catch {
      return v.slice(1, -1) || null
    }
  }
  return v.replace(/^'(.*)'$/, (_, x) => x.replaceAll("''", "'")) || null
}

/** Every rules file's frontmatter parses and has `read-when:` (one line, required) and optionally `applies-to:` (a list of globs),
 * no other key (F-KNW-005): a loader that cannot parse it loads the file in every session, as if it had no `applies-to:`. */
export function lintFrontmatter(texts, parse) {
  const findings = []
  const found = (f, message) => findings.push({ file: f, line: 1, check: 'frontmatter', message: `${message} (F-KNW-005)` })
  for (const f of rulesFiles(Object.keys(texts))) {
    const fm = texts[f].match(FRONTMATTER)
    if (!fm) {
      found(f, 'a rules file starts with frontmatter holding `read-when:`, the line the router index carries')
      continue
    }
    let v
    try {
      v = parse(fm[1])
      if (!v || typeof v !== 'object' || Array.isArray(v)) throw new Error('it is not a set of keys')
    } catch (e) {
      found(f, `the frontmatter does not parse (${e.message.split('\n')[0]}): fix it, or the file loads in every session`)
      continue
    }
    for (const k of Object.keys(v).filter((k) => !KEYS.includes(k)))
      found(f, `the frontmatter has the key ${k}: a rules file's frontmatter has only ${KEYS.join(' and ')}`)
    if (typeof v['read-when'] !== 'string' || !v['read-when'].trim() || v['read-when'].trim().includes('\n'))
      found(f, '`read-when:` is missing or not one line of text: say in one line when to read this file')
    if ('applies-to' in v && !(Array.isArray(v['applies-to']) && v['applies-to'].every((g) => typeof g === 'string')))
      found(f, '`applies-to:` is not a list of globs')
  }
  return findings
}

const named = (f) => new RegExp(`(?<![\\w./-])${f.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}(?![\\w-])`)
const RULES_PATH = /(?<![\w./-])(?:docs\/)?rules\/[A-Za-z0-9._-]+\.md(?![\w-])/g

/** The router's index (F-KNW-006): the router (cfg.docs.router) has exactly one line naming each rules file by its path from the
 * root, carrying that file's read-when text; no line names a rules file that is not there. */
export function lintIndex(texts, cfg) {
  const name = cfg.docs.router
  const router = texts[name]
  const rules = rulesFiles(Object.keys(texts))
  if (!rules.length && router === undefined) return []
  if (router === undefined) return [{ file: name, line: 1, check: 'index', message: `there are rules files but no ${name} at the root to index them (F-KNW-006): add it with one line per rules file` }]
  const findings = []
  const lines = router.split('\n')
  for (const f of rules) {
    const readWhen = readWhenOf(texts[f])
    const at = lines.flatMap((l, i) => (named(f).test(l) ? [i] : []))
    if (at.length !== 1) findings.push({ file: name, line: (at[1] ?? 0) + 1, check: 'index', message: `${f} has ${at.length} lines in ${name} naming it; it needs exactly one, carrying its read-when text (F-KNW-006)` })
    else if (readWhen && !lines[at[0]].includes(readWhen)) findings.push({ file: name, line: at[0] + 1, check: 'index', message: `the line for ${f} does not carry its read-when text ("${readWhen.slice(0, 60)}"): copy it from the file's frontmatter (F-KNW-006)` })
  }
  lines.forEach((l, i) => {
    for (const [path] of l.matchAll(RULES_PATH))
      if (path !== 'rules/README.md' && !rules.includes(path)) findings.push({ file: name, line: i + 1, check: 'index', message: `${path} is named in ${name} but there is no such rules file: delete the line or add the file (F-KNW-006)` })
  })
  return findings
}

/** The toolkit, or a clear error saying how to install it. */
async function toolkit() {
  const dir = toolsDir()
  const tools = await loadToolkit(dir)
  if (tools?.markdownlint && tools.yaml && existsSync(tools.bin('vale')) && existsSync(tools.bin('lychee'))) return tools
  throw new Error(`the rules toolkit is not installed at ${dir}: install it with  ${INSTALL_COMMAND}  (or set RULES_TOOLS to a folder that has it)`)
}

async function markdown(tools, root, files) {
  const findings = []
  const config = JSON.parse(readFileSync(here('./docs-lint/markdownlint.jsonc'), 'utf8').replace(/^\s*\/\/.*$/gm, ''))
  await tools.markdownlint({
    directory: root, argv: files, noGlobs: true, optionsDefault: config,
    logMessage: () => {},
    logError: (msg) => {
      const m = msg.match(/^(.+?):(\d+)(?::\d+)?(?: error)? (\S+) (.*)$/)
      if (m) findings.push({ file: m[1], line: Number(m[2]), check: `markdownlint ${m[3].split('/')[0]}`, message: m[4] })
    },
  })
  return findings
}

function vale(tools, root, files, cfg) {
  const dir = mkdtempSync(join(tmpdir(), 'rules-vale-'))
  try {
    const ini = join(dir, '.vale.ini')
    writeFileSync(ini, [`StylesPath = ${here('./docs-lint/vale')}`, 'MinAlertLevel = warning', '[*.{md,mdx}]', 'BasedOnStyles = Rules',
      `Rules.Spelling = ${cfg.language.spelling === 'en-US' ? 'YES' : 'NO'}`,
      // a decision record's context is where history belongs (F-KNW-015, F-KNW-016)
      '[{docs/decisions/*.md,*/docs/decisions/*.md}]', 'Rules.History = NO', 'Rules.WasNote = NO', 'Rules.DatedNote = NO', ''].join('\n'))
    const r = spawnSync(tools.bin('vale'), ['--config', ini, '--no-exit', '--output', 'JSON', ...files], { cwd: root, encoding: 'utf8', maxBuffer: 64 << 20 })
    if (r.status !== 0) throw new Error(`vale failed: ${(r.stderr || r.stdout).trim().slice(-400)}`)
    return Object.entries(JSON.parse(r.stdout || '{}')).flatMap(([file, alerts]) =>
      alerts.map((a) => ({ file, line: a.Line, check: a.Check, message: a.Message })))
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
}

function links(tools, root, files) {
  const r = spawnSync(tools.bin('lychee'), ['--offline', '--no-progress', '--format', 'json', '--root-dir', root, ...files],
    { cwd: root, encoding: 'utf8', maxBuffer: 64 << 20 })
  if (r.status !== 0 && r.status !== 2) throw new Error(`lychee failed: ${(r.stderr || '').trim().slice(-400)}`)
  const report = JSON.parse(r.stdout || '{}')
  return Object.entries(report.error_map ?? report.fail_map ?? {}).flatMap(([file, fails]) =>
    fails.map((f) => ({ file: file.replace(`${root}/`, ''), line: 0, check: 'links', message: `${f.url}: ${f.status?.text ?? f.status ?? 'broken'}` })))
}

/** Documentation files whose frontmatter does not parse, other than rules files (lintFrontmatter reports those): one finding each,
 *  and they are kept from Vale, which stops at the first such file instead of reading the rest. */
export function unreadable(texts, parse) {
  const rules = new Set(rulesFiles(Object.keys(texts)))
  return Object.entries(texts).flatMap(([file, text]) => {
    const fm = text.match(FRONTMATTER)
    if (!fm) return []
    try {
      parse(fm[1])
      return []
    } catch (e) {
      return rules.has(file) ? [{ file, skip: true }] : [{ file, line: 1, check: 'frontmatter', message: `the frontmatter does not parse (${e.message.split('\n')[0]}): quote a value that holds ": "` }]
    }
  })
}

/** The files Vale reads: not the project base copy (rules/*.md, the base's own words, checked where the base is written) and not
 *  a file whose frontmatter does not parse. */
export const valeFiles = (files, broken) => files.filter((f) => !/^rules\//.test(f) && !broken.has(f))

export async function lintDocs(root, cfg = loadConfig(root)) {
  const files = docFiles(root, cfg)
  if (!files.length) return []
  const texts = Object.fromEntries(files.map((f) => [f, readFileSync(join(root, f), 'utf8')]))
  const tools = await toolkit()
  const bad = unreadable(texts, tools.yaml)
  const prose = valeFiles(files, new Set(bad.map((b) => b.file)))
  return [...(await markdown(tools, root, files)), ...(prose.length ? vale(tools, root, prose, cfg) : []), ...links(tools, root, files), ...lintIds(texts, cfg), ...lintRetired(texts, cfg), ...lintIndex(texts, cfg), ...lintFrontmatter(texts, tools.yaml), ...bad.filter((b) => !b.skip)]
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  const root = process.cwd()
  const args = process.argv.slice(2)
  try {
    const cfg = loadConfig(root)
    const found = (await lintDocs(root, cfg)).map((f) => ({ ...f, key: `${f.file}  ${f.check}  ${f.message}` }))
    if (args.includes('--json')) console.log(JSON.stringify(found, null, 2))
    else if (args.includes('--update-baseline')) {
      const file = join(root, cfg.docs.baseline)
      mkdirSync(dirname(file), { recursive: true })
      writeFileSync(file, `${JSON.stringify(Object.fromEntries(Object.entries(tally(found)).sort()), null, 2)}\n`)
      console.log(`docs lint: baseline recorded, ${found.length} known finding(s).`)
    } else {
      const base = args.includes('--base') && args[args.indexOf('--base') + 1]
      const problems = landingProblems(root, found, base, cfg.docs.baseline, (f) => `${f.file}:${f.line}  ${f.check}  ${f.message}`)
      if (problems.length) {
        for (const p of problems) console.log(p)
        console.error(`docs lint: ${problems.length} new finding(s)`)
        process.exit(1)
      }
      console.log(`docs lint: ok${found.length ? `; ${found.length} known finding(s) in the baseline, none new` : ''}`)
    }
  } catch (e) {
    console.error(`docs lint: ${e.message}`)
    process.exit(2)
  }
}

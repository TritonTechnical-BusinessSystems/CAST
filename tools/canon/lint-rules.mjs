#!/usr/bin/env node
// Rules lint: keeps the rule tables (one rule, one id, one place) from drifting. Fails on a duplicate rule id (across
// the rules folder and the area folder), an id that does not match the configured shape, a rules-file row whose status
// is not an allowed one, a table header that differs from its folder's standard one, a rules file with no entry in the
// rules README, or a configured forbidden pattern (rules.forbidden in canon.config.json). Quoted code is a mention, not
// a use, so a forbidden pattern ignores it. An area file's table is `| id | rule | enforced by |`; a rule there that is
// not decided starts with "(proposed)" or "(open)".
import { existsSync, readdirSync, readFileSync } from 'node:fs'
import { join, posix } from 'node:path'
import { fileURLToPath } from 'node:url'
import { DEFAULTS, loadConfig } from './config.mjs'

const SEPARATOR = /^\|(?:\s*:?-+:?\s*\|)+$/

/** The cells of a table row, splitting on pipes that are not escaped. */
const cells = (line) =>
  line
    .trim()
    .replace(/^\||\|$/g, '')
    .split(/(?<!\\)\|/)
    .map((c) => c.trim())

function settings(cfg) {
  const r = cfg.rules
  return {
    ...r,
    id: new RegExp(r.idPattern),
    forbidden: r.forbidden.map((f) => ({
      re: new RegExp(f.pattern, f.flags ?? ''),
      unless: f.unlessRowMatches ? new RegExp(f.unlessRowMatches) : null,
      message: f.message,
    })),
  }
}

/** The forbidden text used on a line, outside quoted code and unless the line is excepted: [match, message] or null. */
function forbiddenIn(line, s) {
  const prose = line.replace(/`[^`]*`/g, '')
  for (const f of s.forbidden) {
    if (f.unless?.test(line)) continue
    const m = f.re.exec(prose)
    if (m) return [m[0], f.message]
  }
  return null
}

/** Problems in one rule row; `seen` maps each id to where it was first used. */
function rowProblems(line, at, seen, area, s) {
  const [id, rule, status] = cells(line)
  const problems = []
  const mark = area && rule.match(/^\(([a-z]+)\)/)?.[1]
  if (mark && !s.areaMarks.includes(mark)) problems.push(`${at}: "(${mark})" must be (${s.areaMarks.join(') or (')})`)
  if (!s.id.test(id)) problems.push(`${at}: id "${id}" does not match ${s.idPattern}`)
  if (!area && !s.statuses.includes(status))
    problems.push(`${at}: status "${status}" is not one of ${s.statuses.join(', ')}`)
  if (seen.has(id)) problems.push(`${at}: ${id} is already used at ${seen.get(id)}`)
  else seen.set(id, at)
  return problems
}

/** Problems in one file's lines. The first table line after prose is a header; the rest are rows. */
function fileProblems(name, text, seen, s, area = false) {
  const header = area ? s.areaHeader : s.header
  const problems = []
  let inTable = false
  text.split('\n').forEach((line, i) => {
    const at = `${name}:${i + 1}`
    const hit = forbiddenIn(line, s)
    if (hit) problems.push(`${at}: "${hit[0]}"${hit[1] ? ` (${hit[1]})` : ' is not allowed here'}`)
    const isTable = line.startsWith('|')
    if (!isTable || SEPARATOR.test(line.trim())) {
      inTable = isTable
      return
    }
    if (inTable) problems.push(...rowProblems(line, at, seen, area, s))
    else if (line.trim() !== header) problems.push(`${at}: table header must be "${header}"`)
    inTable = true
  })
  return problems
}

/**
 * Problems in the rules files ({ name, text }, names relative to the rules folder), the README that indexes them and
 * the area files, as "file:line: message".
 */
export function lintRules(files, readme, areaFiles = [], cfg = DEFAULTS) {
  const s = settings(cfg)
  const seen = new Map()
  const problems = [
    ...files.flatMap(({ name, text }) => [
      ...(name === 'README.md' || readme.includes(`(${name})`) ? [] : [`${name}: no entry in README.md`]),
      ...fileProblems(name, text, seen, s),
    ]),
    ...areaFiles.flatMap(({ name, text }) => fileProblems(name, text, seen, s, true)),
  ]
  return { problems, ids: seen.size }
}

const read = (dir, prefix = '', skipReadme = false) =>
  existsSync(dir)
    ? readdirSync(dir)
        .filter((f) => f.endsWith('.md'))
        .filter((f) => !skipReadme || f !== 'README.md')
        .map((name) => ({ name: prefix + name, text: readFileSync(join(dir, name), 'utf8') }))
    : []

/** Lints a product's rules folders. */
export function lintProject(root, cfg) {
  const dir = cfg.rules.dir
  const files = read(join(root, dir))
  const rel = posix.relative(dir, cfg.rules.areaDir)
  const areas = read(join(root, cfg.rules.areaDir), `${rel}/`, true)
  const readme = files.find((f) => f.name === 'README.md')?.text ?? ''
  return { ...lintRules(files, readme, areas, cfg), dir, count: files.length + areas.length }
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  try {
    const cfg = loadConfig(process.cwd())
    const { problems, ids, dir, count } = lintProject(process.cwd(), cfg)
    if (problems.length) {
      for (const p of problems) console.error(`${dir}/${p}`)
      console.error(`\nrules-lint: ${problems.length} problem(s). See ${dir}/README.md.`)
      process.exit(1)
    }
    console.log(`rules-lint: ${ids} rule(s) in ${count} file(s), clean.`)
  } catch (e) {
    console.error(`rules-lint: ${e.message}`)
    process.exit(2)
  }
}

#!/usr/bin/env node
// Register lint: keeps CAST's rule tables (one rule, one id, one place) from drifting. Fails on a duplicate rule
// id (across docs/rules/register), an id not shaped R-XXX-NNN, a register row whose status is not an
// allowed one, a table header that differs from its folder's standard one, or a register file with no entry in its README.
// An area file's table is `| id | rule | enforced by |`; a rule there that is not decided starts with "(proposed)" or "(open)".
//   node scripts/lint-register.mjs
import { existsSync, readdirSync, readFileSync } from 'node:fs'
import { join, posix } from 'node:path'
import { fileURLToPath } from 'node:url'

export const REGISTER = {
  dir: 'docs/rules/register',
  areaDir: 'docs/rules/register',
  id: /^R-[A-Z]{3}-\d{3}$/,
  idPattern: '^R-[A-Z]{3}-\\d{3}$',
  statuses: ['decided', 'accepted', 'proposed', 'open', 'retired'],
  header: '| id | rule | status | decided | why | enforced by | reviewed |',
  areaHeader: '| id | rule | enforced by |',
  areaMarks: ['proposed', 'open'],
}

const SEPARATOR = /^\|(?:\s*:?-+:?\s*\|)+$/

/** The cells of a table row, splitting on pipes that are not escaped. */
const cells = (line) =>
  line
    .trim()
    .replace(/^\||\|$/g, '')
    .split(/(?<!\\)\|/)
    .map((c) => c.trim())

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
export function lintRules(files, readme, areaFiles = [], s = REGISTER) {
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

/** Lints CAST's register and area files. */
export function lintProject(root) {
  const files = read(join(root, REGISTER.dir))
  const areas = read(join(root, REGISTER.areaDir), `${posix.relative(REGISTER.dir, REGISTER.areaDir)}/`, true)
  const readme = files.find((f) => f.name === 'README.md')?.text ?? ''
  return { ...lintRules(files, readme, areas), count: files.length + areas.length }
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const { problems, ids, count } = lintProject(process.cwd())
  if (problems.length) {
    for (const p of problems) console.error(`${REGISTER.dir}/${p}`)
    console.error(`\nregister lint: ${problems.length} problem(s). See ${REGISTER.dir}/README.md.`)
    process.exit(1)
  }
  console.log(`register lint: ${ids} rule(s) in ${count} file(s), clean.`)
}

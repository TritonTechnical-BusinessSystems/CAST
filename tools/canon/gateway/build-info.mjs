// Version and build numbering. build-info.json at the product root is the one source.
// Version: MAJOR.MINOR.PATCH (`versionParts`, three by default; four for a product that keeps CORRECTION), shown without trailing
// zeros (never fewer than MAJOR.MINOR). Build: see parseBuild below. Settings: canon.config.json, key "gateway" (versionParts, buildDigits for
// reading earlier builds, buildFile).
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { DEFAULTS, loadConfig } from '../config.mjs'

export const LEVELS = ['major', 'minor', 'patch', 'correction']
const parts = (opts) => opts.versionParts ?? DEFAULTS.gateway.versionParts
const digits = (opts) => opts.buildDigits ?? DEFAULTS.gateway.buildDigits

/** A version as an array of `versionParts` integers; two or more parts may be given, the rest are zero. A version written with more
 *  parts than the product now uses (the earlier four, MAJOR.MINOR.PATCH.CORRECTION) reads with the extra parts added into its last one,
 *  so 0.26.0.3 reads as 0.26.3 and nothing ever reads lower than it was (canon F-REL-001; the owner, 2026-11-17). */
export function parseVersion(v, opts = {}) {
  const n = parts(opts)
  const p = String(v).split('.').map(Number)
  if (p.length < 2 || p.length > 4 || p.some((x, i) => !Number.isInteger(x) || x < 0 || String(v).split('.')[i] === ''))
    throw new Error(`bad version "${v}"`)
  while (p.length > n) p[n - 1] += p.pop()
  while (p.length < n) p.push(0)
  return p
}
export const formatVersion = (p) => p.join('.')
/** The display form: trailing zeros dropped, never fewer than two parts (0.5.1.0 -> 0.5.1, 1.0.0.0 -> 1.0). */
export function showVersion(v, opts = {}) {
  const p = parseVersion(v, opts)
  while (p.length > 2 && p[p.length - 1] === 0) p.pop()
  return p.join('.')
}
export function compareVersions(a, b, opts = {}) {
  const x = parseVersion(a, opts)
  const y = parseVersion(b, opts)
  for (let i = 0; i < x.length; i++) if (x[i] !== y[i]) return x[i] - y[i]
  return 0
}
/** Raises one level and resets the levels below it to 0. A level below the product's last part (correction, in three parts) raises
 *  the last part: a correction is a patch there. */
export function bumpVersion(v, level, opts = {}) {
  let i = LEVELS.indexOf(level)
  if (i < 0) throw new Error(`level must be one of ${LEVELS.slice(0, parts(opts)).join(', ')}`)
  i = Math.min(i, parts(opts) - 1)
  const p = parseVersion(v, opts)
  p[i] += 1
  for (let j = i + 1; j < p.length; j++) p[j] = 0
  return formatVersion(p)
}
// Build: YYMMDD and a three-digit sequence that restarts each day: 261117001 is the first build of 17 November 2026 (canon
// F-REL-005; the owner, 2026-11-16). All digits and always nine of them, so builds compare as numbers and as text alike, and fit a store's
// whole-number build field. Builds in the earlier forms are still read, and are older than any build in this one: YYMM and
// `buildDigits` digits (26110228), then for one day YY, a month letter and DD (26K17001).
const RANK = { month: 0, letter: 1, day: 2 }

/** A build's parts: { kind, key, seq }: 'day' for 261117001 (key YYMMDD), 'letter' for 26K17001, 'month' for 26110228 (key YYMM). */
export function parseBuild(b, opts = {}) {
  const s = String(b)
  const day = /^(\d{2})(\d{2})(\d{2})(\d{3})$/.exec(s)
  if (day) {
    if (+day[2] < 1 || +day[2] > 12 || +day[3] < 1 || +day[3] > 31) throw new Error(`bad build "${b}" (no such month or day)`)
    return { kind: 'day', key: day[1] + day[2] + day[3], seq: +day[4] }
  }
  const letter = /^(\d{2})([A-L])(\d{2})(\d{3})$/.exec(s)
  if (letter) return { kind: 'letter', key: letter[1] + letter[2] + letter[3], seq: +letter[4] }
  const d = digits(opts)
  const m = new RegExp(`^(\\d{2})(\\d{2})(\\d{${d}})$`).exec(s)
  if (!m || +m[2] < 1 || +m[2] > 12) throw new Error(`bad build "${b}" (want YYMMDD and three digits, e.g. 261117001)`)
  return { kind: 'month', key: m[1] + m[2], seq: +m[3] }
}
/** Today's build prefix: 261117 for 17 November 2026 (UTC). */
export const buildDay = (now = new Date()) => {
  const p = (x) => String(x).padStart(2, '0')
  return p(now.getUTCFullYear() % 100) + p(now.getUTCMonth() + 1) + p(now.getUTCDate())
}
/** The next build after `b` on `now`: seq + 1 within the same day, 001 on a later day or after a build in an earlier form (never below
 *  `b`, even with the clock behind it). */
export function nextBuild(b, now = new Date(), opts = {}) {
  const cur = parseBuild(b, opts)
  const today = buildDay(now)
  if (cur.kind !== 'day' || today > cur.key) return `${today}001`
  if (cur.seq >= 999) throw new Error(`build ${b} is the last of its day`)
  return `${cur.key}${String(cur.seq + 1).padStart(3, '0')}`
}
/** Negative, 0 or positive as `a` is older than, the same as or newer than `b`; the earlier forms are older than any build in this one. */
export function compareBuilds(a, b, opts = {}) {
  const x = parseBuild(a, opts)
  const y = parseBuild(b, opts)
  if (x.kind !== y.kind) return RANK[x.kind] - RANK[y.kind]
  if (x.kind === 'letter') return String(a) < String(b) ? -1 : String(a) > String(b) ? 1 : 0
  return Number(a) - Number(b)
}
export const formatInfo = (info) => `${JSON.stringify({ version: info.version, build: info.build }, null, 2)}\n`
export const readInfo = (root, cfg) => JSON.parse(readFileSync(join(root, cfg.gateway.buildFile), 'utf8'))

// `node tools/canon/gateway/build-info.mjs version|build` prints one number of build-info.json (version in its shown form).
if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const what = process.argv[2]
  if (what !== 'version' && what !== 'build') {
    console.error('usage: build-info.mjs version|build')
    process.exit(2)
  }
  const cfg = loadConfig(process.cwd())
  const info = readInfo(process.cwd(), cfg)
  console.log(what === 'version' ? showVersion(info.version, cfg.gateway) : info.build)
}

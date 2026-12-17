#!/usr/bin/env node
// Installs the toolkit the checks run (see ../toolkit.mjs for where): the npm linters from the lockfile, then the Vale and lychee
// programs at the versions pinned in pins.json, each download checked against its pinned sha256. A marker is written last, so a
// second run with nothing changed does nothing. Plain Node, no dependencies: it runs before anything else is installed.
//   node rules/checks/tools/install.mjs
import { spawnSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import { chmodSync, copyFileSync, existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { toolkitVersion, toolsDir } from '../toolkit.mjs'

const SOURCE = fileURLToPath(new URL('.', import.meta.url))
const FILES = ['package.json', 'package-lock.json', 'index.mjs']
const MARKER = 'installed.json'
const PROGRAMS = ['vale', 'lychee']

const sha256 = (data) => createHash('sha256').update(data).digest('hex')
const readJson = (file) => JSON.parse(readFileSync(file, 'utf8'))

/** The pins entry's key for this machine: linux-x64, linux-arm64, darwin-x64 or darwin-arm64. */
const platformKey = () => `${process.platform}-${process.arch}`

/** What an installed folder must say it holds for a second run to do nothing. */
const wanted = (pins) => ({
  toolkit: toolkitVersion(),
  lockfile: sha256(readFileSync(join(SOURCE, 'package-lock.json'))),
  ...Object.fromEntries(PROGRAMS.map((p) => [p, pins[p].version])),
})

const isCurrent = (dir, want) => {
  try {
    const have = readJson(join(dir, MARKER))
    return Object.entries(want).every(([k, v]) => have[k] === v) && PROGRAMS.every((p) => existsSync(join(dir, 'bin', p)))
  } catch {
    return false
  }
}

function npmCi(dir) {
  // The npm that came with the running node, so the install and the checks use the same node.
  const bin = dirname(process.execPath)
  const r = spawnSync(join(bin, 'npm'), ['ci', '--omit=dev', '--no-audit', '--no-fund', '--loglevel=error'], {
    cwd: dir, stdio: 'inherit', env: { ...process.env, PATH: `${bin}:${process.env.PATH ?? ''}` },
  })
  if (r.status !== 0) throw new Error(`npm ci failed in ${dir}${r.error ? `: ${r.error.message}` : ''}`)
}

async function download(name, pin, dir) {
  const response = await fetch(pin.url)
  if (!response.ok) throw new Error(`${name}: ${pin.url} answered ${response.status}`)
  const data = Buffer.from(await response.arrayBuffer())
  const got = sha256(data)
  if (got !== pin.sha256) throw new Error(`${name}: the download from ${pin.url} has sha256 ${got}, not the pinned ${pin.sha256}: nothing was installed from it`)
  const work = mkdtempSync(join(tmpdir(), 'rules-tools-'))
  try {
    const archive = join(work, 'archive.tar.gz')
    writeFileSync(archive, data)
    const out = join(work, 'out')
    mkdirSync(out)
    const r = spawnSync('tar', ['-xzf', archive, '-C', out], { encoding: 'utf8' })
    if (r.status !== 0) throw new Error(`${name}: could not unpack the archive with tar: ${r.error?.message ?? r.stderr.trim()}`)
    const found = [out, ...readdirSync(out, { withFileTypes: true }).filter((e) => e.isDirectory()).map((e) => join(out, e.name))]
      .map((d) => join(d, name)).find((f) => existsSync(f))
    if (!found) throw new Error(`${name}: the archive has no ${name} program`)
    const target = join(dir, 'bin', name)
    copyFileSync(found, target)
    chmodSync(target, 0o755)
  } finally {
    rmSync(work, { recursive: true, force: true })
  }
}

async function main() {
  const dir = resolve(toolsDir())
  const pins = readJson(join(SOURCE, 'pins.json'))
  const want = wanted(pins)
  if (isCurrent(dir, want)) return console.log(`rules toolkit ${want.toolkit}: already installed at ${dir}`)
  const key = platformKey()
  for (const p of PROGRAMS)
    if (!pins[p].platforms[key]) throw new Error(`${p} has no pinned download for ${key} (it has ${Object.keys(pins[p].platforms).join(', ')})`)
  console.log(`rules toolkit ${want.toolkit}: installing into ${dir}`)
  mkdirSync(join(dir, 'bin'), { recursive: true })
  if (dir !== resolve(SOURCE)) for (const f of FILES) copyFileSync(join(SOURCE, f), join(dir, f))
  for (const p of PROGRAMS) {
    console.log(`${p} ${pins[p].version} (${key})`)
    await download(p, pins[p].platforms[key], dir)
  }
  npmCi(dir)
  writeFileSync(join(dir, MARKER), `${JSON.stringify(want, null, 2)}\n`)
  console.log(`rules toolkit ${want.toolkit}: installed`)
}

try {
  await main()
} catch (e) {
  console.error(`install: ${e.message}`)
  process.exit(1)
}

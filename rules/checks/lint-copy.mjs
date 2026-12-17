#!/usr/bin/env node
// Copy check: the project base copy in rules/ (its pages and rules/checks/) is not edited by hand. rules/base.json lists every
// file of the copy with its sha256: {"files": {"<path relative to rules/>": "<sha256 hex>"}}. A listed file that is missing or
// different is a finding, and so is a file in rules/ the list does not name. Without rules/base.json there is nothing to compare.
//   node rules/checks/lint-copy.mjs
import { createHash } from 'node:crypto'
import { existsSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { projectFiles } from './files.mjs'

const LIST = 'rules/base.json'
const sha256 = (file) => createHash('sha256').update(readFileSync(file)).digest('hex')

/** The findings for the copy in `root`: [{ file, line, check, message }]. */
export function lintCopy(root = process.cwd()) {
  if (!existsSync(join(root, LIST))) return []
  let listed
  try {
    listed = JSON.parse(readFileSync(join(root, LIST), 'utf8')).files
    if (!listed || typeof listed !== 'object' || Array.isArray(listed)) throw new Error('it has no "files" object')
  } catch (e) {
    return [{ file: LIST, line: 1, check: 'copy', message: `${LIST} does not read (${e.message}): it holds {"files": {"<path>": "<sha256>"}}` }]
  }
  const findings = []
  for (const [path, hash] of Object.entries(listed)) {
    const file = `rules/${path}`
    if (!existsSync(join(root, file))) findings.push({ file, line: 1, check: 'copy', message: `${file} is listed in ${LIST} but missing: restore it from the project base` })
    else if (sha256(join(root, file)) !== hash)
      findings.push({ file, line: 1, check: 'copy', message: `${file} differs from the project base copy it came from: put the change in the project's own rules (docs/rules/), citing the id` })
  }
  for (const file of projectFiles(root, ['rules']))
    if (file !== LIST && !(file.slice('rules/'.length) in listed))
      findings.push({ file, line: 1, check: 'copy', message: `${file} is not in the project base copy (${LIST} does not list it): put your own rules in docs/rules/` })
  return findings
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  const found = lintCopy()
  for (const f of found) console.log(`${f.file}:${f.line}  ${f.check}  ${f.message}`)
  if (found.length) {
    console.error(`copy check: ${found.length} finding(s)`)
    process.exit(1)
  }
  console.log('copy check: ok')
}

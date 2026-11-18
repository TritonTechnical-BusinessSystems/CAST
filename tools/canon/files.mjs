// The product's files: what git tracks plus new files not ignored; every file under the root when there is no git.
import { execFileSync } from 'node:child_process'
import { existsSync, readdirSync } from 'node:fs'
import { join } from 'node:path'

function walk(root, dir = '') {
  return readdirSync(join(root, dir), { withFileTypes: true }).flatMap((e) => {
    const rel = dir ? `${dir}/${e.name}` : e.name
    if (e.name === '.git' || e.name === 'node_modules') return []
    return e.isDirectory() ? walk(root, rel) : [rel]
  })
}

export function projectFiles(root = process.cwd(), paths = []) {
  let list
  try {
    list = execFileSync('git', ['ls-files', '-z', '--cached', '--others', '--exclude-standard', '--', ...paths], {
      cwd: root, encoding: 'utf8', maxBuffer: 64 << 20, stdio: ['ignore', 'pipe', 'ignore'],
    }).split('\0').filter(Boolean)
  } catch {
    list = walk(root).filter((f) => !paths.length || paths.some((p) => f === p || f.startsWith(`${p}/`)))
  }
  return [...new Set(list)].filter((f) => existsSync(join(root, f)))
}

export const git = (root, ...args) => execFileSync('git', args, { cwd: root, encoding: 'utf8', maxBuffer: 64 << 20 })

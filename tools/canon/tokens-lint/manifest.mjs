// The token manifest (<tokens.package>/dist/manifest.json), built on first use and rebuilt when the token source is
// newer, and the questions the linters ask of it. The product root is the working directory.
import { execFileSync } from 'node:child_process'
import { existsSync, readFileSync, statSync } from 'node:fs'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { loadConfig, tokensSource } from '../config.mjs'

const BUILD = fileURLToPath(new URL('../tokens/build.mjs', import.meta.url))
let cached

/** The manifest: { vars, rampPrefixes, breakpoints }, or null when the product has no token source. */
export function getManifest(root = process.cwd()) {
  if (cached !== undefined) return cached
  const cfg = loadConfig(root)
  const source = join(root, tokensSource(cfg))
  const path = join(root, cfg.tokens.package, 'dist', 'manifest.json')
  if (!existsSync(source)) return (cached = null)
  // dist/ is generated, so a stale manifest would report real tokens as unknown.
  if (!existsSync(path) || statSync(source).mtimeMs > statSync(path).mtimeMs)
    execFileSync(process.execPath, [BUILD], { cwd: root, stdio: ['ignore', 'ignore', 'inherit'] })
  cached = JSON.parse(readFileSync(path, 'utf8'))
  return cached
}

/** Number of tokens, or null without a token source. */
export const tokenCount = () => { const m = getManifest(); return m ? Object.keys(m.vars).length : null }
/** The breakpoint values, or null without a token source (the breakpoint check is then skipped). */
export const breakpoints = () => { const m = getManifest(); return m ? new Set(m.breakpoints) : null }

/** Why `var(<name>)` may not appear in app code, or null when it may (always null without a token source). */
export function varProblem(name) {
  const manifest = getManifest()
  if (!manifest) return null
  if (manifest.rampPrefixes.some((prefix) => name.startsWith(prefix))) return null
  const token = manifest.vars[name]
  if (!token)
    return `unknown token ${name}: find the right one in the token reference, or add it to tokens.json if it is genuinely new`
  if (token.layer === 'primitive' && token.type === 'color')
    return `${name} is a color primitive: use its semantic role or the component token`
  return null
}

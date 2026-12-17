// Where the linters the checks run (Stylelint, markdownlint-cli2, js-yaml, and the Vale and lychee programs) are installed.
// They are the toolkit's, never the project's own dependencies, so a project's license policy never judges them.
//   RULES_TOOLS            a folder holding the toolkit (index.mjs and bin/vale, bin/lychee), used as it is
//   otherwise              <XDG_CACHE_HOME or ~/.cache>/rules-tools/<toolkit version>, made by tools/install.mjs
import { existsSync, readFileSync } from 'node:fs'
import { homedir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'

export const INSTALL_COMMAND = 'node rules/checks/tools/install.mjs'

export const toolkitVersion = () => JSON.parse(readFileSync(fileURLToPath(new URL('./tools/package.json', import.meta.url)), 'utf8')).version

/** The folder the toolkit is, or is to be, installed in. */
export const toolsDir = (env = process.env) =>
  env.RULES_TOOLS || join(env.XDG_CACHE_HOME || join(homedir(), '.cache'), 'rules-tools', toolkitVersion())

/** The toolkit module (its linters and `bin(name)`), or null when `dir` holds none. */
export async function loadToolkit(dir = toolsDir()) {
  if (!existsSync(join(dir, 'index.mjs'))) return null
  try {
    return await import(pathToFileURL(join(dir, 'index.mjs')).href)
  } catch {
    return null // reported by the caller as not installed
  }
}

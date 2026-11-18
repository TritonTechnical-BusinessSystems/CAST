// The Stylelint the kit runs: the product's own when it has one, else the box's shared install (FORGE_LINT_DIR, default
// /forge/tools/lint). A tool of the box never becomes a product's dependency, so the product's license policy never judges it.
// null when neither is there.
import { join } from 'node:path'
import { pathToFileURL } from 'node:url'

async function load() {
  try {
    return (await import('stylelint')).default
  } catch {
    // the product has none of its own
  }
  try {
    return (await import(pathToFileURL(join(process.env.FORGE_LINT_DIR || '/forge/tools/lint', 'index.mjs')).href)).default
  } catch {
    return null
  }
}

export default await load()

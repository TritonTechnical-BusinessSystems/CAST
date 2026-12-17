// The Stylelint the checks run: the project's own when it has one, else the toolkit's (see toolkit.mjs). A tool of the toolkit
// never becomes a project's dependency, so the project's license policy never judges it. null when neither is there.
import { loadToolkit } from './toolkit.mjs'

async function load() {
  try {
    return (await import('stylelint')).default
  } catch {
    // the project has none of its own
  }
  return (await loadToolkit())?.default ?? null
}

export default await load()

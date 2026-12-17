// Which changed files are release-affecting: gateway.releasePaths (globs) or, by default, everything except
// docs/**, rules/**, *.md at any depth, and the build file itself.
import { globToRegExp } from '../config.mjs'

export function releaseMatcher(cfg, paths = cfg.gateway.releasePaths) {
  if (paths) {
    const res = paths.map(globToRegExp)
    return (f) => res.some((re) => re.test(f))
  }
  return (f) => !/^(docs|rules)\//.test(f) && !/\.md$/.test(f) && f !== cfg.gateway.buildFile
}
export const touchesRelease = (files, cfg) => files.some(releaseMatcher(cfg))

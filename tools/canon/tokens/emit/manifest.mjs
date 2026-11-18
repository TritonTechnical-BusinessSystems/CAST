// manifest.json: what the token lint needs to know, without importing the token model.
import { cssVarName, rampVarName } from '../model.mjs'
import { generated } from './shared.mjs'

export function manifest(m) {
  const vars = Object.fromEntries(m.keys.map((k) => [cssVarName(k), { key: k, layer: m.all[k].layer, type: m.all[k].type ?? null }]))
  const rampPrefixes = Object.keys(m.ramps).map((name) => rampVarName(name, 0).slice(0, -1))
  const prefix = m.cfg.breakpointPrefix ?? 'breakpoint.'
  const breakpoints = m.primitives.filter((k) => k.startsWith(prefix)).map((k) => m.resolve(k))
  return `${JSON.stringify({ $description: generated(m), vars, rampPrefixes, breakpoints }, null, 2)}\n`
}

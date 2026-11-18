// Helpers every emitter shares.
import { cssVarName, refTarget } from '../model.mjs'

export const generated = (m) => m.cfg.generatedNote ?? 'GENERATED from tokens.json. Do not edit.'

/** Font sizes are authored in px at a 16px root and emitted in rem, so type follows the reader's own setting. */
const toRem = (px) => `${Number((parseFloat(px) / 16).toFixed(5))}rem`

/** A token's value as CSS: a `var()` for a reference, otherwise the literal. */
export function cssValue(m, key, theme = 'default') {
  const raw = m.rawValue(key, theme)
  const target = refTarget(raw)
  if (target) return `var(${cssVarName(target)})`
  // A cubicBezier is authored as its four numbers; CSS needs the function, or every transition using it is dropped.
  const nums = Array.isArray(raw) ? raw : String(raw).split(',')
  if (key.includes('easing') && nums.length === 4 && nums.every((n) => Number.isFinite(Number(n))))
    return `cubic-bezier(${nums.map(Number).join(', ')})`
  return (m.cfg.remPrefixes ?? []).some((p) => key.startsWith(p)) ? toRem(raw) : raw
}

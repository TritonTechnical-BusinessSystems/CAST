// The token model: reads a W3C DTCG token file, flattens it into dotted keys and resolves references per theme.
// Three layers: primitive (everything not under semantic./component.), semantic (roles; the only layer themes
// override) and component. A reference points downward only. validate() reports every breach.
import { ramp } from './color.mjs'

const REFERENCE = /^\{(.+)\}$/
export const isRef = (raw) => REFERENCE.test(raw)
/** The key a reference points at, or undefined when the value is a literal. */
export const refTarget = (raw) => REFERENCE.exec(raw)?.[1]

const layerOf = (key) => (key.startsWith('semantic.') ? 'semantic' : key.startsWith('component.') ? 'component' : 'primitive')

/** Walks a DTCG group depth-first, yielding a token for each `$value`. A group's `$type` applies to its children. */
function* walk(group, path = [], inheritedType) {
  const groupType = group.$type ?? inheritedType
  for (const [name, node] of Object.entries(group)) {
    if (name.startsWith('$')) continue
    const key = [...path, name].join('.')
    if (node.$value === undefined) yield* walk(node, [...path, name], groupType)
    else yield { key, raw: String(node.$value), type: node.$type ?? groupType, description: node.$description, layer: layerOf(key) }
  }
}

/** The CSS custom property for a key. Semantic and component keys drop their layer: `semantic.ink.muted` -> `--ink-muted`. */
export const cssVarName = (key) => `--${key.replace(/^(semantic|component)\./, '').replaceAll('.', '-')}`
export const rampVarName = (name, step) => `--ramp-${name}-${step}`

/** Builds the model from parsed tokens.json and the `tokens` part of the config. */
export function buildModel(source, tcfg = {}) {
  const { themes: themeGroups = {}, contrast = { pairs: [] }, ...layers } = source
  const all = Object.fromEntries([...walk(layers)].map((t) => [t.key, t]))
  const keys = Object.keys(all)
  const inLayer = (layer) => keys.filter((k) => all[k].layer === layer)
  const themes = Object.fromEntries(
    Object.entries(themeGroups)
      .filter(([name]) => !name.startsWith('$'))
      .map(([name, group]) => [name, Object.fromEntries([...walk(group)].map((t) => [t.key, t.raw]))]),
  )
  const m = {
    all, keys, themes, cfg: tcfg,
    primitives: inLayer('primitive'), semantic: inLayer('semantic'), component: inLayer('component'),
    themeNames: ['default', ...Object.keys(themes)],
    pairs: (contrast.pairs ?? []).map((p) => ({ fg: p.fg, bg: p.bg, level: p.level ?? (p.nonText ? 'ui' : 'text') })),
  }
  m.colorPrimitives = m.primitives.filter((k) => all[k].type === 'color')

  m.rawValue = (key, theme = 'default') => {
    if (theme !== 'default' && !themes[theme]) throw new Error(`Unknown theme: ${theme}`)
    const raw = themes[theme]?.[key] ?? all[key]?.raw
    if (raw === undefined) throw new Error(`Unknown token: ${key}`)
    return raw
  }
  /** A token's literal value in a theme, following references. Throws on an unknown key or a cycle. */
  m.resolve = (key, theme = 'default', trail = []) => {
    if (trail.includes(key)) throw new Error(`Circular token reference: ${[...trail, key].join(' -> ')}`)
    const target = refTarget(m.rawValue(key, theme))
    return target ? m.resolve(target, theme, [...trail, key]) : m.rawValue(key, theme)
  }
  m.ramps = {}
  for (const [name, anchors] of Object.entries(tcfg.ramps ?? {}))
    m.ramps[name] = ramp(Object.fromEntries(Object.entries(anchors).map(([step, key]) => [step, m.resolve(key)])))
  return m
}

/** Every breach of the layer rules, as readable strings. An empty list means the model is sound. */
export function validate(m) {
  const out = []
  const layer = (key) => m.all[key]?.layer
  const check = (where, key, raw, allowed) => {
    const target = refTarget(raw)
    if (!target) return
    if (!m.all[target]) return out.push(`${where}: ${key} references ${target}, which does not exist`)
    if (!allowed.includes(layer(target)))
      out.push(`${where}: ${key} (${layer(key)}) references ${target} (${layer(target)}); references point downward only (allowed: ${allowed.join(', ')})`)
  }
  for (const k of m.primitives) if (isRef(m.all[k].raw)) out.push(`${k}: a primitive holds a literal, not a reference`)
  for (const k of m.semantic) {
    check('layers', k, m.all[k].raw, ['primitive'])
    if (m.all[k].type === 'color' && !isRef(m.all[k].raw)) out.push(`layers: ${k} is a semantic color and must reference a primitive`)
  }
  for (const k of m.component) {
    check('layers', k, m.all[k].raw, ['semantic', 'primitive'])
    // F-DES-003: a component color refers to a semantic role, never to a color primitive or a literal color, so a
    // theme (which overrides roles only) reaches every component.
    if (m.all[k].type !== 'color') continue
    const raw = m.all[k].raw
    if (!isRef(raw)) out.push(`layers: ${k} is a component color holding a literal; it must reference a semantic role (F-DES-003)`)
    else {
      const target = refTarget(raw)
      if (target && layer(target) === 'primitive')
        out.push(`layers: ${k} references the color primitive ${target}; a component color references a semantic role (F-DES-003)`)
    }
  }
  for (const [name, over] of Object.entries(m.themes))
    for (const [k, raw] of Object.entries(over)) {
      if (layer(k) !== 'semantic') out.push(`theme ${name}: ${k} is not a semantic token; themes override semantic tokens only`)
      else check(`theme ${name}`, k, raw, ['primitive'])
    }
  const names = new Map()
  for (const k of m.keys) {
    const n = cssVarName(k)
    if (names.has(n)) out.push(`css names: ${k} and ${names.get(n)} both become ${n}`)
    else names.set(n, k)
  }
  for (const t of m.themeNames)
    for (const k of m.keys)
      try {
        m.resolve(k, t)
      } catch (e) {
        if (!out.includes(e.message)) out.push(e.message)
      }
  for (const p of m.pairs)
    for (const key of [p.fg, p.bg]) if (!m.all[key]) out.push(`contrast: pair names ${key}, which does not exist`)
  return out
}

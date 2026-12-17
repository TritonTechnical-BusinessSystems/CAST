// tokens.css: every token as a custom property inside `@layer tokens`.
// Primitives sit on :root and inherit. Semantic and component tokens are declared on :root and on every [data-theme]
// element, because a custom property that references another is resolved where it is declared: redeclaring them lets
// a theme apply to a subtree, not only the whole page. Each named theme then overrides semantic roles under
// [data-theme="<name>"], which comes later at equal specificity and so wins. Component CSS Modules are unlayered, so
// they always win over the layered tokens.
import { cssVarName, rampVarName } from '../model.mjs'
import { cssValue, generated } from './shared.mjs'

const indent = (lines) => lines.map((line) => (line ? `  ${line}` : line))
const block = (selector, lines) => [`${selector} {`, ...indent(lines), '}']
const section = (title, lines) => [`/* ${title} */`, ...lines]

export function css(m) {
  const declare = (key, theme) => `${cssVarName(key)}: ${cssValue(m, key, theme)};`
  const rampLines = Object.entries(m.ramps).flatMap(([name, steps]) => steps.map((hex, i) => `${rampVarName(name, i + 1)}: ${hex};`))
  const durations = m.keys.filter((key) => key.startsWith(m.cfg.reducedMotionPrefix ?? 'motion.duration.'))
  const root = block(':root', [
    ...section('primitives', m.primitives.map((k) => declare(k))),
    ...(rampLines.length ? section('ramps: data displays only', rampLines) : []),
  ])
  const roles = ['', ...block(':root, [data-theme]', [
    ...section('semantic', m.semantic.map((k) => declare(k))),
    ...section('component', m.component.map((k) => declare(k))),
  ])]
  const themed = Object.entries(m.themes).flatMap(([name, overrides]) => [
    '',
    ...block(`[data-theme="${name}"]`, Object.keys(overrides).map((k) => declare(k, name))),
  ])
  const calm = durations.length
    ? ['', ...block('@media (prefers-reduced-motion: reduce)', block(':root', durations.map((k) => `${cssVarName(k)}: 0ms;`)))]
    : []
  return [
    `/* ${generated(m)} */`,
    `@layer ${(m.cfg.layerOrder ?? ['tokens', 'base']).join(', ')};`,
    '',
    ...block('@layer tokens', [...root, ...roles, ...themed, ...calm]),
    '',
  ].join('\n')
}

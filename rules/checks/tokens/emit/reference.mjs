// The committed, human-readable reference of every token. `build.mjs --check` fails when it is stale.
import { cssVarName, isRef, rampVarName } from '../model.mjs'
import { generated } from './shared.mjs'

const code = (text) => `\`${text}\``
const withPrefix = (list, prefix) => list.filter((key) => key.startsWith(prefix))
const groupsOf = (list) => [...new Set(list.map((key) => key.split('.')[1]))]

export function reference(m) {
  const otherThemes = m.themeNames.filter((t) => t !== 'default')
  const value = (key) => {
    const raw = m.rawValue(key)
    return isRef(raw) ? `${code(raw)} → ${code(m.resolve(key))}` : code(raw)
  }
  const table = (title, list, showThemes = false) => {
    const themeColumns = showThemes ? otherThemes : []
    // an empty cell is one space, `| |`: the standard table style markdownlint checks (F-KNW-021)
    const row = (cells) => `|${cells.map((c) => (c === '' ? ' ' : ` ${c} `)).join('|')}|`
    const head = ['Token', 'CSS property', 'Value', ...themeColumns, 'Notes']
    return [
      `## ${title}`, '', row(head), row(head.map(() => '---')),
      ...list.map((key) =>
        row([code(key), code(cssVarName(key)), value(key),
          ...themeColumns.map((t) => (m.themes[t]?.[key] ? code(m.resolve(key, t)) : '·')),
          m.all[key].description ?? '']),
      ),
      '',
    ]
  }
  const groups = [...new Set(m.primitives.map((k) => k.split('.')[0]))]
  return [
    '# Design tokens (generated reference)',
    '',
    `> ${generated(m)}`,
    '',
    'CSS custom properties are what stylesheets use. Semantic and component names drop their layer prefix (`semantic.ink.muted` is `--ink-muted`). Color primitives are listed for reference only; stylesheets use their semantic roles.',
    '',
    ...groups.flatMap((g) => table(g === 'color' ? 'Color primitives (reference only; never in app code)' : `Primitives: ${g}`, withPrefix(m.primitives, `${g}.`))),
    ...(Object.keys(m.ramps).length
      ? ['## Ramps (generated, OKLab; data displays only)', '', '| Ramp | Steps 1 to 12 |', '| --- | --- |',
         ...Object.entries(m.ramps).map(([name, steps]) => `| ${code(`${rampVarName(name, 1)} … 12`)} | ${steps.map(code).join(' ')} |`), '']
      : []),
    ...groupsOf(m.semantic).flatMap((g) => table(`Semantic: ${g}`, withPrefix(m.semantic, `semantic.${g}.`), true)),
    ...groupsOf(m.component).flatMap((g) => table(`Component: ${g}`, withPrefix(m.component, `component.${g}.`))),
  ].join('\n')
}

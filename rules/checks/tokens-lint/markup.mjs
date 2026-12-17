// Token rules for files that are not stylesheets (TS, TSX, JS, HTML, MDX). Styles live in CSS Modules; what script may
// put in the DOM is a token reference or a runtime value, never a design literal.
import { varProblem } from './manifest.mjs'

const RULES = [
  [/(?<![\w&/])#(?:[0-9a-f]{8}|[0-9a-f]{6}|[0-9a-f]{3,4})(?![\w-])/i, 'raw color: use a token'],
  [/\b(?:rgba?|hsla?|hwb|oklab|oklch|color-mix)\(/, 'raw color function: use a token'],
  [/<style[\s>]/, 'inline <style> block: styles live in a CSS Module'],
  [
    /\bstyle=\{\{[^}]*?:\s*['"`]?-?\d/,
    'design literal in a style prop: put it in the CSS Module, or set a token with cssVar()',
  ],
]
const VAR = /var\(\s*(--[\w-]+)/g
export const ALLOW = /tokens-lint:\s*allow\s*[—-]\s*\S/

/** Findings for one file's text: `[{ line, message }]`, lines 1-based. */
export function lintMarkup(text) {
  return text.split('\n').flatMap((source, index) => {
    if (ALLOW.test(source)) return []
    const line = index + 1
    const literal = RULES.filter(([pattern]) => pattern.test(source)).map(([, message]) => ({ line, message }))
    const vars = [...source.matchAll(VAR)]
      .map(([, name]) => varProblem(name))
      .filter(Boolean)
      .map((message) => ({ line, message }))
    return [...literal, ...vars]
  })
}

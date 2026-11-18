// tokens.mjs (+ tokens.d.mts): resolved values per theme, CSS names and ramps, for charts, tests and any code that
// needs a value in script.
import { cssVarName } from '../model.mjs'
import { generated } from './shared.mjs'

const json = (value) => JSON.stringify(value, null, 2)

export function module(m) {
  const values = Object.fromEntries(m.themeNames.map((t) => [t, Object.fromEntries(m.keys.map((k) => [k, m.resolve(k, t)]))]))
  const names = Object.fromEntries(m.keys.map((k) => [k, cssVarName(k)]))
  return [
    `/* ${generated(m)} */`,
    `export const themeNames = ${json(m.themeNames)}`,
    '',
    "/** Every token's literal value, per theme. In the DOM prefer cssVar(), which follows the active theme. */",
    `export const tokens = ${json(values)}`,
    '',
    `export const cssVars = ${json(names)}`,
    '/** `var(--name)` for a token, for the rare style that must be set from script. */',
    // biome-ignore lint/suspicious/noTemplateCurlyInString: source text of the generated file, not a template
    'export const cssVar = (key) => `var(${cssVars[key]})`',
    '',
    '/** 12-step OKLab ramps for data displays. */',
    `export const ramps = ${json(m.ramps)}`,
    '',
  ].join('\n')
}

export function declarations(m) {
  const union = (list) => (list.length ? list.map((s) => JSON.stringify(s)).join(' | ') : 'never')
  return [
    `/* ${generated(m)} */`,
    `export type ThemeName = ${union(m.themeNames)}`,
    `export type TokenKey = ${union(m.keys)}`,
    'export const themeNames: readonly ThemeName[]',
    'export const tokens: Readonly<Record<ThemeName, Readonly<Record<TokenKey, string>>>>',
    'export const cssVars: Readonly<Record<TokenKey, string>>',
    'export function cssVar(key: TokenKey): string',
    'export const ramps: Readonly<Record<string, readonly string[]>>',
    '',
  ].join('\n')
}

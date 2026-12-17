// Every visual value in a stylesheet comes from a token; the tokens package is the one place literals live.
// A product extends this file from its own stylelint.config.mjs:
//   import base from './rules/checks/stylelint.base.mjs'
//   export default { ...base, rules: { ...base.rules, /* its own */ } }
import { loadConfig } from './config.mjs'

const token = /^var\(--[\w-]+\)$/
const keywords = ['inherit', 'initial', 'unset', 'revert']
const tokenOnly = (...extra) => [token, ...keywords, ...extra]
const { tokens } = loadConfig(process.cwd())

export default {
  plugins: [
    new URL('./tokens-lint/stylelint-plugin.mjs', import.meta.url).pathname,
    new URL('./tokens-lint/native-feel-plugin.mjs', import.meta.url).pathname,
  ],
  ignoreFiles: [`${tokens.package}/**`, '**/dist/**', '**/node_modules/**', 'docs/**', 'tools/**', 'rules/**', ...tokens.ignore],
  rules: {
    'rules/tokens': true,

    // Touch interfaces: fixed elements clear the notch and home bar; controls are not selectable.
    'rules/safe-area': true,
    'rules/control-selection': true,

    // Color only through tokens. `transparent` and `currentColor` are keywords, not colors, and stay available.
    'color-no-hex': true,
    'color-named': 'never',
    'function-disallowed-list': ['rgb', 'rgba', 'hsl', 'hsla', 'hwb', 'lab', 'lch', 'oklab', 'oklch', 'color', 'color-mix'],

    // Lengths and times in declarations only through tokens; relative units that describe layout stay free.
    // Declarations only: @media cannot use var(), so breakpoints are checked against their tokens by the plugin.
    'declaration-property-unit-allowed-list': {
      '/.*/': ['%', 'fr', 'vw', 'vh', 'dvh', 'svh', 'lvh', 'ch', 'deg', 'turn'],
    },

    // Unitless design values: each is a token.
    'declaration-property-value-allowed-list': {
      '/^font(-family|-size|-weight|-variation-settings)?$/': tokenOnly(),
      'line-height': tokenOnly(),
      'letter-spacing': tokenOnly('normal'),
      'box-shadow': tokenOnly('none'),
      'z-index': tokenOnly('auto'),
    },

    // Hygiene that keeps modules predictable.
    'declaration-no-important': true,
    'selector-max-id': 0,
    'length-zero-no-unit': true,
  },
}

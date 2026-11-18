// Stylelint rules for two touch-interface rules a stylesheet can break.
//   canon/safe-area         a fixed element pads itself with env(safe-area-inset-*)
//   canon/control-selection buttons, tabs and other controls are never made selectable
import stylelint from '../stylelint-load.mjs'

const SAFE_AREA = /env\(\s*safe-area-inset-/

const safeAreaName = 'canon/safe-area'
const safeAreaMessages = stylelint.utils.ruleMessages(safeAreaName, {
  missing: (selector) =>
    `${selector} is fixed but nothing in its rules uses env(safe-area-inset-*): it can sit under the notch or home bar`,
})

/** A full-screen scrim holds no content, so the notch and home bar cannot hide anything on it. */
const isFullBleed = (rule) => rule.some((node) => node.type === 'decl' && node.prop === 'inset' && node.value === '0')

const declsOf = (rule) => rule.nodes.filter((node) => node.type === 'decl')

function safeArea(enabled) {
  return (root, result) => {
    if (!enabled) return
    // A fixed element may take its padding in another block of the same selector (a media query, a later override).
    const padded = new Set()
    root.walkRules((rule) => {
      if (declsOf(rule).some((decl) => SAFE_AREA.test(decl.value))) padded.add(rule.selector)
    })
    root.walkRules((rule) => {
      const fixed = declsOf(rule).some((decl) => decl.prop === 'position' && decl.value === 'fixed')
      if (!fixed || isFullBleed(rule) || padded.has(rule.selector)) return
      stylelint.utils.report({
        ruleName: safeAreaName,
        result,
        node: rule,
        message: safeAreaMessages.missing(rule.selector),
        word: rule.selector,
      })
    })
  }
}
safeArea.ruleName = safeAreaName
safeArea.messages = safeAreaMessages

const selectionName = 'canon/control-selection'
const selectionMessages = stylelint.utils.ruleMessages(selectionName, {
  selectable: (selector) => `${selector} is a control and must not be selectable (user-select: none)`,
})

const CONTROL = /(^|[\s>+~,(])(button|summary)\b|\[role=["']?(button|tab|menuitem|option)["']?\]/
const SELECTABLE = new Set(['text', 'all', 'auto', 'contain'])

function controlSelection(enabled) {
  return (root, result) => {
    if (!enabled) return
    root.walkDecls(/^(-webkit-)?user-select$/, (decl) => {
      if (!SELECTABLE.has(decl.value) || !CONTROL.test(decl.parent.selector ?? '')) return
      stylelint.utils.report({
        ruleName: selectionName,
        result,
        node: decl,
        message: selectionMessages.selectable(decl.parent.selector),
        word: decl.value,
      })
    })
  }
}
controlSelection.ruleName = selectionName
controlSelection.messages = selectionMessages

export default [stylelint.createPlugin(safeAreaName, safeArea), stylelint.createPlugin(selectionName, controlSelection)]

// Stylelint rule `canon/tokens`: the checks core Stylelint cannot make because they need the token manifest.
//   - every var() names a real token, and never a color primitive
//   - no custom property is defined outside the tokens package
// Without a token source only the definition check runs; the others are skipped.
//   - every length in an @media query is a breakpoint token (CSS does not allow var() there)
import stylelint from '../stylelint-load.mjs'
import { breakpoints, varProblem } from './manifest.mjs'

const ruleName = 'canon/tokens'
const messages = stylelint.utils.ruleMessages(ruleName, {
  token: (problem) => problem,
  definition: (prop) => `${prop} is defined outside the tokens package: add it to tokens.json so it can be reused`,
  breakpoint: (length, all) => `${length} is not a breakpoint token (${all.join(', ')})`,
})

const VAR = /var\(\s*(--[\w-]+)/g
const LENGTH = /\d+(?:\.\d+)?(?:px|rem|em)\b/g

function rule(enabled) {
  return (root, result) => {
    if (!enabled) return
    const report = (node, message, word) => stylelint.utils.report({ ruleName, result, node, message, word })
    const known = breakpoints()

    root.walkDecls((decl) => {
      if (decl.prop.startsWith('--')) report(decl, messages.definition(decl.prop), decl.prop)
      if (!known) return // no token source: unknown-token and color-primitive checks are skipped
      for (const [, name] of decl.value.matchAll(VAR)) {
        const problem = varProblem(name)
        if (problem) report(decl, messages.token(problem), name)
      }
    })
    if (known) root.walkAtRules('media', (media) => {
      for (const [length] of media.params.matchAll(LENGTH)) {
        if (!known.has(length)) report(media, messages.breakpoint(length, [...known]), length)
      }
    })
  }
}
rule.ruleName = ruleName
rule.messages = messages

export default stylelint.createPlugin(ruleName, rule)

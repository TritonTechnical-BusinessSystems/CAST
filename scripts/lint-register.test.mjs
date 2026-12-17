import assert from 'node:assert/strict'
import { test } from 'node:test'
import { lintRules, REGISTER } from './lint-register.mjs'

const table = (...rows) => [REGISTER.header, '| --- | --- | --- | --- | --- | --- | --- |', ...rows].join('\n')
const file = (text) => [{ name: 'a.md', text }]
const readme = '- [a](a.md)'

test('a clean register passes; a duplicate id or an unknown status fails', () => {
  assert.deepEqual(lintRules(file(table('| R-ABC-001 | One rule. | decided | | | | |')), readme).problems, [])
  const dup = lintRules(
    file(table('| R-ABC-001 | One. | decided | | | | |', '| R-ABC-001 | Two. | maybe | | | | |')),
    readme,
  ).problems
  assert.match(dup.join('\n'), /R-ABC-001 is already used/)
  assert.match(dup.join('\n'), /status "maybe"/)
})

test('an id that is not shaped R-XXX-NNN fails', () => {
  assert.match(lintRules(file(table('| R-1 | One. | decided | | | | |')), readme).problems[0], /does not match/)
})

test('a register file the README does not list fails', () => {
  assert.match(lintRules(file(table()), '').problems[0], /no entry in README\.md/)
})

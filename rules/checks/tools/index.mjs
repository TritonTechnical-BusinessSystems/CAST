// The shared linters, for ES modules (the checks' loaders): `import stylelint, { markdownlint, yaml, bin } from '<toolkit folder>/index.mjs'`.
// bin(name) is the path of a pinned binary this toolkit installs (vale, lychee).
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
export { default } from 'stylelint'
export { main as markdownlint } from 'markdownlint-cli2'
export { load as yaml } from 'js-yaml'
export const bin = (name) => join(fileURLToPath(new URL('.', import.meta.url)), 'bin', name)

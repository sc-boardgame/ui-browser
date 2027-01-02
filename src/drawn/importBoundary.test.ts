/** The rules app uses this folder on its own, so it may not reach into the rest of the game. */
import { readFileSync, readdirSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { expect, it } from 'vitest'

const FOLDER = dirname(fileURLToPath(import.meta.url))
const files = readdirSync(FOLDER).filter((name) => /(?<!\.test)\.ts$/.test(name))

it.each(files)('%s imports only from its own folder', (name) => {
  const text = readFileSync(join(FOLDER, name), 'utf8')
  const imports = [...text.matchAll(/(?:from|import)\s*\(?\s*['"]([^'"]+)['"]/g)].map((m) => m[1])
  for (const spec of imports) expect(spec).toMatch(/^\.\/[a-zA-Z]+$/)
})

it('finds the files', () => expect(files).toContain('index.ts'))

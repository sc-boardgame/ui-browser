/**
 * Asserts the unit model .obj files copied by prep-assets.mjs into
 * public/assets/models/units/ are real geometry files, not stubs.
 * Each file must contain at least one vertex line (^v ) and one face line (^f ),
 * proving it's valid geometry ready for render.
 */
import { existsSync, readFileSync } from 'node:fs'
import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'

const __dirname = dirname(fileURLToPath(import.meta.url))
const PUBLIC_ASSETS = resolve(__dirname, '..', 'public', 'assets')

const UNIT_MODELS = ['marine.obj', 'zealot.obj', 'zergling.obj']

describe('unit models — real .obj geometry files', () => {
  for (const fileName of UNIT_MODELS) {
    const relPath = `models/units/${fileName}`

    it(`${relPath} exists`, () => {
      const fsPath = resolve(PUBLIC_ASSETS, relPath)
      expect(
        existsSync(fsPath),
        `expected public/assets/${relPath} to exist (run npm run prep-assets)`,
      ).toBe(true)
    })

    it(`${relPath} contains vertex lines (^v )`, () => {
      const fsPath = resolve(PUBLIC_ASSETS, relPath)
      const content = readFileSync(fsPath, 'utf8')
      const hasVertices = /^v /m.test(content)
      expect(hasVertices, `${fileName}: no vertex lines found (^v )`).toBe(true)
    })

    it(`${relPath} contains face lines (^f )`, () => {
      const fsPath = resolve(PUBLIC_ASSETS, relPath)
      const content = readFileSync(fsPath, 'utf8')
      const hasFaces = /^f /m.test(content)
      expect(hasFaces, `${fileName}: no face lines found (^f )`).toBe(true)
    })
  }
})

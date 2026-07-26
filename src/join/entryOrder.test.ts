// Guard: `src/main.tsx` must evaluate `./join/bootstrap` BEFORE `./App`.
//
// This is not style. `bootstrap` writes the manager's `/join` handoff into
// `sc-console:connection`, and both `consoleStore` (at module scope) and `ConsoleProvider` (during
// its first render) read that key to decide which game this page load is pointed at. ES module
// evaluation is depth-first in import-declaration order, so an import block sorted "nicely" — or
// an editor's organize-imports — would silently hand the joining player a session built against
// the previous game's origin, with no error anywhere. That regression is invisible in every test
// that does not run a real browser against two different games in sequence, so it gets a cheap
// grep-shaped guard here instead (the same discipline as importBoundary.test.ts).

import { describe, expect, it } from 'vitest'
import { readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const SRC = dirname(dirname(fileURLToPath(import.meta.url)))

describe('main.tsx entry order', () => {
  const text = readFileSync(join(SRC, 'main.tsx'), 'utf8')
  const importsInOrder = [...text.matchAll(/^import\s.*?from\s+['"]([^'"]+)['"]/gm)].map((m) => m[1]!)

  it('imports the join bootstrap', () => {
    expect(importsInOrder).toContain('./join/bootstrap')
  })

  it('imports it before ./App', () => {
    const bootstrap = importsInOrder.indexOf('./join/bootstrap')
    const app = importsInOrder.findIndex((s) => s === './App.tsx' || s === './App')
    expect(app).toBeGreaterThan(-1)
    expect(bootstrap).toBeLessThan(app)
  })

  it('the bootstrap module itself pulls in nothing that reads storage at module scope', () => {
    // `consoleStore` rehydrates the persisted event tail when ITS module is evaluated. If
    // bootstrap reached it (directly or via React), that read would happen before the handoff was
    // written and the ordering above would buy nothing.
    const bootstrap = readFileSync(join(SRC, 'join', 'bootstrap.ts'), 'utf8')
    const specs = [...bootstrap.matchAll(/from\s+['"]([^'"]+)['"]/g)].map((m) => m[1]!)
    for (const spec of specs) {
      expect(/consoleStore|^react/.test(spec), `bootstrap imports ${spec}`).toBe(false)
    }
  })
})

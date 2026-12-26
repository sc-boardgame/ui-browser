/**
 * Confirms `prep-assets.mjs`'s two new depletion-marker entries actually resolve to files on
 * disk — the `technologyArtManifest.ts` exhaustiveness test's precedent, scoped down to
 * existence-only since there is no per-leader manifest here (one shared model, one shared
 * texture — see `prep-assets.mjs`'s own comment on this pair).
 */
import { existsSync } from 'node:fs'
import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'

const __dirname = dirname(fileURLToPath(import.meta.url))
const UI_BROWSER_ROOT = resolve(__dirname, '..')
const PUBLIC_ASSETS = resolve(UI_BROWSER_ROOT, 'public', 'assets')
const ASSETS_SRC = resolve(UI_BROWSER_ROOT, '..', 'assets', 'main')
const HAS_ASSETS_SRC = existsSync(ASSETS_SRC)
if (!HAS_ASSETS_SRC) {
  console.warn(
    `::warning::art-source repo (${ASSETS_SRC}) not checked out — skipping the on-disk source ` +
      'check in scripts/depletionMarkerAssets.test.ts (public-path checks still run)',
  )
}

function existsOnly(relPath: string) {
  const fsPath = resolve(PUBLIC_ASSETS, relPath)
  expect(
    existsSync(fsPath),
    `expected public/assets/${relPath} to exist (run npm run prep-assets)`,
  ).toBe(true)
}

describe('depletion marker assets — public paths resolve (prep-assets.mjs)', () => {
  it('models/DepletedToken.obj exists', () => {
    existsOnly('models/DepletedToken.obj')
  })

  it('markers/planetary/resources/depletemarkers.jpg exists', () => {
    existsOnly('markers/planetary/resources/depletemarkers.jpg')
  })
})

describe.skipIf(!HAS_ASSETS_SRC)(
  'depletion marker assets — source files exist (../assets/main)',
  () => {
    it('main/shared/models/DepletedToken.obj exists', () => {
      expect(existsSync(resolve(ASSETS_SRC, 'shared', 'models', 'DepletedToken.obj'))).toBe(true)
    })

    it('main/shared/marker/planetary/resources/depletemarkers.jpg exists', () => {
      expect(
        existsSync(
          resolve(ASSETS_SRC, 'shared', 'marker', 'planetary', 'resources', 'depletemarkers.jpg'),
        ),
      ).toBe(true)
    })
  },
)

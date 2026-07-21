/**
 * Cross-checks `cardArtManifest.ts`'s hand-authored table against the actual on-disk source tree
 * (`../assets/main/<race>/<leader>/cards/combat/`) and the copied public tree
 * (`public/assets/cards/combat/<leader>/`), mirroring `planetManifest.test.ts`'s precedent: a
 * future rename/removal upstream is caught here rather than silently producing a stale manifest
 * that `projectCatalog.ts` trusts.
 */
import { existsSync, readdirSync } from 'node:fs'
import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'
import {
  COMBAT_CARD_ART_MANIFEST,
  COMBAT_CARD_LEADERS,
  COMBAT_CARDS_PER_RACE,
  COMBAT_CARD_SOURCE_DIR,
  combatCardArt,
  combatCardArtPath,
  combatCardPrintedName,
  combatCardSourceFile,
  isCombatCardLeader,
} from './cardArtManifest'

const __dirname = dirname(fileURLToPath(import.meta.url))
// src/live/projection -> ui-browser (or worktree) root is three levels up, then the repo-root
// `assets/` tree is a sibling of that (mirrors scripts/prep-assets.mjs's own ASSETS_SRC).
const UI_BROWSER_ROOT = resolve(__dirname, '..', '..', '..')
const ASSETS_SRC = resolve(UI_BROWSER_ROOT, '..', 'assets', 'main')
const PUBLIC_ASSETS = resolve(UI_BROWSER_ROOT, 'public', 'assets')

describe('isCombatCardLeader', () => {
  it('accepts every real leader slug', () => {
    for (const leader of COMBAT_CARD_LEADERS) expect(isCombatCardLeader(leader)).toBe(true)
  })

  it('rejects an unrecognized slug', () => {
    expect(isCombatCardLeader('notaleader')).toBe(false)
  })
})

describe('combatCardArt', () => {
  it('resolves a real ordinal to its art path', () => {
    expect(combatCardArt('jimraynor', 'Terran Combat 1')).toBe('/assets/cards/combat/jimraynor/1.jpg')
    expect(combatCardArt('theovermind', 'Zerg Combat 18')).toBe('/assets/cards/combat/theovermind/18.jpg')
  })

  it('degrades to undefined for a non-combat printed name (Technology/Event cards)', () => {
    expect(combatCardArt('jimraynor', 'Bunker')).toBeUndefined()
    expect(combatCardArt('jimraynor', 'Terran Combat 19')).toBeUndefined() // ordinal out of range
  })
})

describe('COMBAT_CARD_ART_MANIFEST matches the on-disk source directory', () => {
  for (const leader of COMBAT_CARD_LEADERS) {
    const dir = resolve(ASSETS_SRC, ...COMBAT_CARD_SOURCE_DIR[leader].split('/'), 'cards', 'combat')
    const onDiskFiles = new Set(readdirSync(dir))

    it(`${leader}: source dir has at least the ${COMBAT_CARDS_PER_RACE} real ordinals on disk`, () => {
      for (let n = 1; n <= COMBAT_CARDS_PER_RACE; n++) {
        const file = combatCardSourceFile(leader, n)
        expect(onDiskFiles.has(file), `${leader}: missing source file ${file}`).toBe(true)
      }
    })

    it(`${leader}: manifest has exactly ${COMBAT_CARDS_PER_RACE} entries`, () => {
      expect(COMBAT_CARD_ART_MANIFEST[leader].size).toBe(COMBAT_CARDS_PER_RACE)
    })

    it(`${leader}: every manifest entry's printedName/path follows the ordinal convention`, () => {
      for (let n = 1; n <= COMBAT_CARDS_PER_RACE; n++) {
        expect(COMBAT_CARD_ART_MANIFEST[leader].get(combatCardPrintedName(leader, n))).toBe(
          combatCardArtPath(leader, n),
        )
      }
    })
  }
})

describe('COMBAT_CARD_ART_MANIFEST paths exist under public/assets (run npm run prep-assets)', () => {
  for (const leader of COMBAT_CARD_LEADERS) {
    it(`${leader}: every copied combat-card file exists on disk`, () => {
      for (let n = 1; n <= COMBAT_CARDS_PER_RACE; n++) {
        const relPath = combatCardArtPath(leader, n).replace(/^\/assets\//, '')
        const fsPath = resolve(PUBLIC_ASSETS, relPath)
        expect(existsSync(fsPath), `expected public/assets/${relPath} to exist`).toBe(true)
      }
    })
  }
})

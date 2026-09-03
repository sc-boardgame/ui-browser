/**
 * Cross-checks `leadershipCardArtManifest.ts`'s hand-authored table against the copied public tree
 * (`public/assets/cards/leadership/`) and — when the art-source repo is checked out beside this one —
 * the on-disk source files, mirroring `eventCardArtManifest.test.ts`.
 */
import { existsSync } from 'node:fs'
import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'
import type { Faction, Stage } from '../../engine/types'
import { LEADER_SLUGS } from '../../state/factions'
import {
  LEADERSHIP_CARD_ART_ENTRIES,
  LEADERSHIP_CARD_SOURCE_DIR,
  LEADERSHIP_STAGE_DIR,
  leadershipCardArt,
  leadershipCardArtPath,
  leadershipCardArtSourcePath,
  leadershipCardBackPath,
  leadershipCardBackSourcePath,
} from './leadershipCardArtManifest'

const __dirname = dirname(fileURLToPath(import.meta.url))
const UI_BROWSER_ROOT = resolve(__dirname, '..', '..', '..')
const ASSETS_SRC = resolve(UI_BROWSER_ROOT, '..', 'assets')
const PUBLIC_ASSETS = resolve(UI_BROWSER_ROOT, 'public', 'assets')
const HAS_ASSETS_SRC = existsSync(
  resolve(ASSETS_SRC, 'main', 'terran', 'arcturusmengsk', 'cards', 'lead'),
)
if (!HAS_ASSETS_SRC) {
  console.warn(
    `::warning::art-source repo (${ASSETS_SRC}) not checked out — skipping the on-disk source-file ` +
      'cross-check in src/live/projection/leadershipCardArtManifest.test.ts (manifest-shape and ' +
      'public-path checks still run)',
  )
}

const FACTIONS: Faction[] = ['MENGSK', 'RAYNOR', 'OVERMIND', 'KERRIGAN', 'ALDARIS', 'TASSADAR']
const STAGES: Stage[] = ['I', 'II', 'III']
const CARDS_PER_STAGE: Record<Stage, number> = { I: 3, II: 2, III: 2 }

describe('LEADERSHIP_CARD_ART_ENTRIES — the printed set, exactly once each', () => {
  it('lists 42 cards: every faction × 3 Stage I + 2 Stage II + 2 Stage III, indices 0..n-1, no duplicates', () => {
    expect(LEADERSHIP_CARD_ART_ENTRIES).toHaveLength(42)
    const keys = new Set(
      LEADERSHIP_CARD_ART_ENTRIES.map((e) => `${e.faction}|${e.stage}|${e.index}`),
    )
    expect(keys.size).toBe(42)
    for (const faction of FACTIONS) {
      for (const stage of STAGES) {
        for (let index = 0; index < CARDS_PER_STAGE[stage]; index++) {
          expect(
            keys.has(`${faction}|${stage}|${index}`),
            `${faction} ${stage}/${index} missing`,
          ).toBe(true)
        }
      }
    }
  })

  it('every entry names a `lead<stage>-<n>.jpg` scan of its own stage and a printed name; every leader has a main/ source directory', () => {
    for (const e of LEADERSHIP_CARD_ART_ENTRIES) {
      expect(e.printedName.length).toBeGreaterThan(0)
      expect(e.sourceFile).toMatch(new RegExp(`^lead${LEADERSHIP_STAGE_DIR[e.stage]}-[123]\\.jpg$`))
    }
    for (const leader of LEADER_SLUGS)
      expect(LEADERSHIP_CARD_SOURCE_DIR[leader]).toMatch(
        new RegExp(`^main/(terran|zerg|protoss)/${leader}/cards/lead$`),
      )
  })

  it('every source is an individual one-card scan under cards/lead/ — never a cut out of a cardscombined.jpg sheet', () => {
    for (const e of LEADERSHIP_CARD_ART_ENTRIES) {
      expect(e.sourceFile).not.toMatch(/combined/i)
      expect(leadershipCardArtSourcePath(e.faction, e.stage, e.index)).toMatch(
        /\/cards\/lead\/lead\d-\d\.jpg$/,
      )
    }
  })

  it('within one faction and stage, no two cards share a scan (the numbering is a permutation, not a derivation)', () => {
    const seen = new Set<string>()
    for (const e of LEADERSHIP_CARD_ART_ENTRIES) {
      const k = `${e.faction}|${e.sourceFile}`
      expect(seen.has(k), `${k} used twice`).toBe(false)
      seen.add(k)
    }
  })

  it("records the two main/-scanned decks' own numbering rather than assuming n = index + 1", () => {
    expect(leadershipCardArtSourcePath('MENGSK', 'I', 2)).toBe(
      'main/terran/arcturusmengsk/cards/lead/lead1-1.jpg',
    )
    expect(leadershipCardArtSourcePath('MENGSK', 'I', 0)).toBe(
      'main/terran/arcturusmengsk/cards/lead/lead1-2.jpg',
    )
    expect(leadershipCardArtSourcePath('TASSADAR', 'III', 0)).toBe(
      'main/protoss/tassadar/cards/lead/lead3-2.jpg',
    )
    expect(leadershipCardArtSourcePath('RAYNOR', 'I', 0)).toBe(
      'main/terran/jimraynor/cards/lead/lead1-1.jpg',
    )
    expect(leadershipCardArtSourcePath('RAYNOR', 'I', 3)).toBeUndefined()
  })

  it('the six Special Victory cards are where the engine prints them (index 2 for Mengsk/Raynor/Overmind/Kerrigan/Tassadar, index 1 for Aldaris)', () => {
    const name = (f: Faction, i: number) =>
      LEADERSHIP_CARD_ART_ENTRIES.find((e) => e.faction === f && e.stage === 'I' && e.index === i)!
        .printedName
    expect(name('MENGSK', 1)).toBe('Terran Dominion')
    expect(name('RAYNOR', 2)).toBe("Raynor's Raiders")
    expect(name('OVERMIND', 2)).toBe('The Swarm')
    expect(name('KERRIGAN', 2)).toBe('A New Power Rising')
    expect(name('ALDARIS', 1)).toBe('Predestined')
    expect(name('TASSADAR', 2)).toBe('Domination')
  })
})

describe('paths', () => {
  it('back source path is `<dir>/lead<stage digit>bg.jpg` for every leader', () => {
    expect(leadershipCardBackSourcePath('RAYNOR', 'I')).toBe(
      'main/terran/jimraynor/cards/lead/lead1bg.jpg',
    )
    expect(leadershipCardBackSourcePath('ALDARIS', 'III')).toBe(
      'main/protoss/aldaris/cards/lead/lead3bg.jpg',
    )
  })

  it('public path is `/assets/cards/leadership/<leaderSlug>/<stageDir>-<index>.jpg`, backs `back-<stageDir>.jpg`', () => {
    expect(leadershipCardArtPath('RAYNOR', 'I', 0)).toBe(
      '/assets/cards/leadership/jimraynor/1-0.jpg',
    )
    expect(leadershipCardArtPath('KERRIGAN', 'II', 1)).toBe(
      '/assets/cards/leadership/queenofblades/2-1.jpg',
    )
    expect(leadershipCardBackPath('TASSADAR', 'III')).toBe(
      '/assets/cards/leadership/tassadar/back-3.jpg',
    )
  })

  it('leadershipCardArt resolves every printed card and is undefined outside the printed set — never a guessed path', () => {
    for (const e of LEADERSHIP_CARD_ART_ENTRIES) {
      expect(leadershipCardArt(e.faction, e.stage, e.index)).toBe(
        leadershipCardArtPath(e.faction, e.stage, e.index),
      )
    }
    expect(leadershipCardArt('RAYNOR', 'I', 3)).toBeUndefined()
    expect(leadershipCardArt('RAYNOR', 'II', 2)).toBeUndefined()
  })
})

describe('the copied public tree (run `npm run prep-assets` first)', () => {
  it.each(
    LEADERSHIP_CARD_ART_ENTRIES.map(
      (e) => [`${e.faction} ${e.stage}/${e.index} — ${e.printedName}`, e] as const,
    ),
  )('%s exists under public/assets', (_label, e) => {
    const rel = leadershipCardArtPath(e.faction, e.stage, e.index).replace(/^\/assets\//, '')
    expect(existsSync(resolve(PUBLIC_ASSETS, rel)), `missing public/assets/${rel}`).toBe(true)
  })

  it('every faction has its three stage backs', () => {
    for (const faction of FACTIONS) {
      for (const stage of STAGES) {
        const rel = leadershipCardBackPath(faction, stage).replace(/^\/assets\//, '')
        expect(existsSync(resolve(PUBLIC_ASSETS, rel)), `missing public/assets/${rel}`).toBe(true)
      }
    }
  })
})

describe.skipIf(!HAS_ASSETS_SRC)('the on-disk source tree (../assets checked out)', () => {
  it('every face and every named back file exists in the source tree', () => {
    for (const e of LEADERSHIP_CARD_ART_ENTRIES) {
      const src = resolve(ASSETS_SRC, leadershipCardArtSourcePath(e.faction, e.stage, e.index)!)
      expect(existsSync(src), `missing ${src}`).toBe(true)
    }
    for (const faction of FACTIONS) {
      for (const stage of STAGES) {
        const src = resolve(ASSETS_SRC, leadershipCardBackSourcePath(faction, stage))
        expect(existsSync(src), `missing ${src}`).toBe(true)
      }
    }
  })
})

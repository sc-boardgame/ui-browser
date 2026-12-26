/**
 * Cross-checks `eventCardArtManifest.ts`'s hand-authored table against the actual on-disk source
 * tree (`../assets/main/shared/cards/event/<stageDir>/`) and the copied public tree
 * (`public/assets/cards/event/`), mirroring `resourceArtManifest.test.ts`'s precedent.
 */
import { existsSync, readdirSync } from 'node:fs'
import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'
import {
  EVENT_CARD_ART_ENTRIES,
  EVENT_CARD_STAGE_DIR,
  eventCardArt,
  eventCardArtPath,
  eventCardArtSlug,
} from './eventCardArtManifest'

const __dirname = dirname(fileURLToPath(import.meta.url))
const UI_BROWSER_ROOT = resolve(__dirname, '..', '..', '..')
const EVENT_DIR = resolve(UI_BROWSER_ROOT, '..', 'assets', 'main', 'shared', 'cards', 'event')
const PUBLIC_ASSETS = resolve(UI_BROWSER_ROOT, 'public', 'assets')
const HAS_ASSETS_SRC = existsSync(EVENT_DIR)
if (!HAS_ASSETS_SRC) {
  console.warn(
    `::warning::art-source repo (${EVENT_DIR}) not checked out — skipping the on-disk source-dir ` +
      'cross-check in src/live/projection/eventCardArtManifest.test.ts (manifest-shape and ' +
      'public-path checks still run)',
  )
}

describe('eventCardArtSlug', () => {
  it('lowercases, hyphenates, and appends the stage-directory segment', () => {
    expect(eventCardArtSlug('Advanced Reconnaissance', 'I')).toBe('advanced-reconnaissance-1')
    expect(eventCardArtSlug('Air Support', 'II')).toBe('air-support-2')
    expect(eventCardArtSlug('The End Draws Near', 'III')).toBe('the-end-draws-near-3')
  })

  it('disambiguates the one genuine cross-stage repeat ("Retreat")', () => {
    expect(eventCardArtSlug('Retreat', 'I')).toBe('retreat-1')
    expect(eventCardArtSlug('Retreat', 'II')).toBe('retreat-2')
    expect(eventCardArtSlug('Retreat', 'I')).not.toBe(eventCardArtSlug('Retreat', 'II'))
  })
})

describe('eventCardArtPath', () => {
  it('builds the public /assets/cards/event/<slug>.jpg path', () => {
    expect(eventCardArtPath('Advanced Reconnaissance', 'I')).toBe(
      '/assets/cards/event/advanced-reconnaissance-1.jpg',
    )
  })
})

describe('eventCardArt', () => {
  it('resolves several known (printedName, stage) pairs', () => {
    expect(eventCardArt('Advanced Reconnaissance', 'I')).toBe(
      '/assets/cards/event/advanced-reconnaissance-1.jpg',
    )
    expect(eventCardArt('Air Support', 'II')).toBe('/assets/cards/event/air-support-2.jpg')
    expect(eventCardArt('The End Draws Near', 'III')).toBe(
      '/assets/cards/event/the-end-draws-near-3.jpg',
    )
  })

  it('resolves "Retreat" independently per stage', () => {
    expect(eventCardArt('Retreat', 'I')).toBe('/assets/cards/event/retreat-1.jpg')
    expect(eventCardArt('Retreat', 'II')).toBe('/assets/cards/event/retreat-2.jpg')
  })

  it('resolves the two hand-corrected spelling mismatches (rulesEngine spelling, not the filename)', () => {
    // filename "Refinery Bombardment x2.jpg" (no extra "e") vs. rulesEngine's own typo spelling.
    expect(eventCardArt('Refinery Bombardement', 'I')).toBe(
      '/assets/cards/event/refinery-bombardement-1.jpg',
    )
    // filename "Suprise Assault x2.jpg" (source typo) vs. rulesEngine's correct spelling.
    expect(eventCardArt('Surprise Assault', 'III')).toBe(
      '/assets/cards/event/surprise-assault-3.jpg',
    )
  })

  it('degrades to undefined for a Brood War card, an unrecognized name, or a wrong stage', () => {
    expect(eventCardArt('Desperate Measures', 'I')).toBeUndefined() // "- BW", excluded
    expect(eventCardArt('Not A Real Card', 'I')).toBeUndefined()
    // "Adaptive Strategy" is a stage II card only.
    expect(eventCardArt('Adaptive Strategy', 'I')).toBeUndefined()
    expect(eventCardArt('Adaptive Strategy', 'III')).toBeUndefined()
  })
})

describe('EVENT_CARD_ART_ENTRIES', () => {
  it('has exactly 38 entries (37 distinct printed names; "Retreat" printed at two stages)', () => {
    expect(EVENT_CARD_ART_ENTRIES.length).toBe(38)
    const distinctNames = new Set(EVENT_CARD_ART_ENTRIES.map((e) => e.printedName))
    expect(distinctNames.size).toBe(37)
  })

  it('has no duplicate (printedName, stage) keys', () => {
    const keys = EVENT_CARD_ART_ENTRIES.map((e) => `${e.printedName}|${e.stage}`)
    expect(new Set(keys).size).toBe(keys.length)
  })

  it('excludes every Brood War ("- BW") design', () => {
    for (const e of EVENT_CARD_ART_ENTRIES) {
      expect(e.sourceFile).not.toContain('- BW')
      expect(e.printedName).not.toContain('BW')
    }
  })

  it('every entry resolves to a real art path with no undefined (base-game coverage complete)', () => {
    for (const e of EVENT_CARD_ART_ENTRIES) {
      expect(eventCardArt(e.printedName, e.stage), `${e.printedName} @ ${e.stage}`).toBeDefined()
    }
  })
})

describe.skipIf(!HAS_ASSETS_SRC)(
  'EVENT_CARD_ART_ENTRIES source files exist on disk (requires ../assets)',
  () => {
    // Lazily computed (and memoized) rather than at describe-body scope: `describe.skipIf` still
    // calls this callback during collection to register its skipped children, so a `readdirSync`
    // here would throw even when assets are absent. Deferring it into `it()` bodies means it only
    // ever runs when the suite is actually going to execute.
    let filesByStageDirCache: Map<string, Set<string>> | undefined
    function filesByStageDir(): Map<string, Set<string>> {
      if (!filesByStageDirCache) {
        filesByStageDirCache = new Map(
          Object.values(EVENT_CARD_STAGE_DIR).map((stageDir) => [
            stageDir,
            new Set(readdirSync(resolve(EVENT_DIR, stageDir))),
          ]),
        )
      }
      return filesByStageDirCache
    }

    it('finds files on disk in every stage dir (sanity — catches a bad path silently returning empty)', () => {
      for (const files of filesByStageDir().values()) expect(files.size).toBeGreaterThan(0)
    })

    for (const entry of EVENT_CARD_ART_ENTRIES) {
      const stageDir = EVENT_CARD_STAGE_DIR[entry.stage]
      it(`${entry.printedName} @ stage ${entry.stage}: "${entry.sourceFile}" exists in ${stageDir}/`, () => {
        const files = filesByStageDir().get(stageDir)
        expect(files?.has(entry.sourceFile), `missing ${stageDir}/${entry.sourceFile}`).toBe(true)
      })
    }
  },
)

describe('EVENT_CARD_ART_ENTRIES public paths exist (run npm run prep-assets)', () => {
  for (const entry of EVENT_CARD_ART_ENTRIES) {
    it(`${entry.printedName} @ stage ${entry.stage}: public copy exists`, () => {
      const relPath = eventCardArtPath(entry.printedName, entry.stage).replace(/^\/assets\//, '')
      const fsPath = resolve(PUBLIC_ASSETS, relPath)
      expect(existsSync(fsPath), `expected public/assets/${relPath} to exist`).toBe(true)
    })
  }
})

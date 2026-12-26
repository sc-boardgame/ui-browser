import { existsSync, readdirSync } from 'node:fs'
import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'
import { moduleMarkerFile } from './moduleMarkerIcons'

const __dirname = dirname(fileURLToPath(import.meta.url))
const ASSETS_MAIN = resolve(__dirname, '..', '..', '..', '..', 'assets', 'main')
const HAS_ASSETS_MAIN = existsSync(ASSETS_MAIN)
if (!HAS_ASSETS_MAIN) {
  console.warn(
    `::warning::art-source repo (${ASSETS_MAIN}) not checked out — skipping the on-disk cross-check ` +
      'in src/hud/build/moduleMarkerIcons.test.ts (resolver-table checks still run)',
  )
}

describe('moduleMarkerFile', () => {
  it('maps all three base-game module types to their marker jpg, for a race that has them all', () => {
    expect(moduleMarkerFile('terran', 'SUPPLY')).toBe('supplymodule.jpg')
    expect(moduleMarkerFile('terran', 'AIR_SUPPORT')).toBe('airsupportmodule.jpg')
    expect(moduleMarkerFile('terran', 'RESEARCH_AND_DEVELOPMENT')).toBe('goldmodule.jpg')
    expect(moduleMarkerFile('protoss', 'SUPPLY')).toBe('supplymodule.jpg')
    expect(moduleMarkerFile('protoss', 'AIR_SUPPORT')).toBe('airsupportmodule.jpg')
    expect(moduleMarkerFile('protoss', 'RESEARCH_AND_DEVELOPMENT')).toBe('goldmodule.jpg')
  })

  it("returns '' for Zerg's Supply module — MOD-BG-020 (Zerg have no Supply module), a real signal, not an error to paper over", () => {
    expect(moduleMarkerFile('zerg', 'SUPPLY')).toBe('')
  })

  it('still maps Zerg AIR_SUPPORT and RESEARCH_AND_DEVELOPMENT normally (the exception is Supply-only)', () => {
    expect(moduleMarkerFile('zerg', 'AIR_SUPPORT')).toBe('airsupportmodule.jpg')
    expect(moduleMarkerFile('zerg', 'RESEARCH_AND_DEVELOPMENT')).toBe('goldmodule.jpg')
  })

  it('never throws for an unrecognized moduleType', () => {
    // Cast to simulate a stale/unexpected wire value reaching this resolver defensively.
    expect(moduleMarkerFile('terran', 'WARP' as never)).toBe('')
  })

  it("resolves Brood War's three module types for every race (MOD-BW-110)", () => {
    for (const race of ['terran', 'protoss', 'zerg'] as const) {
      expect(moduleMarkerFile(race, 'DEFENSIVE')).toBe('defensivemodule.jpg')
      expect(moduleMarkerFile(race, 'ASSIST')).toBe('assistmodule.jpg')
      expect(moduleMarkerFile(race, 'OFFENSIVE')).toBe('offensivemodule.jpg')
    }
  })
})

/** On-disk cross-check (mirrors `buildTrackIcons.test.ts`'s building-marker precedent): every
 *  non-empty `moduleMarkerFile` result must be a real file under one leader's `marker/modules/`
 *  per race, AND Zerg's absence of `supplymodule.jpg` is independently confirmed on disk (so the
 *  '' result above is pinned against reality, not just asserted in isolation). */
describe.skipIf(!HAS_ASSETS_MAIN)(
  'moduleMarkerFile — on-disk cross-check (requires ../assets)',
  () => {
    const RACE_LEADER_DIR = {
      terran: 'terran/jimraynor',
      protoss: 'protoss/aldaris',
      zerg: 'zerg/theovermind',
    } as const
    // Lazily computed (and memoized) rather than at describe-body scope: `describe.skipIf` still
    // calls this callback during collection to register its skipped children, so a `readdirSync`
    // here would throw even when assets are absent. Deferring it into `it()` bodies means it only
    // ever runs when the suite is actually going to execute.
    let onDiskByRaceCache: Record<'terran' | 'protoss' | 'zerg', Set<string>> | undefined
    function onDiskByRace(): Record<'terran' | 'protoss' | 'zerg', Set<string>> {
      if (!onDiskByRaceCache) {
        onDiskByRaceCache = Object.fromEntries(
          (Object.entries(RACE_LEADER_DIR) as ['terran' | 'protoss' | 'zerg', string][]).map(
            ([race, dir]) => [
              race,
              new Set(readdirSync(resolve(ASSETS_MAIN, dir, 'marker', 'modules'))),
            ],
          ),
        ) as Record<'terran' | 'protoss' | 'zerg', Set<string>>
      }
      return onDiskByRaceCache
    }

    it('finds files on disk (sanity — catches a bad path silently returning empty)', () => {
      for (const files of Object.values(onDiskByRace())) expect(files.size).toBeGreaterThan(0)
    })

    const RACES = ['terran', 'protoss', 'zerg'] as const
    const MODULE_TYPES = ['SUPPLY', 'AIR_SUPPORT', 'RESEARCH_AND_DEVELOPMENT'] as const

    for (const race of RACES) {
      for (const moduleType of MODULE_TYPES) {
        const file = moduleMarkerFile(race, moduleType)
        if (!file) continue
        it(`${race} ${moduleType}: "${file}" exists on disk`, () => {
          expect(onDiskByRace()[race].has(file), `missing ${race}/.../marker/modules/${file}`).toBe(
            true,
          )
        })
      }
    }

    it("confirms Zerg's marker/modules/ directory genuinely has no supplymodule.jpg (both leaders)", () => {
      expect(onDiskByRace().zerg.has('supplymodule.jpg')).toBe(false)
      const otherZergLeaderFiles = new Set(
        readdirSync(resolve(ASSETS_MAIN, 'zerg', 'queenofblades', 'marker', 'modules')),
      )
      expect(otherZergLeaderFiles.has('supplymodule.jpg')).toBe(false)
    })

    it('Terran and Protoss both DO have supplymodule.jpg (the absence is Zerg-specific, not universal)', () => {
      expect(onDiskByRace().terran.has('supplymodule.jpg')).toBe(true)
      expect(onDiskByRace().protoss.has('supplymodule.jpg')).toBe(true)
    })
  },
)

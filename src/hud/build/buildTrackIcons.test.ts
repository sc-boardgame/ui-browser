import { existsSync, readdirSync } from 'node:fs'
import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { describe, it, expect } from 'vitest'
import { buildingMarkerFile, buildingMarkerFileForLevel } from './buildTrackIcons'

const __dirname = dirname(fileURLToPath(import.meta.url))
const ASSETS_MAIN = resolve(__dirname, '..', '..', '..', '..', 'assets', 'main')
const HAS_ASSETS_MAIN = existsSync(ASSETS_MAIN)
if (!HAS_ASSETS_MAIN) {
  console.warn(
    `::warning::art-source repo (${ASSETS_MAIN}) not checked out — skipping the on-disk cross-check `
    + 'in src/hud/build/buildTrackIcons.test.ts (resolver-table checks still run)',
  )
}

describe('buildingMarkerFile', () => {
  it('maps every base-game track building to its marker jpg', () => {
    // terran
    expect(buildingMarkerFile('Barracks')).toBe('barracks3.jpg')
    expect(buildingMarkerFile('Factory')).toBe('factory3.jpg')
    expect(buildingMarkerFile('Starport')).toBe('starport3.jpg')
    // protoss
    expect(buildingMarkerFile('Gateway')).toBe('gate3.jpg')
    expect(buildingMarkerFile('Robotics Bay')).toBe('robo2.jpg')
    expect(buildingMarkerFile('Stargate')).toBe('stargate3.jpg')
    // zerg
    expect(buildingMarkerFile('Spawning Pool')).toBe('spawningpool3.jpg')
    expect(buildingMarkerFile("Queen's Nest")).toBe('queensnest2.jpg')
    expect(buildingMarkerFile('Spire')).toBe('spire2.jpg')
  })

  it('returns the empty string for an unrecognized building name (never throws)', () => {
    expect(buildingMarkerFile('Nexus')).toBe('')
    expect(buildingMarkerFile('')).toBe('')
  })
})

/**
 * `buildingMarkerFileForLevel` — every (building, level) the real base-game catalog can offer
 * (`CatalogFixtures.buildings()` in rulesEngine), per race:
 *   - terran: Barracks 1-3, Factory 1-3, Starport 1-3
 *   - protoss: Gateway 1-3, Robotics Bay 1 only (real rules — the Robotics Bay never has a
 *     second purchasable level, unlike every other track), Stargate 1-3
 *   - zerg: Spawning Pool 1-3, Queen's Nest 1-2, Spire 1-2
 *
 * Plus the level-1 `''` fallback for the three `BuildingType.FIRST`-track buildings
 * (Barracks/Gateway/Spawning Pool): pre-installed free at faction choice, never purchased, so no
 * marker art was ever printed for their level 1.
 */
describe('buildingMarkerFileForLevel', () => {
  it('resolves every catalog-offered terran (building, level)', () => {
    expect(buildingMarkerFileForLevel('Barracks', 1)).toBe('') // FIRST track, never purchased
    expect(buildingMarkerFileForLevel('Barracks', 2)).toBe('barracks2.jpg')
    expect(buildingMarkerFileForLevel('Barracks', 3)).toBe('barracks3.jpg')
    expect(buildingMarkerFileForLevel('Factory', 1)).toBe('factory1.jpg')
    expect(buildingMarkerFileForLevel('Factory', 2)).toBe('factory2.jpg')
    expect(buildingMarkerFileForLevel('Factory', 3)).toBe('factory3.jpg')
    expect(buildingMarkerFileForLevel('Starport', 1)).toBe('starport1.jpg')
    expect(buildingMarkerFileForLevel('Starport', 2)).toBe('starport2.jpg')
    expect(buildingMarkerFileForLevel('Starport', 3)).toBe('starport3.jpg')
  })

  it('resolves every catalog-offered protoss (building, level)', () => {
    expect(buildingMarkerFileForLevel('Gateway', 1)).toBe('') // FIRST track, never purchased
    expect(buildingMarkerFileForLevel('Gateway', 2)).toBe('gate2.jpg')
    expect(buildingMarkerFileForLevel('Gateway', 3)).toBe('gate3.jpg')
    expect(buildingMarkerFileForLevel('Robotics Bay', 1)).toBe('robo1.jpg')
    expect(buildingMarkerFileForLevel('Stargate', 1)).toBe('stargate1.jpg')
    expect(buildingMarkerFileForLevel('Stargate', 2)).toBe('stargate2.jpg')
    expect(buildingMarkerFileForLevel('Stargate', 3)).toBe('stargate3.jpg')
  })

  it('resolves every catalog-offered zerg (building, level)', () => {
    expect(buildingMarkerFileForLevel('Spawning Pool', 1)).toBe('') // FIRST track, never purchased
    expect(buildingMarkerFileForLevel('Spawning Pool', 2)).toBe('spawningpool2.jpg')
    expect(buildingMarkerFileForLevel('Spawning Pool', 3)).toBe('spawningpool3.jpg')
    expect(buildingMarkerFileForLevel("Queen's Nest", 1)).toBe('queensnest1.jpg')
    expect(buildingMarkerFileForLevel("Queen's Nest", 2)).toBe('queensnest2.jpg')
    expect(buildingMarkerFileForLevel('Spire', 1)).toBe('spire1.jpg')
    expect(buildingMarkerFileForLevel('Spire', 2)).toBe('spire2.jpg')
  })

  it('never throws for an unrecognized building name or an out-of-range level', () => {
    expect(buildingMarkerFileForLevel('Nexus', 1)).toBe('')
    expect(buildingMarkerFileForLevel('', 1)).toBe('')
    expect(buildingMarkerFileForLevel('Barracks', 4)).toBe('') // no such file on disk
    expect(buildingMarkerFileForLevel('Robotics Bay', 2)).toBe('robo2.jpg') // on disk, though the
    // real catalog never offers this level — still resolves rather than assuming absence
  })
})

/** On-disk cross-check (mirrors `resourceArtManifest.test.ts` / `planetManifest.test.ts`'s
 *  precedent): every non-empty `buildingMarkerFileForLevel` result must be a real file under one
 *  leader's `marker/buildings/` per race (filenames are identical across a race's two leaders —
 *  `buildAssets.ts`'s own header). Also independently walks every stem+level file actually on
 *  disk and confirms the resolver produces it for the printed name that owns that stem, so a
 *  future on-disk addition (e.g. a real Robotics Bay level 2) can't silently go unmapped. */
describe.skipIf(!HAS_ASSETS_MAIN)('buildingMarkerFileForLevel — on-disk cross-check (requires ../assets)', () => {
  const RACE_LEADER_DIR: Record<'terran' | 'protoss' | 'zerg', string> = {
    terran: 'terran/jimraynor',
    protoss: 'protoss/aldaris',
    zerg: 'zerg/theovermind',
  }
  // Lazily computed (and memoized) rather than at describe-body scope: `describe.skipIf` still
  // calls this callback during collection to register its skipped children, so a `readdirSync`
  // here would throw even when assets are absent. Deferring it into `it()` bodies means it only
  // ever runs when the suite is actually going to execute.
  let onDiskByRaceCache: Record<keyof typeof RACE_LEADER_DIR, Set<string>> | undefined
  function onDiskByRace(): Record<keyof typeof RACE_LEADER_DIR, Set<string>> {
    if (!onDiskByRaceCache) {
      onDiskByRaceCache = Object.fromEntries(
        (Object.entries(RACE_LEADER_DIR) as [keyof typeof RACE_LEADER_DIR, string][]).map(([race, dir]) => [
          race,
          new Set(readdirSync(resolve(ASSETS_MAIN, dir, 'marker', 'buildings'))),
        ]),
      ) as Record<keyof typeof RACE_LEADER_DIR, Set<string>>
    }
    return onDiskByRaceCache
  }

  it('finds files on disk (sanity — catches a bad path silently returning empty)', () => {
    for (const files of Object.values(onDiskByRace())) expect(files.size).toBeGreaterThan(0)
  })

  const BUILDING_RACE: Record<string, keyof typeof RACE_LEADER_DIR> = {
    Barracks: 'terran',
    Factory: 'terran',
    Starport: 'terran',
    Gateway: 'protoss',
    'Robotics Bay': 'protoss',
    Stargate: 'protoss',
    'Spawning Pool': 'zerg',
    "Queen's Nest": 'zerg',
    Spire: 'zerg',
  }

  for (const [buildingName, race] of Object.entries(BUILDING_RACE)) {
    for (let level = 1; level <= 3; level++) {
      const file = buildingMarkerFileForLevel(buildingName, level)
      if (!file) continue
      it(`${buildingName} level ${level}: "${file}" exists on disk`, () => {
        expect(onDiskByRace()[race].has(file), `missing ${race}/.../marker/buildings/${file}`).toBe(true)
      })
    }
  }

  it('every on-disk building-marker file is reachable via some (buildingName, level) in the table', () => {
    for (const [race, files] of Object.entries(onDiskByRace()) as [keyof typeof RACE_LEADER_DIR, Set<string>][]) {
      const buildingsForRace = Object.entries(BUILDING_RACE)
        .filter(([, r]) => r === race)
        .map(([name]) => name)
      const reachable = new Set<string>()
      for (const name of buildingsForRace) {
        for (let level = 1; level <= 3; level++) {
          const file = buildingMarkerFileForLevel(name, level)
          if (file) reachable.add(file)
        }
      }
      for (const file of files) {
        expect(reachable.has(file), `${race}'s on-disk ${file} has no (buildingName, level) mapping to it`).toBe(
          true,
        )
      }
    }
  })
})

import { describe, it, expect } from 'vitest'
import type { Side } from 'sc-console/core'
import { PLANET_MANIFEST_BY_ID } from '../../engine/fixtures/planetManifest'
import type { Direction } from '../../engine/types'
import { STUB_REACH, worldModelUrl } from '../../scene/constants'
import { areaSnappoints } from '../../scene/map/areas'
import {
  engineToUiPlanetId,
  uiToEnginePlanetId,
  PLANET_ID_MAPPING,
} from './planetIdMap'

// The engine's planet defs: the printed connector `Side` set and `areaCount` for each
// `PlanetDefId`. This table is the engine-side source of truth; asserting the manifest agrees
// with it (through the Side↔Direction map below) pins that convention permanently.
//
// The 12 base-game entries were transcribed by hand from
// rulesEngine/src/main/java/engine/catalog/CatalogFixtures.java `planets()` (lines ~270–295).
// The 6 Brood War entries (catalog schemaVersion 65) were read out of a real catalog export —
// `cd ../rulesEngine && ./gradlew catalogExport` — rather than transcribed, and five of them
// agree with what their marker filename already encoded (`avernusstation-ULR-3.jpg` and friends).
// Moria is the exception in KIND, not in correctness: `moria-special-5.jpg` encodes no geometry,
// so its row here is the engine's word alone — which is precisely why it is worth pinning. See
// `moria carries everything its fifth area needs` below.
interface EnginePlanet {
  engineId: string
  uiId: string
  areaCount: number
  connectorSides: Side[]
}

const ENGINE_PLANETS: EnginePlanet[] = [
  { engineId: 'abaddon', uiId: 'abaddon', areaCount: 2, connectorSides: ['EAST', 'WEST'] },
  {
    engineId: 'antiga_prime',
    uiId: 'antigaprime',
    areaCount: 3,
    connectorSides: ['NORTH', 'SOUTH', 'WEST'],
  },
  { engineId: 'bhekar_ro', uiId: 'bhekarro', areaCount: 3, connectorSides: ['NORTH', 'SOUTH'] },
  { engineId: 'braken', uiId: 'braken', areaCount: 3, connectorSides: ['NORTH', 'EAST'] },
  { engineId: 'chau_sara', uiId: 'chausara', areaCount: 3, connectorSides: ['NORTH', 'WEST'] },
  {
    engineId: 'dylar_iv',
    uiId: 'dylariv',
    areaCount: 4,
    connectorSides: ['NORTH', 'EAST', 'SOUTH', 'WEST'],
  },
  { engineId: 'halcyon', uiId: 'halcyon', areaCount: 3, connectorSides: ['NORTH', 'SOUTH'] },
  {
    engineId: 'helios',
    uiId: 'helios',
    areaCount: 4,
    connectorSides: ['NORTH', 'EAST', 'SOUTH', 'WEST'],
  },
  {
    engineId: 'pridewater',
    uiId: 'pridewater',
    areaCount: 3,
    connectorSides: ['NORTH', 'SOUTH', 'WEST'],
  },
  {
    engineId: 'tarsonis',
    uiId: 'tarsonis',
    areaCount: 3,
    connectorSides: ['NORTH', 'SOUTH', 'WEST'],
  },
  {
    engineId: 'torus',
    uiId: 'torus',
    areaCount: 4,
    connectorSides: ['NORTH', 'EAST', 'SOUTH', 'WEST'],
  },
  { engineId: 'vyctor_v', uiId: 'vyctorv', areaCount: 2, connectorSides: ['EAST', 'SOUTH', 'WEST'] },
  // ── Brood War (catalog schemaVersion 65) ──────────────────────────────────────────────────
  {
    engineId: 'avernus_station',
    uiId: 'avernusstation',
    areaCount: 3,
    connectorSides: ['NORTH', 'EAST', 'WEST'],
  },
  { engineId: 'erebus_station', uiId: 'erebusstation', areaCount: 2, connectorSides: ['EAST', 'WEST'] },
  {
    engineId: 'gehenna_station',
    uiId: 'gehennastation',
    areaCount: 3,
    connectorSides: ['NORTH', 'SOUTH'],
  },
  {
    engineId: 'hydrax',
    uiId: 'hydrax',
    areaCount: 4,
    connectorSides: ['NORTH', 'EAST', 'SOUTH', 'WEST'],
  },
  {
    engineId: 'moria',
    uiId: 'moria',
    areaCount: 5,
    connectorSides: ['NORTH', 'EAST', 'SOUTH', 'WEST'],
  },
  {
    engineId: 'paladino_belt',
    uiId: 'paladinobelt',
    areaCount: 4,
    connectorSides: ['NORTH', 'EAST', 'SOUTH', 'WEST'],
  },
]

// The convention this whole projection pins forever (docs 01 §1.2). Duplicated here as a bare
// literal — the production code must MATCH this, so the test must not import it from production.
const SIDE_TO_DIR: Record<Side, Direction> = {
  NORTH: 'U',
  EAST: 'R',
  SOUTH: 'D',
  WEST: 'L',
}

const sortedDirs = (dirs: Direction[]): Direction[] => [...dirs].sort()

describe('planetIdMap', () => {
  it('knows exactly the 12 base-game + all 6 Brood War engine planets', () => {
    expect(PLANET_ID_MAPPING.engineIds).toHaveLength(18)
    expect(PLANET_ID_MAPPING.uiIds).toHaveLength(18)
    expect(new Set(PLANET_ID_MAPPING.engineIds)).toEqual(
      new Set(ENGINE_PLANETS.map((p) => p.engineId)),
    )
  })

  it.each(ENGINE_PLANETS)(
    'resolves $engineId → manifest entry with matching directions + areaCount',
    ({ engineId, uiId, areaCount, connectorSides }) => {
      // id maps as authored, both directions.
      expect(engineToUiPlanetId(engineId)).toBe(uiId)
      expect(uiToEnginePlanetId(uiId)).toBe(engineId)

      // the ui id resolves to a real manifest entry.
      const entry = PLANET_MANIFEST_BY_ID.get(uiId)
      expect(entry, `manifest is missing '${uiId}' for engine '${engineId}'`).toBeDefined()

      // areaCount agrees.
      expect(entry!.areaCount).toBe(areaCount)

      // the engine's printed connector SIDES, mapped through SIDE_TO_DIR, equal the manifest's
      // printed DIRECTIONS set (order-independent). This is the pin: NORTH→U/EAST→R/SOUTH→D/WEST→L.
      const expectedDirs = sortedDirs(connectorSides.map((s) => SIDE_TO_DIR[s]))
      expect(sortedDirs(entry!.directions)).toEqual(expectedDirs)
    },
  )

  it('returns undefined (never throws) for unknown ids in both directions', () => {
    expect(engineToUiPlanetId('not_a_planet')).toBeUndefined()
    expect(uiToEnginePlanetId('nope')).toBeUndefined()
    expect(engineToUiPlanetId('')).toBeUndefined()
  })

  // This replaces the old `moria is not mapped` pin. That test existed to stop the id being added
  // WITHOUT the three things the tile needs; now that all three exist, the same danger is inverted
  // — the id is mapped, so what must be pinned is that those three are still wired. Drop any one
  // of them and Moria silently renders as an ordinary 4-area ULRD planet, losing the moon, which
  // is exactly the regression the original pin was written to prevent.
  describe('moria carries everything its fifth area needs', () => {
    const entry = PLANET_MANIFEST_BY_ID.get('moria')

    it('is mapped, both directions', () => {
      expect(engineToUiPlanetId('moria')).toBe('moria')
      expect(uiToEnginePlanetId('moria')).toBe('moria')
      expect(entry).toBeDefined()
    })

    it('(1) names its model outright, because ULRD cannot select it', () => {
      // Moria shares ULRD with Torus, Helios, Hydrax and Paladino Belt, so the directions-derived
      // url is genuinely wrong for it — asserted, not assumed, so this stays meaningful if
      // `worldModelUrl` ever changes.
      expect(entry!.modelUrl).toBe('/assets/models/WorldWithMoon.obj')
      expect(entry!.modelUrl).not.toBe(worldModelUrl([...entry!.directions]))
      // and it is the ONLY planet that needs one.
      const withOverride = [...PLANET_MANIFEST_BY_ID.values()].filter((e) => e.modelUrl)
      expect(withOverride.map((e) => e.id)).toEqual(['moria'])
    })

    it('(2) has an areaCount of 5', () => {
      expect(entry!.areaCount).toBe(5)
    })

    it('(3) gets a 5th snappoint at the moon that does NOT scale with disc radius', () => {
      // The moon is a real feature of the model at a fixed planet-local position, not a wedge
      // centroid — so unlike areas 0–3 it must be identical at every disc radius. Two radii, one
      // expected point: that is the whole guard.
      for (const discRadius of [1, 2.5, 7]) {
        const snaps = areaSnappoints(5, discRadius)
        expect(snaps).toHaveLength(5)
        expect(snaps[4].local).toEqual({ x: STUB_REACH, z: -STUB_REACH })
        // areas 0–3 are the ordinary 4-area disc, unchanged.
        expect(snaps.slice(0, 4)).toEqual(areaSnappoints(4, discRadius))
      }
    })
  })
})

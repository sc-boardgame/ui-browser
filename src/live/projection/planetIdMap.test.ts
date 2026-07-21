import { describe, it, expect } from 'vitest'
import type { Side } from 'sc-console/core'
import { PLANET_MANIFEST_BY_ID } from '../../engine/fixtures/planetManifest'
import type { Direction } from '../../engine/types'
import {
  engineToUiPlanetId,
  uiToEnginePlanetId,
  PLANET_ID_MAPPING,
} from './planetIdMap'

// The engine's 12 base-game planet defs, transcribed by hand from
// rulesEngine/src/main/java/engine/catalog/CatalogFixtures.java `planets()` (lines ~270–295):
// the printed connector `Side` set and `areaCount` for each `PlanetDefId`. This table is the
// engine-side source of truth; asserting the manifest agrees with it (through the Side↔Direction
// map below) pins that convention permanently.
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
  it('knows exactly the 12 base-game engine planets', () => {
    expect(PLANET_ID_MAPPING.engineIds).toHaveLength(12)
    expect(PLANET_ID_MAPPING.uiIds).toHaveLength(12)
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
    // manifest-only extras (avernusstation etc.) are not base-game galaxy tiles.
    expect(uiToEnginePlanetId('avernusstation')).toBeUndefined()
    expect(engineToUiPlanetId('')).toBeUndefined()
  })
})

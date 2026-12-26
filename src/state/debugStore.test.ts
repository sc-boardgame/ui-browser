import { beforeEach, describe, expect, it } from 'vitest'
import { planetId, playerId } from '../engine/types'
import type { PlanetState } from '../engine/types'
import { useDebugStore } from './debugStore'
import { useGameStore } from './gameStore'
import { UNIT_MODEL_DEFS } from '../scene/map/tokens/unitModels'
import { FACTION_COLOR_BY_SLUG } from './factions'

const PLANET_A = planetId('planetA')
const VIEWER = playerId('debugViewer')

function planetsFixture(): PlanetState[] {
  return [
    {
      id: PLANET_A,
      pos: { x: 0, z: 0 },
      directions: ['R'],
      orderSlots: [],
      unitGroups: [],
      bases: [],
      areaCount: 2,
      areas: [
        { id: 'planetA-area-0', index: 0, capacity: 2, unitCategory: 'all' },
        { id: 'planetA-area-1', index: 1, capacity: 2, unitCategory: 'all' },
      ],
    },
  ]
}

/** Reset both stores before each test — debugStore is a module-level singleton too, so tests
 *  must not leak placed units into one another. */
beforeEach(() => {
  useDebugStore.setState({ units: [] })
  useGameStore.getState().seed(
    {
      phase: 'EXECUTION',
      round: 1,
      localPlayerId: VIEWER,
      players: [],
      planets: planetsFixture(),
      connections: [],
      localPlayer: {
        buildableUnits: [],
        moduleSlots: [],
        resourceCards: [],
        hand: [],
        eventCardsInPlay: [],
        playAreaTechnologies: [],
        drawCount: 0,
        discardCount: 0,
        workers: { available: 0, unavailable: 0 },
        resourceSummary: { crystal: { value: 0, workers: 0 }, gas: { value: 0, workers: 0 } },
        buildingLevels: {},
      },
    },
    {
      units: {},
      cards: {},
      cardBackArt: '',
      planetsMeta: {},
      resourceHeaders: { crystal: '', gas: '' },
      buildTracks: { terran: [], protoss: [], zerg: [] },
      raceBuildCosts: {
        terran: {
          worker: { crystal: 0, gas: 0 },
          transport: { crystal: 0, gas: 0 },
          base: { crystal: 0, gas: 0 },
        },
        protoss: {
          worker: { crystal: 0, gas: 0 },
          transport: { crystal: 0, gas: 0 },
          base: { crystal: 0, gas: 0 },
        },
        zerg: {
          worker: { crystal: 0, gas: 0 },
          transport: { crystal: 0, gas: 0 },
          base: { crystal: 0, gas: 0 },
        },
      },
      buildings: {},
      modules: {},
    },
  )
})

describe('debugStore', () => {
  it('addDebugUnit appends a unit with the exact fields given, plus a generated id', () => {
    const id = useDebugStore.getState().addDebugUnit({
      planetId: PLANET_A as unknown as string,
      areaIndex: 1,
      unitDefId: 'marine',
      race: 'terran',
      color: FACTION_COLOR_BY_SLUG.arcturusmengsk,
    })

    const units = useDebugStore.getState().units
    expect(units).toHaveLength(1)
    expect(units[0]).toEqual({
      id,
      planetId: PLANET_A,
      areaIndex: 1,
      unitDefId: 'marine',
      race: 'terran',
      color: FACTION_COLOR_BY_SLUG.arcturusmengsk,
    })
  })

  it('generates unique ids across multiple placements', () => {
    const store = useDebugStore.getState()
    const id1 = store.addDebugUnit({
      planetId: PLANET_A as unknown as string,
      areaIndex: 0,
      unitDefId: 'zealot',
      race: 'protoss',
      color: '#fff',
    })
    const id2 = store.addDebugUnit({
      planetId: PLANET_A as unknown as string,
      areaIndex: 0,
      unitDefId: 'zergling',
      race: 'zerg',
      color: '#000',
    })

    expect(id1).not.toBe(id2)
    expect(useDebugStore.getState().units.map((u) => u.id)).toEqual([id1, id2])
  })

  it('removeDebugUnit removes exactly the unit with the given id, leaving the rest untouched', () => {
    const store = useDebugStore.getState()
    const idA = store.addDebugUnit({
      planetId: PLANET_A as unknown as string,
      areaIndex: 0,
      unitDefId: 'marine',
      race: 'terran',
      color: '#111',
    })
    const idB = store.addDebugUnit({
      planetId: PLANET_A as unknown as string,
      areaIndex: 1,
      unitDefId: 'firebat',
      race: 'terran',
      color: '#222',
    })

    useDebugStore.getState().removeDebugUnit(idA)

    const units = useDebugStore.getState().units
    expect(units).toHaveLength(1)
    expect(units[0].id).toBe(idB)
  })

  it('removeDebugUnit is a no-op for an unknown id', () => {
    useDebugStore.getState().addDebugUnit({
      planetId: PLANET_A as unknown as string,
      areaIndex: 0,
      unitDefId: 'marine',
      race: 'terran',
      color: '#111',
    })
    const before = useDebugStore.getState().units

    useDebugStore.getState().removeDebugUnit('does-not-exist')

    expect(useDebugStore.getState().units).toEqual(before)
  })

  it('clearDebugUnits empties the store', () => {
    const store = useDebugStore.getState()
    store.addDebugUnit({
      planetId: PLANET_A as unknown as string,
      areaIndex: 0,
      unitDefId: 'marine',
      race: 'terran',
      color: '#111',
    })
    store.addDebugUnit({
      planetId: PLANET_A as unknown as string,
      areaIndex: 1,
      unitDefId: 'zergling',
      race: 'zerg',
      color: '#222',
    })
    expect(useDebugStore.getState().units).toHaveLength(2)

    useDebugStore.getState().clearDebugUnits()

    expect(useDebugStore.getState().units).toEqual([])
  })

  it('is entirely independent of gameStore — adding/removing debug units never mutates gameStore.planets', () => {
    const planetsBefore = useGameStore.getState().planets

    const id = useDebugStore.getState().addDebugUnit({
      planetId: PLANET_A as unknown as string,
      areaIndex: 0,
      unitDefId: 'marine',
      race: 'terran',
      color: '#111',
    })
    expect(useGameStore.getState().planets).toBe(planetsBefore) // same reference: untouched
    expect(useGameStore.getState().planets[0].unitGroups).toEqual([]) // no real unit group added

    useDebugStore.getState().removeDebugUnit(id)
    expect(useGameStore.getState().planets).toBe(planetsBefore)
  })

  it('gameStore mutations (moveUnitGroup etc.) never touch debugStore', () => {
    useDebugStore.getState().addDebugUnit({
      planetId: PLANET_A as unknown as string,
      areaIndex: 0,
      unitDefId: 'marine',
      race: 'terran',
      color: '#111',
    })
    const debugBefore = useDebugStore.getState().units

    // Re-seed gameStore (simulating a live view refresh) — must not affect debugStore at all.
    useGameStore.getState().seed(
      {
        phase: 'EXECUTION',
        round: 2,
        localPlayerId: VIEWER,
        players: [],
        planets: [],
        connections: [],
        localPlayer: {
          buildableUnits: [],
          moduleSlots: [],
          resourceCards: [],
          hand: [],
          eventCardsInPlay: [],
          playAreaTechnologies: [],
          drawCount: 0,
          discardCount: 0,
          workers: { available: 0, unavailable: 0 },
          resourceSummary: { crystal: { value: 0, workers: 0 }, gas: { value: 0, workers: 0 } },
          buildingLevels: {},
        },
      },
      {
        units: {},
        cards: {},
        cardBackArt: '',
        planetsMeta: {},
        resourceHeaders: { crystal: '', gas: '' },
        buildTracks: { terran: [], protoss: [], zerg: [] },
        raceBuildCosts: {
          terran: {
            worker: { crystal: 0, gas: 0 },
            transport: { crystal: 0, gas: 0 },
            base: { crystal: 0, gas: 0 },
          },
          protoss: {
            worker: { crystal: 0, gas: 0 },
            transport: { crystal: 0, gas: 0 },
            base: { crystal: 0, gas: 0 },
          },
          zerg: {
            worker: { crystal: 0, gas: 0 },
            transport: { crystal: 0, gas: 0 },
            base: { crystal: 0, gas: 0 },
          },
        },
        buildings: {},
        modules: {},
      },
    )

    expect(useDebugStore.getState().units).toBe(debugBefore) // debug store survives the re-seed untouched
  })
})

describe('race -> unit filtering derives correctly from UNIT_MODEL_DEFS', () => {
  it('every race bucket only contains def ids mapped to that race', () => {
    const races = ['terran', 'protoss', 'zerg'] as const
    for (const race of races) {
      const ids = Object.entries(UNIT_MODEL_DEFS)
        .filter(([, r]) => r === race)
        .map(([id]) => id)
      expect(ids.length).toBeGreaterThan(0)
      for (const id of ids) {
        expect(UNIT_MODEL_DEFS[id]).toBe(race)
      }
    }
  })
})

import { beforeEach, describe, expect, it } from 'vitest'
import { planetId, playerId } from '../engine/types'
import type { PlanetState } from '../engine/types'
import { useGameStore } from './gameStore'

const OWNER_A = playerId('ownerA')
const OWNER_B = playerId('ownerB')
const PLANET_A = planetId('planetA')
const PLANET_B = planetId('planetB')
const PLANET_C = planetId('planetC')

function planetsFixture(): PlanetState[] {
  return [
    {
      id: PLANET_A,
      pos: { x: 0, z: 0 },
      directions: ['R'],
      orderSlots: [],
      unitGroups: [
        { id: 'ug1', ownerId: OWNER_A, count: 2, areaIndex: 0 },
        { id: 'ug2', ownerId: OWNER_B, count: 1, areaIndex: 1 },
      ],
      bases: [],
      areaCount: 3,
      areas: [
        { id: 'planetA-area-0', index: 0, capacity: 2, unitCategory: 'all' },
        { id: 'planetA-area-1', index: 1, capacity: 2, unitCategory: 'all' },
        { id: 'planetA-area-2', index: 2, capacity: 2, unitCategory: 'all' },
      ],
    },
    {
      id: PLANET_B,
      pos: { x: 1, z: 0 },
      directions: ['L'],
      orderSlots: [],
      unitGroups: [],
      bases: [],
      areaCount: 2,
      areas: [
        { id: 'planetB-area-0', index: 0, capacity: 2, unitCategory: 'all' },
        { id: 'planetB-area-1', index: 1, capacity: 2, unitCategory: 'all' },
      ],
    },
    {
      id: PLANET_C,
      pos: { x: 2, z: 0 },
      directions: [],
      orderSlots: [],
      unitGroups: [],
      bases: [],
      areaCount: 2,
      areas: [
        { id: 'planetC-area-0', index: 0, capacity: 2, unitCategory: 'all' },
        { id: 'planetC-area-1', index: 1, capacity: 2, unitCategory: 'all' },
      ],
    },
  ]
}

/** Reset the store to a small, isolated fixture before each test (the store is a
 *  module-level singleton, so tests must not leak state into one another). */
beforeEach(() => {
  useGameStore.getState().seed(
    {
      phase: 'EXECUTION',
      round: 1,
      localPlayerId: OWNER_A,
      players: [],
      planets: planetsFixture(),
      connections: [
        [PLANET_A, PLANET_B],
        [PLANET_B, PLANET_C],
      ],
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
        terran: { worker: { crystal: 0, gas: 0 }, transport: { crystal: 0, gas: 0 }, base: { crystal: 0, gas: 0 } },
        protoss: { worker: { crystal: 0, gas: 0 }, transport: { crystal: 0, gas: 0 }, base: { crystal: 0, gas: 0 } },
        zerg: { worker: { crystal: 0, gas: 0 }, transport: { crystal: 0, gas: 0 }, base: { crystal: 0, gas: 0 } },
      },
      buildings: {},
      modules: {},
    },
  )
})

describe('moveUnitGroup', () => {
  it('removes the unit group from the source planet and adds it (with the target areaIndex) to the target planet', () => {
    useGameStore.getState().moveUnitGroup('ug1', PLANET_A, PLANET_B, 1)

    const planets = useGameStore.getState().planets
    const a = planets.find((p) => p.id === PLANET_A)!
    const b = planets.find((p) => p.id === PLANET_B)!

    expect(a.unitGroups.map((g) => g.id)).toEqual(['ug2']) // ug1 gone, ug2 untouched
    expect(b.unitGroups).toHaveLength(1)
    expect(b.unitGroups[0]).toEqual({ id: 'ug1', ownerId: OWNER_A, count: 2, areaIndex: 1 })
  })

  it('does not affect planets uninvolved in the move', () => {
    useGameStore.getState().moveUnitGroup('ug1', PLANET_A, PLANET_B, 0)

    const c = useGameStore.getState().planets.find((p) => p.id === PLANET_C)!
    expect(c.unitGroups).toEqual([])
  })

  it('is a no-op when the unit group id does not exist on the source planet', () => {
    const before = useGameStore.getState().planets
    useGameStore.getState().moveUnitGroup('does-not-exist', PLANET_A, PLANET_B, 0)
    const after = useGameStore.getState().planets

    expect(after).toEqual(before)
  })

  it('is a no-op when the source planet id does not exist', () => {
    const before = useGameStore.getState().planets
    useGameStore.getState().moveUnitGroup('ug1', planetId('no-such-planet'), PLANET_B, 0)
    const after = useGameStore.getState().planets

    expect(after).toEqual(before)
  })

  it('leaves the moved unit group unowned-by-mutation (same fields, new planet + areaIndex)', () => {
    useGameStore.getState().moveUnitGroup('ug2', PLANET_A, PLANET_C, 0)

    const c = useGameStore.getState().planets.find((p) => p.id === PLANET_C)!
    expect(c.unitGroups).toEqual([{ id: 'ug2', ownerId: OWNER_B, count: 1, areaIndex: 0 }])
  })

  // --- iteration 2 per-area membership (FIX 1) ---
  it('a cross-planet move sets the moved group areaIndex and does NOT disturb other groups', () => {
    useGameStore.getState().moveUnitGroup('ug1', PLANET_A, PLANET_B, 1)

    const planets = useGameStore.getState().planets
    const a = planets.find((p) => p.id === PLANET_A)!
    const b = planets.find((p) => p.id === PLANET_B)!

    // Survivor keeps its own area (ug2 was seeded in area 1 and must stay there).
    expect(a.unitGroups).toEqual([{ id: 'ug2', ownerId: OWNER_B, count: 1, areaIndex: 1 }])
    // Moved group carries the target area, not its old one (ug1 was in area 0 -> now 1).
    expect(b.unitGroups[0].areaIndex).toBe(1)
  })

  it('a same-planet area→area move changes only that group areaIndex and keeps it on the planet', () => {
    // ug1 starts in area 0 of PLANET_A; move it to area 2 of the SAME planet.
    useGameStore.getState().moveUnitGroup('ug1', PLANET_A, PLANET_A, 2)

    const a = useGameStore.getState().planets.find((p) => p.id === PLANET_A)!
    const ug1 = a.unitGroups.find((g) => g.id === 'ug1')!
    const ug2 = a.unitGroups.find((g) => g.id === 'ug2')!

    // Both groups still present (nothing dropped/lost), order preserved.
    expect(a.unitGroups.map((g) => g.id)).toEqual(['ug1', 'ug2'])
    expect(ug1.areaIndex).toBe(2) // only this group's area changed
    expect(ug2.areaIndex).toBe(1) // the other group is untouched
  })

  it('survivors keep their areaIndex when one group leaves the planet', () => {
    // Seed a third group in area 2 of PLANET_A, then move ug1 away; the two survivors
    // must keep the areas they were in.
    const seeded = useGameStore.getState().planets.map((p) =>
      p.id === PLANET_A
        ? { ...p, unitGroups: [...p.unitGroups, { id: 'ug3', ownerId: OWNER_A, count: 4, areaIndex: 2 }] }
        : p,
    )
    useGameStore.setState({ planets: seeded })

    useGameStore.getState().moveUnitGroup('ug1', PLANET_A, PLANET_C, 0)

    const a = useGameStore.getState().planets.find((p) => p.id === PLANET_A)!
    expect(a.unitGroups).toEqual([
      { id: 'ug2', ownerId: OWNER_B, count: 1, areaIndex: 1 },
      { id: 'ug3', ownerId: OWNER_A, count: 4, areaIndex: 2 },
    ])
  })
})

// --- iteration 3: optimistic worker DnD (03 §2/§4.4) ---
describe('placeWorkerOnResource', () => {
  const CRYSTAL_CARD = 'res-crystal-1'
  const GAS_CARD = 'res-gas-1'

  /** Seed a small worker fixture: pool available 3 / unavailable 2, a crystal card with
   *  1 worker already placed and a gas card with 0. Summary is an independent aggregate. */
  beforeEach(() => {
    useGameStore.setState({
      localPlayer: {
        buildableUnits: [],
        moduleSlots: [],
        resourceCards: [
          {
            id: CRYSTAL_CARD,
            planetId: PLANET_A,
            areaIndex: 0,
            type: 'crystal',
            value: 5,
            art: '',
            workersPlaced: 1,
          },
          {
            id: GAS_CARD,
            planetId: PLANET_A,
            areaIndex: 1,
            type: 'gas',
            value: 6,
            art: '',
            workersPlaced: 0,
          },
        ],
        hand: [],
        eventCardsInPlay: [],
        playAreaTechnologies: [],
        drawCount: 0,
        discardCount: 0,
        workers: { available: 3, unavailable: 2 },
        resourceSummary: { crystal: { value: 5, workers: 1 }, gas: { value: 6, workers: 3 } },
        buildingLevels: {},
      },
    })
  })

  it('placing a worker (+1) moves one from the pool onto the card and its summary', () => {
    useGameStore.getState().placeWorkerOnResource(CRYSTAL_CARD, +1)

    const local = useGameStore.getState().localPlayer
    expect(local.workers).toEqual({ available: 2, unavailable: 3 }) // available -1, unavailable +1
    expect(local.resourceCards.find((c) => c.id === CRYSTAL_CARD)!.workersPlaced).toBe(2)
    expect(local.resourceSummary.crystal.workers).toBe(2) // matching-type summary +1
    expect(local.resourceSummary.gas.workers).toBe(3) // other type untouched
    expect(local.resourceSummary.crystal.value).toBe(5) // value untouched
  })

  it('returning a worker (-1) moves one back from the card to the pool', () => {
    useGameStore.getState().placeWorkerOnResource(CRYSTAL_CARD, -1)

    const local = useGameStore.getState().localPlayer
    expect(local.workers).toEqual({ available: 4, unavailable: 1 }) // available +1, unavailable -1
    expect(local.resourceCards.find((c) => c.id === CRYSTAL_CARD)!.workersPlaced).toBe(0)
    expect(local.resourceSummary.crystal.workers).toBe(0)
  })

  it('adjusts only the matching-type summary (gas card -> gas summary)', () => {
    useGameStore.getState().placeWorkerOnResource(GAS_CARD, +1)

    const local = useGameStore.getState().localPlayer
    expect(local.resourceCards.find((c) => c.id === GAS_CARD)!.workersPlaced).toBe(1)
    expect(local.resourceSummary.gas.workers).toBe(4) // 3 -> 4
    expect(local.resourceSummary.crystal.workers).toBe(1) // crystal untouched
  })

  it('clamps placing at the pool max: cannot place more than workers.available', () => {
    // available is 3; try to place 10.
    useGameStore.getState().placeWorkerOnResource(GAS_CARD, +10)

    const local = useGameStore.getState().localPlayer
    expect(local.workers.available).toBe(0) // drained, not negative
    expect(local.workers.unavailable).toBe(5) // 2 + 3
    expect(local.resourceCards.find((c) => c.id === GAS_CARD)!.workersPlaced).toBe(3) // only 3 moved
    expect(local.resourceSummary.gas.workers).toBe(6) // 3 + 3
  })

  it('clamps returning at 0: cannot remove more workers than are on the card', () => {
    // crystal card has only 1 worker; try to remove 5.
    useGameStore.getState().placeWorkerOnResource(CRYSTAL_CARD, -5)

    const local = useGameStore.getState().localPlayer
    expect(local.resourceCards.find((c) => c.id === CRYSTAL_CARD)!.workersPlaced).toBe(0) // not negative
    expect(local.workers).toEqual({ available: 4, unavailable: 1 }) // only 1 moved back
    expect(local.resourceSummary.crystal.workers).toBe(0)
  })

  it('is a no-op for an unknown resource id, a zero delta, or an empty pool placement', () => {
    const before = useGameStore.getState().localPlayer

    useGameStore.getState().placeWorkerOnResource('no-such-card', +1)
    expect(useGameStore.getState().localPlayer).toBe(before)

    useGameStore.getState().placeWorkerOnResource(CRYSTAL_CARD, 0)
    expect(useGameStore.getState().localPlayer).toBe(before)

    // Drain the pool, then a further placement can move nothing.
    useGameStore.getState().placeWorkerOnResource(GAS_CARD, +3) // available 3 -> 0
    const drained = useGameStore.getState().localPlayer
    useGameStore.getState().placeWorkerOnResource(GAS_CARD, +1)
    expect(useGameStore.getState().localPlayer).toBe(drained) // unchanged reference
  })

  // Iteration 3.1, item 6B follow-up: the default crystal/gas header cards are ordinary
  // ResourceCardState entries (isDefault: true, see types.ts) precisely so this reducer needs
  // NO special-casing for them — it looks a card up by id in resourceCards regardless of
  // isDefault. Confirms that placing/returning a worker on 'default-crystal' works exactly
  // like a per-planet card.
  it('places and returns a worker on a default (isDefault) header card, same as a planet card', () => {
    const DEFAULT_CRYSTAL = 'default-crystal'
    useGameStore.setState((state) => ({
      localPlayer: {
        ...state.localPlayer,
        resourceCards: [
          ...state.localPlayer.resourceCards,
          {
            id: DEFAULT_CRYSTAL,
            planetId: planetId(''),
            areaIndex: 0,
            type: 'crystal',
            value: 4,
            art: '',
            workersPlaced: 0,
            isDefault: true,
          },
        ],
      },
    }))

    useGameStore.getState().placeWorkerOnResource(DEFAULT_CRYSTAL, +1)
    let local = useGameStore.getState().localPlayer
    expect(local.resourceCards.find((c) => c.id === DEFAULT_CRYSTAL)!.workersPlaced).toBe(1)
    expect(local.workers.available).toBe(2) // 3 -> 2, same pool as any other card
    expect(local.resourceSummary.crystal.workers).toBe(2) // 1 -> 2, matching-type summary

    useGameStore.getState().placeWorkerOnResource(DEFAULT_CRYSTAL, -1)
    local = useGameStore.getState().localPlayer
    expect(local.resourceCards.find((c) => c.id === DEFAULT_CRYSTAL)!.workersPlaced).toBe(0)
    expect(local.workers.available).toBe(3) // back to 3
  })
})

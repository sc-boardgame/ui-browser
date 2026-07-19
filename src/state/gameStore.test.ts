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
        drawCount: 0,
        discardCount: 0,
      },
    },
    {
      units: {},
      cards: {},
      cardBackArt: '',
      planetsMeta: {},
      resourceHeaders: { crystal: '', gas: '' },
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

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { Catalog, PlanetInHand, StartingForcesRosterRow } from '../../engine/types'
import { setupStagingItems, setupStepHasStagingRow } from './setupStagingModel'
import type { SetupStagingContext } from './setupStagingModel'

function catalogWithPlanets(entries: Record<string, { name: string; faceArt: string }>): Catalog {
  return {
    units: {},
    cards: {},
    cardBackArt: '',
    planetsMeta: entries as Catalog['planetsMeta'],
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
  }
}

const tarsonis: PlanetInHand = {
  engineId: 'engine-tarsonis',
  uiId: 'tarsonis',
  areaCount: 3,
  directions: ['U', 'L', 'D'],
}
const bhekarro: PlanetInHand = {
  engineId: 'engine-bhekarro',
  uiId: 'bhekarro',
  areaCount: 3,
  directions: ['U', 'D'],
}

const catalog = catalogWithPlanets({
  tarsonis: { name: 'Tarsonis', faceArt: '/assets/planets/tarsonis.jpg' },
  bhekarro: { name: 'Bhekar Ro', faceArt: '/assets/planets/bhekarro.jpg' },
})

const ctx = (
  step: SetupStagingContext['step'],
  pendingBaseDecisionForMe = false,
  hasLegalZAxisRoute = false,
): SetupStagingContext => ({
  step,
  pendingBaseDecisionForMe,
  hasLegalZAxisRoute,
  startingTransport: true,
})

describe('setupStagingItems — decision D5 step table', () => {
  it('PLACE_PLANETS_ROUND_1: my unplaced drawn planets, in the given (engine) order, no base', () => {
    const items = setupStagingItems(ctx('PLACE_PLANETS_ROUND_1'), [tarsonis, bhekarro], catalog, [])
    expect(items).toEqual([
      {
        kind: 'planet',
        engineId: 'engine-tarsonis',
        uiId: 'tarsonis',
        label: 'Tarsonis',
        art: '/assets/planets/tarsonis.jpg',
      },
      {
        kind: 'planet',
        engineId: 'engine-bhekarro',
        uiId: 'bhekarro',
        label: 'Bhekar Ro',
        art: '/assets/planets/bhekarro.jpg',
      },
    ])
  })

  it('PLACE_PLANETS_ROUND_1: appends the base token while a base decision is pending for me', () => {
    const items = setupStagingItems(ctx('PLACE_PLANETS_ROUND_1', true), [tarsonis], catalog, [])
    expect(items).toEqual([
      {
        kind: 'planet',
        engineId: 'engine-tarsonis',
        uiId: 'tarsonis',
        label: 'Tarsonis',
        art: '/assets/planets/tarsonis.jpg',
      },
      { kind: 'base' },
    ])
  })

  it('PLACE_PLANETS_ROUND_2: same row as round 1 — planets + base when pending', () => {
    const items = setupStagingItems(ctx('PLACE_PLANETS_ROUND_2', true), [bhekarro], catalog, [])
    expect(items).toEqual([
      {
        kind: 'planet',
        engineId: 'engine-bhekarro',
        uiId: 'bhekarro',
        label: 'Bhekar Ro',
        art: '/assets/planets/bhekarro.jpg',
      },
      { kind: 'base' },
    ])
  })

  it('PLACE_Z_AXIS_ROUTES: no item while nothing is legal — GAL-BG-120 is indistinguishable from not-my-turn (doc 04 §5)', () => {
    expect(setupStagingItems(ctx('PLACE_Z_AXIS_ROUTES'), [tarsonis], catalog, [])).toEqual([])
  })

  it('PLACE_Z_AXIS_ROUTES: one item, both ends, while a PlaceZAxisRoute is legal for me', () => {
    expect(
      setupStagingItems(ctx('PLACE_Z_AXIS_ROUTES', false, true), [tarsonis], catalog, []),
    ).toEqual([{ kind: 'zaxis' }])
  })

  it('PLACE_STARTING_FORCES: no roster ⇒ just the one transport item (Stream C, doc 05 §2, milestone C.1)', () => {
    expect(setupStagingItems(ctx('PLACE_STARTING_FORCES'), [tarsonis], catalog, [])).toEqual([
      { kind: 'transport' },
    ])
  })

  it('anything else (e.g. CHOOSE_FACTIONS): []', () => {
    expect(setupStagingItems(ctx('CHOOSE_FACTIONS'), [tarsonis], catalog, [])).toEqual([])
  })

  it('anything else (e.g. DRAW_PLANETS, a zero-player-agency step): []', () => {
    expect(setupStagingItems(ctx('DRAW_PLANETS'), [tarsonis], catalog, [])).toEqual([])
  })

  it('no pending base decision ⇒ no base item, even during a planet-placement step', () => {
    const items = setupStagingItems(ctx('PLACE_PLANETS_ROUND_1', false), [], catalog, [])
    expect(items).toEqual([])
  })
})

describe('setupStagingItems — unknown planet ui id', () => {
  let warn: ReturnType<typeof vi.spyOn>
  beforeEach(() => {
    warn = vi.spyOn(console, 'warn').mockImplementation(() => {})
  })
  afterEach(() => {
    warn.mockRestore()
  })

  it('omits a planet whose ui id has no Catalog.planetsMeta entry, and logs a diagnostic', () => {
    const unknown: PlanetInHand = {
      engineId: 'engine-mystery',
      uiId: 'not-a-real-planet',
      areaCount: 2,
      directions: ['L', 'R'],
    }
    const items = setupStagingItems(ctx('PLACE_PLANETS_ROUND_1'), [tarsonis, unknown], catalog, [])
    expect(items).toEqual([
      {
        kind: 'planet',
        engineId: 'engine-tarsonis',
        uiId: 'tarsonis',
        label: 'Tarsonis',
        art: '/assets/planets/tarsonis.jpg',
      },
    ])
    expect(warn).toHaveBeenCalledTimes(1)
    expect(warn.mock.calls[0]?.[0]).toContain('not-a-real-planet')
  })

  it('never defaults the label/art — a fully-unknown planet contributes nothing, not a placeholder row', () => {
    const unknown: PlanetInHand = {
      engineId: 'engine-mystery',
      uiId: 'not-a-real-planet',
      areaCount: 2,
      directions: ['L', 'R'],
    }
    vi.spyOn(console, 'warn').mockImplementation(() => {})
    const items = setupStagingItems(ctx('PLACE_PLANETS_ROUND_1'), [unknown], catalog, [])
    expect(items).toEqual([])
  })
})

describe('setupStagingItems — PLACE_STARTING_FORCES roster/transport rows (Stream C, doc 05 §2, milestone C.1)', () => {
  const roster: StartingForcesRosterRow[] = [
    { rosterIndex: 0, unitDefId: 'terran_marine', label: 'Marine' },
    { rosterIndex: 1, unitDefId: 'terran_marine', label: 'Marine' }, // identical type — must NOT collapse
    { rosterIndex: 2, unitDefId: 'terran_siege_tank', label: 'Siege Tank' },
  ]

  it('one item per roster entry, in catalog order, rosterIndex matching position, plus the one transport item', () => {
    const items = setupStagingItems(ctx('PLACE_STARTING_FORCES'), [], catalog, roster)
    expect(items).toEqual([
      { kind: 'unit', rosterIndex: 0, unitDefId: 'terran_marine', label: 'Marine' },
      { kind: 'unit', rosterIndex: 1, unitDefId: 'terran_marine', label: 'Marine' },
      { kind: 'unit', rosterIndex: 2, unitDefId: 'terran_siege_tank', label: 'Siege Tank' },
      { kind: 'transport' },
    ])
  })

  it('identical unit types are NOT collapsed into one stack', () => {
    const items = setupStagingItems(ctx('PLACE_STARTING_FORCES'), [], catalog, roster)
    const marines = items.filter((i) => i.kind === 'unit' && i.unitDefId === 'terran_marine')
    expect(marines).toHaveLength(2)
  })

  it('exactly one transport item, regardless of roster size (never driven by startingTransports)', () => {
    const bigRoster: StartingForcesRosterRow[] = Array.from({ length: 7 }, (_, i) => ({
      rosterIndex: i,
      unitDefId: 'terran_marine',
      label: 'Marine',
    }))
    const items = setupStagingItems(ctx('PLACE_STARTING_FORCES'), [], catalog, bigRoster)
    expect(items.filter((i) => i.kind === 'transport')).toHaveLength(1)
  })

  it('never sorts the roster — output order matches input order even if it were handed out of order', () => {
    const outOfOrder: StartingForcesRosterRow[] = [
      { rosterIndex: 2, unitDefId: 'terran_siege_tank', label: 'Siege Tank' },
      { rosterIndex: 0, unitDefId: 'terran_marine', label: 'Marine' },
    ]
    const items = setupStagingItems(ctx('PLACE_STARTING_FORCES'), [], catalog, outOfOrder)
    expect(items.slice(0, 2)).toEqual([
      { kind: 'unit', rosterIndex: 2, unitDefId: 'terran_siege_tank', label: 'Siege Tank' },
      { kind: 'unit', rosterIndex: 0, unitDefId: 'terran_marine', label: 'Marine' },
    ])
  })
})

describe('setupStepHasStagingRow', () => {
  it('is true for every D5 row step', () => {
    for (const step of [
      'PLACE_PLANETS_ROUND_1',
      'PLACE_PLANETS_ROUND_2',
      'PLACE_Z_AXIS_ROUTES',
      'PLACE_STARTING_FORCES',
    ] as const) {
      expect(setupStepHasStagingRow(step)).toBe(true)
    }
  })

  it('is false for every step with no row, including every zero-player-agency step', () => {
    for (const step of [
      'DETERMINE_FIRST_PLAYER',
      'CHOOSE_FACTIONS',
      'ASSEMBLE_EVENT_DECK',
      'DRAW_PLANETS',
      'SPLIT_DECKS',
      'DRAW_STARTING_HANDS',
    ] as const) {
      expect(setupStepHasStagingRow(step)).toBe(false)
    }
  })
})

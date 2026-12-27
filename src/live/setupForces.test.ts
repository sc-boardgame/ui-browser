import { describe, expect, it } from 'vitest'
import type { Command, PlayerView as WirePlayerView } from 'sc-console/core'
import type { ProjectionIndex } from './projection/projectView'
import { engineToUiPlanetId, PLANET_ID_MAPPING } from './projection/planetIdMap'
import { areaAcceptsRosterUnit, basePlanetUiId, routeAcceptsTransport } from './setupForces'

function makeIndex(over: Partial<ProjectionIndex> = {}): ProjectionIndex {
  return {
    unitsByGroup: new Map(),
    uiRouteByRouteId: new Map(),
    routeIdByUiRoute: new Map([['route-tarsonis-braken', 10]]),
    planetIdMap: PLANET_ID_MAPPING,
    layout: {} as ProjectionIndex['layout'],
    resourceCardIdByUiId: new Map(),
    baseIdByUiBase: new Map(),
    transportIdByUiMarker: new Map(),
    ...over,
  }
}

const cmd = (o: Record<string, unknown>): Command => o as unknown as Command

function placeStartingForces(unitAreaIndexes: number[], transportRoute: number) {
  return cmd({ '@type': 'PlaceStartingForces', player: 'p1', unitAreaIndexes, transportRoute })
}

describe('basePlanetUiId', () => {
  function view(bases: { owner: string; planet: string }[]): WirePlayerView {
    return {
      player: 'p1',
      state: {
        ruleset: { variants: [] },
        bases: bases.map((b) => ({
          key: { owner: b.owner, index: 0 },
          value: { id: { owner: b.owner, index: 0 }, planet: b.planet, areaIndex: 0 },
        })),
      },
    } as unknown as WirePlayerView
  }

  it('resolves the ui planet id of the viewer OWN base', () => {
    expect(
      basePlanetUiId(
        view([
          { owner: 'p2', planet: 'braken' },
          { owner: 'p1', planet: 'tarsonis' },
        ]),
      ),
    ).toBe('tarsonis')
  })

  it('is undefined when the viewer has no base yet', () => {
    expect(basePlanetUiId(view([{ owner: 'p2', planet: 'braken' }]))).toBeUndefined()
  })

  it('is undefined for an unknown engine planet id (never guesses)', () => {
    expect(basePlanetUiId(view([{ owner: 'p1', planet: 'not_a_real_planet' }]))).toBeUndefined()
  })
})

describe('in a scenario', () => {
  const quest = (player: string) =>
    ({
      player: 'p1',
      state: {
        ruleset: { broodWar: true, variants: ['QUEST_FOR_URAJ_AND_KHALIS'] },
        bases: [],
        flow: {
          stack: [
            {
              '@kind': 'SetupFrame',
              step: 'PLACE_STARTING_FORCES',
              pendingStartingForces: [{ player, force: { planet: 'torus' } }],
            },
          ],
        },
      },
    }) as unknown as WirePlayerView

  it('sends the forces to the planet the scenario names, before there is a base', () => {
    expect(basePlanetUiId(quest('p1'))).toBe(engineToUiPlanetId('torus'))
  })

  it('shows no planet while somebody else places', () => {
    expect(basePlanetUiId(quest('p2'))).toBeUndefined()
  })
})

describe('areaAcceptsRosterUnit', () => {
  const index = makeIndex()

  it('true when a legal candidate puts this roster index in this area, no partial yet', () => {
    const legal = [placeStartingForces([0, 1, 2], 10)]
    expect(areaAcceptsRosterUnit(legal, index, new Map(), 0, 0, null)).toBe(true)
    expect(areaAcceptsRosterUnit(legal, index, new Map(), 1, 1, null)).toBe(true)
  })

  it('false when NO legal candidate puts this roster index in this area', () => {
    const legal = [placeStartingForces([0, 1, 2], 10)]
    expect(areaAcceptsRosterUnit(legal, index, new Map(), 0, 2, null)).toBe(false)
  })

  it('tightens as the partial assignment fills in — a candidate must agree on every OTHER placed index', () => {
    const legal = [placeStartingForces([0, 1, 2], 10), placeStartingForces([0, 2, 1], 10)]
    // Roster index 1 already placed at area 2 (partial) — only the second candidate agrees.
    const partial = new Map([[1, 2]])
    expect(areaAcceptsRosterUnit(legal, index, partial, 2, 1, null)).toBe(true)
    expect(areaAcceptsRosterUnit(legal, index, partial, 2, 0, null)).toBe(false)
  })

  it('excludes the dragged roster index itself from the partial check (re-dragging an already-placed unit)', () => {
    const legal = [placeStartingForces([0, 1, 2], 10)]
    // partial still claims rosterIndex 0 is at area 0 (stale/self) — must not block moving it.
    const partial = new Map([[0, 0]])
    expect(areaAcceptsRosterUnit(legal, index, partial, 0, 0, null)).toBe(true)
  })

  it('false for an area no candidate uses at all — the GAL-BG-160 limit case, driven by legal, never a client check', () => {
    // Only ONE candidate for a 2-area planet — area 1 never appears for roster index 0 because the
    // engine already excluded every combination that would overflow it.
    const legal = [placeStartingForces([0, 1], 10)]
    expect(areaAcceptsRosterUnit(legal, index, new Map(), 0, 1, null)).toBe(false)
  })

  it('also requires agreement with the currently-chosen transport route', () => {
    const legal = [placeStartingForces([0, 1, 2], 10), placeStartingForces([0, 1, 2], 11)]
    // Only route 10 has a ui mapping in this index's fixture.
    expect(areaAcceptsRosterUnit(legal, index, new Map(), 0, 0, 'route-tarsonis-braken')).toBe(true)
  })

  it('refuses (never ignores) an unresolvable ui route id', () => {
    const legal = [placeStartingForces([0, 1, 2], 10)]
    expect(areaAcceptsRosterUnit(legal, index, new Map(), 0, 0, 'route-unknown-unknown')).toBe(
      false,
    )
  })

  it('ignores non-PlaceStartingForces commands in the legal set', () => {
    const legal = [cmd({ '@type': 'MoveUnit', player: 'p1' })]
    expect(areaAcceptsRosterUnit(legal, index, new Map(), 0, 0, null)).toBe(false)
  })
})

describe('routeAcceptsTransport', () => {
  const index = makeIndex()

  it('true when a legal candidate uses this route and agrees with the partial unit assignment', () => {
    const legal = [placeStartingForces([0, 1, 2], 10)]
    expect(routeAcceptsTransport(legal, index, new Map(), 'route-tarsonis-braken')).toBe(true)
  })

  it('false when the partial unit assignment disagrees with every candidate on this route', () => {
    const legal = [placeStartingForces([0, 1, 2], 10)]
    const partial = new Map([[0, 2]])
    expect(routeAcceptsTransport(legal, index, partial, 'route-tarsonis-braken')).toBe(false)
  })

  it('false for an unresolvable ui route id', () => {
    const legal = [placeStartingForces([0, 1, 2], 10)]
    expect(routeAcceptsTransport(legal, index, new Map(), 'route-unknown-unknown')).toBe(false)
  })

  it('false when no legal candidate uses this route (not connected to the base planet)', () => {
    const legal = [placeStartingForces([0, 1, 2], 11)]
    expect(routeAcceptsTransport(legal, index, new Map(), 'route-tarsonis-braken')).toBe(false)
  })
})

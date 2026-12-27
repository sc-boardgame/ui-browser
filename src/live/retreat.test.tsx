// @vitest-environment jsdom
/** Retreating on the map, on the board of ui-browser#179: a battle on tarsonis with two units too
 *  many, and only braken, across a route, to go to. */
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import type { Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { Command, PlayerView as WirePlayerView, SubmitResult, UnitId } from 'sc-console/core'
import { useConsoleStore } from '../console/consoleStore'
import type { PlanetState } from '../engine/types'
import { EMPTY_COMBAT_STATE, useCombatStore } from '../state/combatStore'
import { useGameStore } from '../state/gameStore'
import { useActionSlotStore } from './hud/actionSlotStore'
import { CommandsArea } from './hud/CommandsArea'
import { liveAcceptsUnitDrop, retreatAcceptsArea, submitUnitDrop } from './liveGestures'
import { useRetreatingUnits, type RetreatingUnit } from './liveReact'
import { useLiveStore } from './liveStore'
import { PLANET_ID_MAPPING } from './projection/planetIdMap'
import type { ProjectionIndex } from './projection/projectView'
import { clearRetreatDraft, useRetreatDraftStore } from './retreatDraft'
import { setLiveSession } from './sessionRegistry'
import { resetSubmitGuard } from './submitGuard'

const HYDRAS = 'ug-tarsonis-a3-p1-hydralisk'
const LINGS = 'ug-tarsonis-a3-p1-zergling'
const ROUTE = 4
const order = { owner: 'p1', type: 'MOBILIZE', special: false, index: 1 }
const hydra = (index: number): UnitId => ({ owner: 'p1', type: 'zerg_hydralisk', index })
const ling = (index: number): UnitId => ({ owner: 'p1', type: 'zerg_zergling', index })
const ALL = [hydra(0), hydra(1), ling(1), ling(2)]

const index = {
  unitsByGroup: new Map([
    [HYDRAS, [hydra(0), hydra(1)]],
    [LINGS, [ling(1), ling(2)]],
  ]),
  uiRouteByRouteId: new Map([[ROUTE, 'route-tarsonis-braken']]),
  routeIdByUiRoute: new Map(),
  planetIdMap: PLANET_ID_MAPPING,
  layout: {},
  resourceCardIdByUiId: new Map(),
  baseIdByUiBase: new Map(),
  transportIdByUiMarker: new Map(),
} as unknown as ProjectionIndex

const view = {
  player: 'p1',
  state: {
    flow: {
      stack: [
        {
          '@kind': 'BattleFrame',
          step: 'RESOLVE_RETREATS',
          planet: 'tarsonis',
          areaIndex: 3,
          order,
        },
      ],
    },
    players: [],
    routes: [],
    units: [],
  },
} as unknown as WirePlayerView

function pairs(units: UnitId[], size: number): UnitId[][] {
  if (size === 0) return [[]]
  return units.flatMap((u, i) => pairs(units.slice(i + 1), size - 1).map((rest) => [u, ...rest]))
}

/** What the server offers: every set of units, to every area. */
function offers(units: UnitId[], required: number, route: number | null = ROUTE): Command[] {
  return pairs(units, required).flatMap((set) =>
    [0, 1, 2, 3]
      .filter((area) => route !== null || area !== 3)
      .map(
        (destAreaIndex) =>
          ({
            '@type': 'Retreat',
            player: 'p1',
            order,
            units: set,
            route,
            destAreaIndex,
          }) as Command,
      ),
  )
}

const planet = (id: string, unitGroups: unknown[], capacity = 3): PlanetState =>
  ({
    id,
    unitGroups,
    areas: [0, 1, 2, 3].map((i) => ({ index: i, capacity })),
  }) as unknown as PlanetState

const submit = vi.fn<(cmd: Command) => Promise<SubmitResult>>()
const drag = (group: string, memberIndex: number) => ({ kind: 'unitGroup', id: group, memberIndex })
const sent = () => submit.mock.calls.map(([c]) => c as unknown as Record<string, unknown>)
const draftedUnits = () => useRetreatDraftStore.getState().units

let container: HTMLDivElement
let strip: HTMLDivElement
let root: Root
let retreating: readonly RetreatingUnit[] = []

function Probe() {
  retreating = useRetreatingUnits()
  return null
}

const button = (label: string) =>
  [...strip.querySelectorAll('button')].find((b) => b.textContent === label)

function drop(group: string, memberIndex: number, planetId: string, area: number) {
  act(() => submitUnitDrop(drag(group, memberIndex), planetId, area))
}

function start(legal: Command[], capacity = 3) {
  useGameStore.setState({
    planets: [
      planet('tarsonis', [
        { id: HYDRAS, ownerId: 'p1', count: 2, areaIndex: 3, unitDefId: 'hydralisk' },
        { id: LINGS, ownerId: 'p1', count: 2, areaIndex: 3, unitDefId: 'zergling' },
      ]),
      planet('braken', [], capacity),
    ],
  })
  act(() => {
    useLiveStore.getState().setProjection(view, index)
    useLiveStore.getState().setLegal(legal, 1, 'p1')
    root.render(
      <>
        <CommandsArea />
        <Probe />
      </>,
    )
  })
}

beforeEach(() => {
  resetSubmitGuard()
  submit.mockReset().mockResolvedValue({ ok: true, events: [] } as unknown as SubmitResult)
  setLiveSession({ submit } as never)
  useConsoleStore.setState({ activeSeat: 'p1', mapLive: true, notices: [] })
  useCombatStore.setState({ ...EMPTY_COMBAT_STATE, open: false })
  clearRetreatDraft()
  container = document.body.appendChild(document.createElement('div'))
  strip = document.body.appendChild(document.createElement('div'))
  useActionSlotStore.setState({ slot: strip })
  root = createRoot(container)
})

afterEach(() => {
  act(() => root.unmount())
  container.remove()
  strip.remove()
  useActionSlotStore.setState({ slot: null })
  useLiveStore.getState().clear()
  useConsoleStore.setState({ activeSeat: null })
  setLiveSession(null)
  clearRetreatDraft()
})

describe('where units may retreat to (#179)', () => {
  beforeEach(() => start(offers(ALL, 2)))

  it('lights the areas across the route and none on the planet of the battle', () => {
    for (const area of [0, 1, 2, 3]) {
      expect(retreatAcceptsArea('braken', area)).toBe(true)
      expect(retreatAcceptsArea('tarsonis', area)).toBe(false)
      expect(liveAcceptsUnitDrop(drag(HYDRAS, 0), 'tarsonis', area)).toBe(false)
    }
  })

  it('does nothing for a drop on the planet of the battle', () => {
    drop(HYDRAS, 0, 'tarsonis', 2)
    expect(submit).not.toHaveBeenCalled()
    expect(draftedUnits()).toEqual([])
  })

  it('leaves the areas of the battle planet open where the server offers them', () => {
    start(offers(ALL, 2, null))
    expect([0, 1, 2, 3].map((a) => retreatAcceptsArea('tarsonis', a))).toEqual([
      true,
      true,
      true,
      false,
    ])
  })
})

describe('the player drags the units that leave, one by one', () => {
  beforeEach(() => start(offers(ALL, 2)))

  it('sends exactly those units to that area, and only once all are placed', async () => {
    expect(strip.textContent).toContain('Retreat 2 of 4 units')
    drop(HYDRAS, 1, 'braken', 1)
    expect(submit).not.toHaveBeenCalled()
    expect(strip.textContent).toContain('1/2 placed')

    drop(LINGS, 0, 'braken', 1)
    await act(async () => {})
    expect(sent()).toEqual([
      expect.objectContaining({
        '@type': 'Retreat',
        units: [hydra(1), ling(1)],
        route: ROUTE,
        destAreaIndex: 1,
      }),
    ])
  })

  it('takes the rest to the same area only', () => {
    drop(HYDRAS, 1, 'braken', 1)
    expect([0, 1, 2, 3].map((a) => retreatAcceptsArea('braken', a))).toEqual([
      false,
      true,
      false,
      false,
    ])
    expect(liveAcceptsUnitDrop(drag(LINGS, 0), 'braken', 2)).toBe(false)
  })

  it('shows a placed unit in its new area', () => {
    drop(HYDRAS, 1, 'braken', 1)
    expect(retreating).toHaveLength(1)
    expect(retreating[0]).toMatchObject({ memberIndex: 1, planetId: 'braken', areaIndex: 1 })
    expect(retreating[0]!.group.id).toBe(HYDRAS)
  })

  it('moves the only placed unit on to another area, or back', () => {
    drop(HYDRAS, 1, 'braken', 1)
    drop(HYDRAS, 1, 'braken', 2)
    expect(useRetreatDraftStore.getState()).toMatchObject({
      units: [hydra(1)],
      to: { uiPlanetId: 'braken', areaIndex: 2 },
    })
    drop(HYDRAS, 1, 'tarsonis', 3)
    expect(draftedUnits()).toEqual([])
    expect(retreatAcceptsArea('braken', 0)).toBe(true)
  })

  it('takes a unit back with Undo', () => {
    drop(HYDRAS, 1, 'braken', 1)
    act(() => button('Undo')!.click())
    expect(draftedUnits()).toEqual([])
    expect(button('Undo')).toBeUndefined()
  })

  it('goes back to the battle', () => {
    act(() => button('Battle')!.click())
    expect(useCombatStore.getState().open).toBe(true)
  })

  it('starts over when the server refuses', async () => {
    submit.mockResolvedValue({ ok: false, rejection: { '@type': 'NotYourTurn' } } as never)
    drop(HYDRAS, 1, 'braken', 1)
    drop(LINGS, 0, 'braken', 1)
    await act(async () => {})
    expect(draftedUnits()).toEqual([])
  })
})

describe('when all of them must leave', () => {
  it('one drag takes them all, the dragged one first', async () => {
    start(offers([hydra(0), hydra(1), ling(1)], 3))
    expect(strip.textContent).toContain('all go with it')
    drop(HYDRAS, 1, 'braken', 0)
    await act(async () => {})
    expect(sent()).toEqual([
      expect.objectContaining({ units: [hydra(1), hydra(0), ling(1)], destAreaIndex: 0 }),
    ])
  })
})

describe('an area that is too small', () => {
  it('asks before units are lost', async () => {
    start(offers(ALL, 2), 1)
    drop(HYDRAS, 1, 'braken', 1)
    drop(LINGS, 0, 'braken', 1)
    await act(async () => {})
    expect(submit).not.toHaveBeenCalled()
    expect(strip.textContent).toContain('Too little room')

    act(() => button('Undo')!.click())
    expect(draftedUnits()).toEqual([hydra(1)])
    drop(LINGS, 1, 'braken', 1)
    await act(async () => button('Retreat')!.click())
    expect(sent()).toEqual([expect.objectContaining({ units: [hydra(1), ling(2)] })])
  })
})

it('says nothing on the map while the battle is still open', () => {
  useCombatStore.setState({ open: true })
  start(offers(ALL, 2))
  expect(strip.textContent).toBe('')
})

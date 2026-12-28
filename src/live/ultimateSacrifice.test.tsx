// @vitest-environment jsdom
/** Ultimate Sacrifice on the map: click the unit, click the area, confirm. */
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import type { Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { Command, PlayerView as WirePlayerView, SubmitResult, UnitId } from 'sc-console/core'
import { useConsoleStore } from '../console/consoleStore'
import { useClockStore } from '../state/clockStore'
import { useConfirmStore } from '../state/confirmStore'
import { useActionSlotStore } from './hud/actionSlotStore'
import { CommandsArea } from './hud/CommandsArea'
import { useLiveStore } from './liveStore'
import { PLANET_ID_MAPPING } from './projection/planetIdMap'
import type { ProjectionIndex } from './projection/projectView'
import { setLiveSession } from './sessionRegistry'
import { resetSubmitGuard } from './submitGuard'
import {
  clearSacrificePick,
  handleSacrificeAreaClick,
  handleSacrificeUnitClick,
  sacrificeAcceptsArea,
  sacrificeTokens,
  useSacrificePickStore,
} from './ultimateSacrifice'

const zealot = (index: number): UnitId => ({ owner: 'p1', type: 'protoss_zealot', index })
const ling = (index: number): UnitId => ({ owner: 'p2', type: 'zerg_zergling', index })

const HOME = { id: 'home', planet: 'tarsonis', area: 0, units: [zealot(0), zealot(1)] }
const FAR = { id: 'far', planet: 'braken', area: 1, units: [zealot(2)] }
const HERO = { id: 'hero', planet: 'tarsonis', area: 2, units: [zealot(3)] }
const ENEMY = { id: 'enemy', planet: 'tarsonis', area: 2, units: [ling(0), ling(1)] }
const GROUPS = [HOME, FAR, HERO, ENEMY]

const index = {
  unitsByGroup: new Map(GROUPS.map((g) => [g.id, g.units])),
  uiRouteByRouteId: new Map(),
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
        { '@kind': 'RegroupingFrame', step: 'CHOOSE_LEADERSHIP_CARDS', pendingStrategyChoices: [] },
      ],
    },
    players: [],
    routes: [],
    units: GROUPS.flatMap((g) =>
      g.units.map((id) => ({
        key: id,
        value: {
          id,
          location: { '@kind': 'InArea', planet: g.planet, areaIndex: g.area },
          mindControlledBy: null,
          heroFrom: g === HERO ? { faction: 'TASSADAR', stage: 'II', index: 0 } : null,
        },
      })),
    ),
  },
} as unknown as WirePlayerView

const offer = (sacrificed: UnitId, areaIndex: number) =>
  ({ '@type': 'UseUltimateSacrifice', player: 'p1', sacrificed, areaIndex }) as Command

/** What the server offers: each own unit with every area of its planet. */
const OFFERS = [0, 1, 2, 3].flatMap((unit) => [0, 1, 2].map((area) => offer(zealot(unit), area)))

const submit = vi.fn<(cmd: Command) => Promise<SubmitResult>>()
const picked = () => useSacrificePickStore.getState().unit
const asked = () => useConfirmStore.getState().pending?.request

let root: Root
let container: HTMLDivElement
let strip: HTMLDivElement

function clickUnit(group: (typeof GROUPS)[number], memberIndex: number): boolean {
  let handled = false
  act(() => {
    handled = handleSacrificeUnitClick({
      kind: 'unitGroup',
      id: group.id,
      from: group.planet,
      fromAreaIndex: group.area,
      memberIndex,
    })
  })
  return handled
}

function offerLegal(legal: Command[], seq = 1) {
  act(() => useLiveStore.getState().setLegal(legal, seq, 'p1'))
}

beforeEach(() => {
  resetSubmitGuard()
  submit.mockReset().mockResolvedValue({ ok: true, events: [] } as unknown as SubmitResult)
  setLiveSession({ submit } as never)
  useConsoleStore.setState({ activeSeat: 'p1', mapLive: true, notices: [] })
  clearSacrificePick()
  container = document.body.appendChild(document.createElement('div'))
  strip = document.body.appendChild(document.createElement('div'))
  useActionSlotStore.setState({ slot: strip })
  root = createRoot(container)
  act(() => {
    useLiveStore.getState().setProjection(view, index)
    useLiveStore.getState().setLegal(OFFERS, 1, 'p1')
    root.render(<CommandsArea />)
  })
})

afterEach(() => {
  act(() => root.unmount())
  useConfirmStore.getState().clear()
  useClockStore.getState().setClocks(null)
  useActionSlotStore.setState({ slot: null })
  useLiveStore.getState().clear()
  setLiveSession(null)
  container.remove()
  strip.remove()
})

describe('the request', () => {
  it('is one line in the phase strip, not a button per unit and area', () => {
    expect(strip.textContent).toContain('Pick your unit to sacrifice.')
    expect(document.querySelector('.live-commands')).toBeNull()
    expect(document.querySelectorAll('button')).toHaveLength(0)
  })

  it('is not replaced by an AI that wants to give up', () => {
    useConsoleStore.setState({ seats: ['p1'] as never })
    act(() =>
      useClockStore.getState().setClocks({
        gameLeftMs: null,
        timeUp: false,
        turn: null,
        seats: [],
        vote: null,
        forfeitOffers: [{ player: 'p2', voters: ['p1'], voted: [] }],
      }),
    )
    expect(strip.textContent).toContain('Pick your unit to sacrifice.')
    offerLegal([], 2)
    expect(strip.textContent).toContain('p2 wants to give up')
  })

  it('asks for the area next, and Back returns to the unit', () => {
    clickUnit(HOME, 1)
    expect(strip.textContent).toContain('Pick an area to wipe.')
    act(() => strip.querySelector('button')!.click())
    expect(picked()).toBeNull()
    expect(strip.textContent).toContain('Pick your unit to sacrifice.')
  })
})

describe('picking the unit', () => {
  it('marks the own units first, then only the picked one', () => {
    expect([...sacrificeTokens().keys()]).toEqual(['home#0', 'home#1', 'far#0', 'hero#0'])
    clickUnit(HOME, 1)
    expect([...sacrificeTokens()]).toEqual([['home#1', 'picked']])
  })

  it('lights only areas of the planet the unit is on', () => {
    expect(sacrificeAcceptsArea('tarsonis', 0)).toBe(false)
    clickUnit(HOME, 0)
    expect([0, 1, 2].map((a) => sacrificeAcceptsArea('tarsonis', a))).toEqual([true, true, true])
    expect(sacrificeAcceptsArea('braken', 1)).toBe(false)
  })

  it("does not pick an opponent's unit", () => {
    expect(clickUnit(ENEMY, 0)).toBe(true)
    expect(picked()).toBeNull()
    expect(asked()).toBeUndefined()
  })

  it('puts the picked unit back on a second click, and takes one on another planet instead', () => {
    clickUnit(HOME, 0)
    clickUnit(FAR, 0)
    expect(picked()).toEqual(zealot(2))
    clickUnit(FAR, 0)
    expect(picked()).toBeNull()
  })

  it('forgets a unit that is no longer offered', () => {
    clickUnit(HOME, 0)
    offerLegal([offer(zealot(2), 0)], 2)
    expect(picked()).toBeNull()
  })

  it('leaves every click alone when the card is not in play', () => {
    offerLegal([], 2)
    expect(clickUnit(HOME, 0)).toBe(false)
    expect(handleSacrificeAreaClick('tarsonis', 0)).toBe(false)
  })
})

describe('picking the area', () => {
  it('names who dies, spares heroes, and sends the offer once confirmed', async () => {
    clickUnit(HOME, 0)
    act(() => void handleSacrificeAreaClick('tarsonis', 2))
    expect(asked()?.title).toBe('Sacrifice your protoss_zealot?')
    expect(asked()?.detail).toBe("Also dies: p2's 2× zerg_zergling.")
    expect(submit).not.toHaveBeenCalled()
    await act(async () => useConfirmStore.getState().confirm())
    expect(submit).toHaveBeenCalledExactlyOnceWith(offer(zealot(0), 2))
  })

  it('counts the own units next to the sacrificed one', () => {
    clickUnit(HOME, 0)
    act(() => void handleSacrificeAreaClick('tarsonis', 0))
    expect(asked()?.detail).toBe('Also dies: your 1× protoss_zealot.')
  })

  it('says so when the area is empty', () => {
    clickUnit(HOME, 0)
    act(() => void handleSacrificeAreaClick('tarsonis', 1))
    expect(asked()?.detail).toBe('No other unit dies in this area.')
  })

  it("takes a click on another unit as a click on that unit's area", () => {
    clickUnit(HOME, 0)
    clickUnit(ENEMY, 1)
    expect(asked()?.detail).toBe("Also dies: p2's 2× zerg_zergling.")
  })

  it('sends nothing on Back and keeps the unit, to choose another area', async () => {
    clickUnit(HOME, 0)
    act(() => void handleSacrificeAreaClick('tarsonis', 2))
    await act(async () => useConfirmStore.getState().deny())
    expect(submit).not.toHaveBeenCalled()
    expect(picked()).toEqual(zealot(0))
  })
})

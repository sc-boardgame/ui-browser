/**
 * The Brood War Defend order (BW6): the legal-set matchers in `commandBridge.ts`'s Defend section
 * and the live gestures in `liveGestures.ts`'s — the planet-click chooser's "Defend order" row, the
 * Defend token drop on the picked planet (`UseDefendOrder`), unit drags into the defended area
 * (`MoveUnitForDefend`/`TransportUnitForDefend`) and "Done" or the automatic finish
 * (`PassDefendMoveUnits`).
 */
import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { Command, PlayerView as WirePlayerView } from 'sc-console/core'
import {
  defendInProgress,
  matchDefendUnitDrop,
  isOpenDefendArea,
  matchUseDefendOrder,
  matchUseDefendOrderOnPlanet,
} from './commandBridge'
import {
  DEFEND_NOTHING_MOVED,
  handlePlanetClick,
  liveAcceptsDefendOrderDrop,
  autoFinishDefendOrder,
  liveIsDefendedArea,
  liveAcceptsUnitDrop,
  liveDefendInProgress,
  liveDefendOrderPlanet,
  handleDefendOrderAreaClick,
  submitDefendOrderDrop,
  submitPassDefendMoveUnits,
  submitUnitDrop,
} from './liveGestures'
import type { ProjectionIndex } from './projection/projectView'
import { useConsoleStore } from '../console/consoleStore'
import { useChooserStore } from './hud/chooserStore'
import { useLiveToastStore } from './hud/liveToasts'
import { useDefendPlanetStore } from './defendPlanetStore'
import { useLiveStore } from './liveStore'
import { setLiveSession } from './sessionRegistry'

const unit = (index: number) => ({ owner: 'p1', index })
const useDefend = (planet: string, areaIndex: number): Command =>
  ({ '@type': 'UseDefendOrder', player: 'p1', planet, areaIndex }) as unknown as Command
const placeOrder = (planet: string): Command =>
  ({ '@type': 'PlaceOrder', player: 'p1', planet, type: 'BUILD' }) as unknown as Command
const moveForDefend = (u: number): Command =>
  ({ '@type': 'MoveUnitForDefend', player: 'p1', unit: unit(u) }) as unknown as Command
const transportForDefend = (u: number, route: number): Command =>
  ({ '@type': 'TransportUnitForDefend', player: 'p1', unit: unit(u), route }) as unknown as Command
const PASS: Command = { '@type': 'PassDefendMoveUnits', player: 'p1' } as unknown as Command
const other: Command = { '@type': 'PassBuildStep', player: 'p1' } as unknown as Command

/** A view whose top frame is `top` (a DefendFrame on Tarsonis area 1 by default). */
function wire(
  top: object | null = {
    '@kind': 'DefendFrame',
    player: 'p1',
    planet: 'tarsonis',
    areaIndex: 1,
    movedThisOrder: [unit(4)],
  },
): WirePlayerView {
  return {
    player: 'p1',
    state: {
      players: [],
      flow: { stack: top ? [top, { '@kind': 'PlanningFrame' }] : [{ '@kind': 'PlanningFrame' }] },
    },
  } as unknown as WirePlayerView
}

/** Group `ug-tarsonis-a0-p1` holds units 1 and 2 on Tarsonis; `ug-vyctorv-a0-p1` unit 3 on Vyctor V,
 *  connected to Tarsonis by route 7 (and to Bhekar Ro by route 8). */
const index = {
  unitsByGroup: new Map([
    ['ug-tarsonis-a0-p1', [unit(1), unit(2)]],
    ['ug-vyctorv-a0-p1', [unit(3)]],
  ]),
  uiRouteByRouteId: new Map([
    [7, 'route-tarsonis-vyctorv'],
    [8, 'route-bhekarro-vyctorv'],
  ]),
  planetIdMap: {
    uiIds: ['tarsonis', 'vyctorv', 'bhekarro'],
    toEngine: (ui: string) =>
      ({ tarsonis: 'tarsonis', vyctorv: 'vyctor_v', bhekarro: 'bhekar_ro' })[ui],
  },
} as unknown as ProjectionIndex

describe('the Defend token — UseDefendOrder', () => {
  const legal = [
    useDefend('tarsonis', 0),
    useDefend('tarsonis', 2),
    useDefend('vyctor_v', 1),
    placeOrder('tarsonis'),
    other,
  ]

  it('a drop matches exactly the offered order for that planet and area, in UI id space', () => {
    expect(
      matchUseDefendOrder(legal, { toUiPlanetId: 'vyctorv', toAreaIndex: 1 }).candidates,
    ).toEqual([useDefend('vyctor_v', 1)])
    expect(
      matchUseDefendOrder(legal, { toUiPlanetId: 'tarsonis', toAreaIndex: 1 }).candidates,
    ).toEqual([])
  })

  it("a planet click offers that planet's Defend orders, one per area", () => {
    expect(matchUseDefendOrderOnPlanet(legal, { uiPlanetId: 'tarsonis' }).candidates).toEqual([
      useDefend('tarsonis', 0),
      useDefend('tarsonis', 2),
    ])
  })
})

describe('unit drops while a Defend order is open — MoveUnitForDefend / TransportUnitForDefend', () => {
  const legal = [
    moveForDefend(1),
    moveForDefend(2),
    transportForDefend(3, 7),
    transportForDefend(3, 8),
    PASS,
  ]

  it('only a drop on the defended area matches', () => {
    expect(
      matchDefendUnitDrop(legal, index, wire(), {
        groupId: 'ug-tarsonis-a0-p1',
        toUiPlanetId: 'tarsonis',
        toAreaIndex: 0,
        memberIndex: 0,
      }).candidates,
    ).toEqual([])
    expect(
      matchDefendUnitDrop(legal, index, wire(), {
        groupId: 'ug-tarsonis-a0-p1',
        toUiPlanetId: 'tarsonis',
        toAreaIndex: 1,
        memberIndex: 1,
      }).candidates,
    ).toEqual([moveForDefend(2)])
  })

  it('a unit from another planet transports only across a route that reaches the defended planet', () => {
    expect(
      matchDefendUnitDrop(legal, index, wire(), {
        groupId: 'ug-vyctorv-a0-p1',
        toUiPlanetId: 'tarsonis',
        toAreaIndex: 1,
        memberIndex: 0,
      }).candidates,
    ).toEqual([transportForDefend(3, 7)])
  })

  it('matches nothing without an open DefendFrame', () => {
    expect(
      matchDefendUnitDrop(legal, index, wire(null), {
        groupId: 'ug-tarsonis-a0-p1',
        toUiPlanetId: 'tarsonis',
        toAreaIndex: 1,
      }).candidates,
    ).toEqual([])
  })
})

describe('the guard token — PassDefendMoveUnits', () => {
  it("its area is the open Defend order's own", () => {
    expect(isOpenDefendArea(wire(), { toUiPlanetId: 'tarsonis', toAreaIndex: 1 })).toBe(true)
    expect(isOpenDefendArea(wire(), { toUiPlanetId: 'tarsonis', toAreaIndex: 0 })).toBe(false)
    expect(isOpenDefendArea(wire(null), { toUiPlanetId: 'tarsonis', toAreaIndex: 1 })).toBe(false)
  })

  it('defendInProgress reads the frame, gated on PassDefendMoveUnits being offered to me', () => {
    expect(defendInProgress([PASS, moveForDefend(1)], wire())).toEqual({
      planet: 'tarsonis',
      areaIndex: 1,
      moved: 1,
      canMoveMore: true,
    })
    expect(defendInProgress([PASS], wire())?.canMoveMore).toBe(false)
    // An opponent's Defend order: the frame is open, but nothing is offered to me.
    expect(defendInProgress([], wire())).toBeNull()
    expect(defendInProgress([PASS], wire(null))).toBeNull()
  })
})

describe('the live gestures', () => {
  const submit = vi.fn()
  const session = {
    submit,
    catalog: { planetName: (id: string) => (id === 'tarsonis' ? 'Tarsonis' : id) },
  }

  beforeEach(() => {
    submit.mockReset()
    submit.mockResolvedValue({ ok: true, events: [] })
    useConsoleStore.setState({ activeSeat: 'p1', mapLive: true })
    useLiveStore.getState().clear()
    useChooserStore.getState().close()
    useDefendPlanetStore.getState().clear()
    useLiveToastStore.setState({ toasts: [] })
    setLiveSession(session as never)
  })

  it("Planning: a planet click's chooser adds one Defend order row, which picks the planet", () => {
    useLiveStore.getState().setProjection(wire(null), index)
    useLiveStore
      .getState()
      .setLegal(
        [placeOrder('tarsonis'), useDefend('tarsonis', 2), useDefend('vyctor_v', 0)],
        1,
        'p1',
      )
    handlePlanetClick('tarsonis')
    const request = useChooserStore.getState().request!
    expect(request.candidates).toEqual([placeOrder('tarsonis')])
    expect(request.extraRows?.map((r) => r.label)).toEqual(['place a Defend order on Tarsonis'])
    expect(liveDefendOrderPlanet()).toBeNull()
    request.extraRows![0]!.onPick()
    expect(liveDefendOrderPlanet()).toBe('tarsonis')
    expect(submit).not.toHaveBeenCalled()
  })

  it('a planet with only the Defend order offered still opens the chooser', () => {
    useLiveStore.getState().setProjection(wire(null), index)
    useLiveStore.getState().setLegal([useDefend('vyctor_v', 0)], 1, 'p1')
    handlePlanetClick('vyctorv')
    expect(useChooserStore.getState().request?.extraRows?.map((r) => r.label)).toEqual([
      'place a Defend order on vyctor_v',
    ])
    useChooserStore.getState().close()
    handlePlanetClick('bhekarro')
    expect(useChooserStore.getState().request).toBeNull()
  })

  it("the Defend token takes only the picked planet's offered areas, by drop or tap", async () => {
    useLiveStore.getState().setProjection(wire(null), index)
    useLiveStore
      .getState()
      .setLegal(
        [useDefend('tarsonis', 2), useDefend('vyctor_v', 0), placeOrder('tarsonis')],
        1,
        'p1',
      )
    expect(liveAcceptsDefendOrderDrop('tarsonis', 2)).toBe(false)
    useDefendPlanetStore.getState().choose('tarsonis')
    expect(liveAcceptsDefendOrderDrop('tarsonis', 1)).toBe(false)
    expect(liveAcceptsDefendOrderDrop('vyctorv', 0)).toBe(false)
    expect(liveAcceptsDefendOrderDrop('tarsonis', 2)).toBe(true)
    expect(handleDefendOrderAreaClick('tarsonis', 1)).toBe(false)
    await submitDefendOrderDrop('tarsonis', 2)
    expect(submit).toHaveBeenCalledWith(useDefend('tarsonis', 2))
    expect(useDefendPlanetStore.getState().planet).toBeNull()
  })

  it('the pick clears itself once the Defend order is no longer offered there', () => {
    useLiveStore.getState().setProjection(wire(null), index)
    useLiveStore.getState().setLegal([useDefend('tarsonis', 2)], 1, 'p1')
    useDefendPlanetStore.getState().choose('tarsonis')
    useLiveStore.getState().setLegal([other], 2, 'p1')
    expect(useDefendPlanetStore.getState().planet).toBeNull()
  })

  it('Defend order open: units drop into the defended area, the guard token closes it', async () => {
    useLiveStore.getState().setProjection(wire(), index)
    useLiveStore.getState().setLegal([moveForDefend(1), PASS], 1, 'p1')
    expect(liveDefendInProgress()).toEqual({
      planet: 'tarsonis',
      areaIndex: 1,
      moved: 1,
      canMoveMore: true,
    })
    const payload = { kind: 'unitGroup' as const, id: 'ug-tarsonis-a0-p1', memberIndex: 0 }
    expect(liveAcceptsUnitDrop(payload as never, 'tarsonis', 0)).toBe(false)
    expect(liveAcceptsUnitDrop(payload as never, 'tarsonis', 1)).toBe(true)
    submitUnitDrop(payload as never, 'tarsonis', 1)
    await vi.waitFor(() => expect(submit).toHaveBeenCalledWith(moveForDefend(1)))

    expect(liveIsDefendedArea('tarsonis', 0)).toBe(false)
    expect(liveIsDefendedArea('tarsonis', 1)).toBe(true)
    // Units can still move in: nothing is finished for the player.
    expect(autoFinishDefendOrder(false)).toBe(false)

    submit.mockClear()
    await submitPassDefendMoveUnits()
    expect(submit).toHaveBeenCalledWith(PASS)
  })

  it('once no unit can move in, the order finishes by itself, once per legal set', async () => {
    useLiveStore.getState().setProjection(wire(), index)
    useLiveStore.getState().setLegal([PASS], 7, 'p1')
    expect(autoFinishDefendOrder(false)).toBe(true)
    expect(autoFinishDefendOrder(false)).toBe(false)
    await vi.waitFor(() => expect(submit).toHaveBeenCalledTimes(1))
    expect(submit).toHaveBeenCalledWith(PASS)
    await new Promise((r) => setTimeout(r))
    expect(useLiveToastStore.getState().toasts).toEqual([])
  })

  it('says so when it finishes without a single unit moved in', async () => {
    const frame = { player: 'p1', planet: 'tarsonis', areaIndex: 1, movedThisOrder: [] }
    useLiveStore.getState().setProjection(wire({ '@kind': 'DefendFrame', ...frame }), index)
    useLiveStore.getState().setLegal([PASS], 8, 'p1')
    expect(autoFinishDefendOrder(false)).toBe(true)
    await vi.waitFor(() =>
      expect(useLiveToastStore.getState().toasts.map((t) => t.lines)).toEqual([
        [DEFEND_NOTHING_MOVED],
      ]),
    )
  })

  it('every read is off outside live mode', () => {
    useLiveStore.getState().setProjection(wire(), index)
    useLiveStore.getState().setLegal([useDefend('tarsonis', 2), PASS], 1, 'p1')
    useDefendPlanetStore.getState().choose('tarsonis')
    useConsoleStore.setState({ activeSeat: null })
    expect(liveDefendOrderPlanet()).toBeNull()
    expect(liveDefendInProgress()).toBeNull()
  })
})

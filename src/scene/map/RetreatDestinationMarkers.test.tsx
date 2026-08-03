// @vitest-environment jsdom
/**
 * RetreatDestinationMarkers.test.tsx — the map half of "choose where to retreat" (this task).
 *
 * Mounted through plain `react-dom` with no `<Canvas>` and no real R3F reconciler — this repo's
 * standing idiom for scene components (`BattleAreaMarker.test.tsx`, `CombatSkirmishClickTargets.
 * test.tsx`). R3F's intrinsic elements come out as lowercase custom elements (`<mesh>`,
 * `<circlegeometry>`), which is exactly what the queries below key on.
 *
 * `../../live/liveGestures` is partially replaced via the `importOriginal` spread pattern — every
 * export stays real (the whole point of this file is that the REAL matcher picks the REAL command
 * out of the REAL `legal`); only `handleSetupAreaClick` becomes a spy, because H-N1's literal
 * wording is *"a destination click must not also submit a `PlaceOrder` or trigger click-to-focus"*
 * and that spy is the falsifiable half of it. A bare-object mock would silently zero out the
 * transitive imports `liveReact.ts` needs — the mistake `BattleAreaMarker.test.tsx`'s header
 * records.
 *
 * ── what this file proves ──────────────────────────────────────────────────────────────────────
 *  - Nothing renders unless a destination pick is armed — a legal `Retreat` sitting in `legal` is
 *    NOT enough, so the ordinary live board is byte-identical to before this component existed.
 *  - The highlighted areas are exactly the ones `legal` offers, and the click hands on the
 *    server's own object by IDENTITY (`toBe`), never a lookalike.
 *  - H-N1: `stopPropagation` on BOTH `onPointerDown` and `onClick`, and `handleSetupAreaClick`
 *    never fires. Same honest caveat as `BattleAreaMarker.test.tsx`: this environment runs no
 *    raycaster, so what is provable here is that the stops are CALLED (which is the regression
 *    H-N1 actually guards against) — not R3F's multi-hit dispatch itself.
 *  - The highlight disappears with the OFFER, not only with a click — the reseed that concludes
 *    the battle empties `legal`, and a highlight that outlived it would sit over a finished game.
 */
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import type { Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

vi.mock('../../live/liveGestures', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../../live/liveGestures')>()
  return { ...actual, handleSetupAreaClick: vi.fn(() => false) }
})

import type { Command, PlayerView as WirePlayerView, SubmitResult, UnitId } from 'sc-console/core'
import {
  beginRetreatDestinationPick,
  endRetreatDestinationPick,
  handleSetupAreaClick,
  retreatDestinationPickActive,
} from '../../live/liveGestures'
import { useConsoleStore } from '../../console/consoleStore'
import { useLiveStore } from '../../live/liveStore'
import { useLiveToastStore } from '../../live/hud/liveToasts'
import { useChooserStore } from '../../live/hud/chooserStore'
import { useRetreatPickerStore } from '../../live/hud/retreatPickerStore'
import { setLiveSession } from '../../live/sessionRegistry'
import type { ProjectionIndex } from '../../live/projection/projectView'
import { PLANET_ID_MAPPING } from '../../live/projection/planetIdMap'
import { planetId, type PlanetId } from '../../engine/types'
import { PLANET_DISC_RADIUS } from '../constants'
import { areaSnappoints } from './areas'
import { RetreatDestinationMarkers, RETREAT_DESTINATION_Y } from './RetreatDestinationMarkers'

const TARSONIS: PlanetId = planetId('tarsonis')
const ELSEWHERE: PlanetId = planetId('antigaprime')
const areas = areaSnappoints(4, PLANET_DISC_RADIUS)

const DEFENDER = 'p-defender'
const MARINE_0: UnitId = { owner: DEFENDER, type: 'terran_marine', index: 0 }
const MARINE_1: UnitId = { owner: DEFENDER, type: 'terran_marine', index: 1 }

const wireCmd = (o: Record<string, unknown>): Command => o as unknown as Command

const retreat = (units: UnitId[], route: number | null, destAreaIndex: number): Command =>
  wireCmd({
    '@type': 'Retreat',
    player: DEFENDER,
    order: { owner: 'p-attacker', type: 'MOBILIZE', special: false, index: 0 },
    units,
    route,
    destAreaIndex,
  })

// The cross product `LegalCommandGenerator.legalRetreats` really emits: every unit combination ×
// every destination. Two unit sets over two destinations of the battle's OWN planet (areas 1, 3).
const R_M0_AREA1 = retreat([MARINE_0], null, 1)
const R_M1_AREA1 = retreat([MARINE_1], null, 1)
const R_M0_AREA3 = retreat([MARINE_0], null, 3)
const R_M1_AREA3 = retreat([MARINE_1], null, 3)
const ALL_RETREATS = [R_M0_AREA1, R_M1_AREA1, R_M0_AREA3, R_M1_AREA3]

// A `BTL-BG-290` full mandatory retreat, this task's own fixture: BOTH of the defender's units must
// retreat, so `combinations(ownUnits, requiredCount)` — `LegalCommandGenerator.combinations:1629-
// 1646` with `k === n` — has exactly ONE member. Area 1 is reachable no other way, so this is the
// unambiguous case `submitRetreatClick` submits directly.
const R_BOTH_AREA1 = retreat([MARINE_0, MARINE_1], null, 1)

function recordingSession(result: SubmitResult = { ok: true, events: [] } as SubmitResult) {
  const submit = vi.fn(async (_cmd: Command | Record<string, unknown>) => result)
  return { session: { submit } as never, submit }
}

/** A wire view whose TOP frame is a `BattleFrame` on tarsonis area 0 — what `battlePresence` reads
 *  to learn the SOURCE planet a same-planet retreat is measured against. `battle: false` drops it
 *  (the battle concluded), which is what the reseed after a retreat actually looks like. */
function wire(battle = true): WirePlayerView {
  const frame = {
    '@kind': 'BattleFrame',
    step: 'RESOLVE_RETREATS',
    awaiting: null,
    order: { owner: 'p-attacker', type: 'MOBILIZE', special: false, index: 0 },
    planet: 'tarsonis',
    areaIndex: 0,
    attacker: 'p-attacker',
    defender: DEFENDER,
    skirmishes: [],
    pending: { '@kind': 'Retreat', side: 'DEFENDER', requiredCount: 1 },
    battleWideDetector: [],
    triggeredSplash: [],
    battleWideBonus: [],
    mustPlayCardsFirstFaceUp: null,
    pendingAdaptiveDraw: null,
  }
  const execution = { '@kind': 'ExecutionFrame', current: 'p-attacker', revealed: null }
  return {
    player: DEFENDER,
    state: { flow: { stack: battle ? [frame] : [execution] }, routes: [], units: [] },
  } as unknown as WirePlayerView
}

function index(): ProjectionIndex {
  return {
    unitsByGroup: new Map(),
    uiRouteByRouteId: new Map(),
    routeIdByUiRoute: new Map(),
    planetIdMap: PLANET_ID_MAPPING,
    layout: {} as ProjectionIndex['layout'],
    resourceCardIdByUiId: new Map(),
    baseIdByUiBase: new Map(),
    transportIdByUiMarker: new Map(),
  }
}

let container: HTMLDivElement
let root: Root | null = null

function mount(planet: PlanetId = TARSONIS): void {
  act(() => {
    root = createRoot(container)
    root.render(<RetreatDestinationMarkers planetId={planet} areas={areas} />)
  })
}

function unmount(): void {
  if (root) {
    const r = root
    act(() => r.unmount())
    root = null
  }
}

/** The decals this component renders — one `<mesh>` per offered area. */
function decals(): Element[] {
  return [...container.querySelectorAll('mesh')]
}

/** Each decal's area index, recovered from its planet-local position. */
function decalAreaIndexes(): number[] {
  return decals().map((el) => {
    const [x, , z] = el.getAttribute('position')!.split(',').map(Number)
    return areas.findIndex((a) => a.local.x === x && a.local.z === z)
  })
}

function goLive(legal: Command[], battle = true): void {
  useConsoleStore.setState({ activeSeat: DEFENDER, mapLive: true, notices: [] })
  useLiveStore.getState().setProjection(wire(battle), index())
  useLiveStore.getState().setLegal(legal, 1, DEFENDER)
}

function reset(): void {
  endRetreatDestinationPick()
  useConsoleStore.setState({ activeSeat: null, mapLive: true, notices: [] })
  useLiveStore.getState().clear()
  useLiveToastStore.setState({ toasts: [] })
  useChooserStore.getState().close()
  useRetreatPickerStore.getState().close()
  setLiveSession(null)
  vi.mocked(handleSetupAreaClick).mockClear()
}

beforeEach(() => {
  container = document.createElement('div')
  document.body.appendChild(container)
  reset()
})

afterEach(() => {
  unmount()
  container.remove()
  reset()
})

describe('the board is untouched until a destination pick is actually armed', () => {
  it('a legal Retreat sitting in `legal` renders NOTHING on its own', () => {
    goLive(ALL_RETREATS)
    mount()
    expect(container.innerHTML).toBe('')
  })

  it('renders nothing in mock mode, armed or not', () => {
    useConsoleStore.setState({ activeSeat: null, mapLive: true })
    beginRetreatDestinationPick() // a no-op outside live mode
    mount()
    expect(container.innerHTML).toBe('')
    expect(retreatDestinationPickActive()).toBe(false)
  })

  it('renders nothing while live with no retreat on offer, even if something armed a pick', () => {
    goLive([])
    beginRetreatDestinationPick()
    mount()
    expect(container.innerHTML).toBe('')
  })
})

describe('armed: exactly the areas `legal` offers light up', () => {
  it('two destinations out of four areas — not all four, not one per legal command', () => {
    goLive(ALL_RETREATS)
    act(() => beginRetreatDestinationPick())
    mount()
    // Four legal `Retreat`s (2 unit sets × 2 destinations) collapse to TWO decals.
    expect(decals()).toHaveLength(2)
    expect(decalAreaIndexes().sort()).toEqual([1, 3])
  })

  it('each decal sits at its own area centroid, on the decal plane (above the area ring)', () => {
    goLive(ALL_RETREATS)
    act(() => beginRetreatDestinationPick())
    mount()
    const ys = decals().map((el) => Number(el.getAttribute('position')!.split(',')[1]))
    expect(ys).toEqual([RETREAT_DESTINATION_Y, RETREAT_DESTINATION_Y])
    // Above `TOKEN_Y` (0.22), where `AreaMarkers.tsx`'s own clickable ring lives — this is what
    // gives the ray something to hit FIRST, so H-N1's `stopPropagation` has something to stop.
    expect(RETREAT_DESTINATION_Y).toBeGreaterThan(0.22)
  })

  it('the decal is a forgiving CIRCLE, not a hairline ring (the battle-marker hit-proxy lesson)', () => {
    goLive(ALL_RETREATS)
    act(() => beginRetreatDestinationPick())
    mount()
    expect(container.querySelectorAll('circlegeometry')).toHaveLength(2)
    expect(container.querySelectorAll('ringgeometry')).toHaveLength(0)
  })

  it('a planet the retreat cannot reach gets no decals at all', () => {
    // Every offered retreat is `route: null` — a same-planet retreat — so only the battle's own
    // planet is a destination. This is `matchRetreatDrop`'s source-planet branch doing its job.
    goLive(ALL_RETREATS)
    act(() => beginRetreatDestinationPick())
    mount(ELSEWHERE)
    expect(container.innerHTML).toBe('')
  })

  it('with only ONE destination offered, exactly one area lights up', () => {
    goLive([R_M0_AREA1, R_M1_AREA1])
    act(() => beginRetreatDestinationPick())
    mount()
    expect(decalAreaIndexes()).toEqual([1])
  })
})

describe('the click: the SERVER’S OWN command, and the shipped picker', () => {
  it('clicking a destination hands `legal`’s own object (`toBe`) to the SHIPPED RetreatPicker store', () => {
    goLive(ALL_RETREATS)
    act(() => beginRetreatDestinationPick())
    mount()

    const area3 = decals()[decalAreaIndexes().indexOf(3)]!
    act(() => area3.dispatchEvent(new MouseEvent('click', { bubbles: true })))

    // Referential identity against the exact entry seeded into `legal` — a constructed lookalike
    // would pass `toEqual` and fail this.
    expect(useRetreatPickerStore.getState().pending).toBe(R_M0_AREA3)
    // No chooser: after the collapse, one area means one candidate.
    expect(useChooserStore.getState().request).toBe(null)
  })

  it('and the pick ENDS on the click — the viewport is owed its return before the picker appears', () => {
    goLive(ALL_RETREATS)
    act(() => beginRetreatDestinationPick())
    mount()
    expect(retreatDestinationPickActive()).toBe(true)

    act(() => decals()[0]!.dispatchEvent(new MouseEvent('click', { bubbles: true })))

    expect(retreatDestinationPickActive()).toBe(false)
    // …and the decals are gone with it, without a reseed.
    expect(container.innerHTML).toBe('')
  })

  it('a stale click after the offer vanished sends nothing and says so — never a silent no-op', () => {
    goLive(ALL_RETREATS)
    act(() => beginRetreatDestinationPick())
    mount()
    const decal = decals()[0]!
    // The reseed that concluded the battle lands between render and click — a real race, because
    // `decideRetreat` concludes the battle in the same call.
    useLiveStore.getState().setLegal([], 2, DEFENDER)

    act(() => decal.dispatchEvent(new MouseEvent('click', { bubbles: true })))

    expect(useRetreatPickerStore.getState().pending).toBe(null)
    expect(useLiveToastStore.getState().toasts.length).toBe(1)
  })
})

describe('the click submits DIRECTLY when the destination is unambiguous (this task)', () => {
  it('exactly one raw candidate ⇒ the wire, by identity — no chooser, no picker', async () => {
    const { session, submit } = recordingSession()
    setLiveSession(session)
    goLive([R_BOTH_AREA1])
    act(() => beginRetreatDestinationPick())
    mount()

    const decal = decals()[0]!
    await act(async () => {
      decal.dispatchEvent(new MouseEvent('click', { bubbles: true }))
      await Promise.resolve()
      await Promise.resolve()
    })

    // Selected from `legal` by identity, never constructed — `toBe`, not `toEqual`.
    expect(submit).toHaveBeenCalledTimes(1)
    expect(submit.mock.calls[0]![0]).toBe(R_BOTH_AREA1)
    // Neither shared surface was touched.
    expect(useChooserStore.getState().request).toBe(null)
    expect(useRetreatPickerStore.getState().pending).toBe(null)
    // The pick still ends and the board still goes dark, exactly as the ambiguous path does.
    expect(retreatDestinationPickActive()).toBe(false)
    expect(container.innerHTML).toBe('')
  })

  it('two combinations for the same destination ⇒ still the picker, unchanged — the escape hatch', () => {
    // `ALL_RETREATS` is deliberately AMBIGUOUS: area 3 is reachable by two different one-marine
    // combinations (`BTL-BG-260`'s excess-only retreat), so a full-set candidate does not exist and
    // this must still hand off to the shipped picker rather than guess.
    const { session, submit } = recordingSession()
    setLiveSession(session)
    goLive(ALL_RETREATS)
    act(() => beginRetreatDestinationPick())
    mount()

    const area3 = decals()[decalAreaIndexes().indexOf(3)]!
    act(() => area3.dispatchEvent(new MouseEvent('click', { bubbles: true })))

    expect(submit).not.toHaveBeenCalled()
    expect(useRetreatPickerStore.getState().pending).toBe(R_M0_AREA3)
  })
})

describe('H-N1 — a destination click must not also place an order or arm click-to-focus', () => {
  it('onClick calls e.stopPropagation() — the falsifiable guard', () => {
    goLive(ALL_RETREATS)
    act(() => beginRetreatDestinationPick())
    mount()

    const ev = new MouseEvent('click', { bubbles: true })
    const stopSpy = vi.spyOn(ev, 'stopPropagation')
    act(() => decals()[0]!.dispatchEvent(ev))

    expect(stopSpy).toHaveBeenCalled()
  })

  it('onPointerDown ALSO stops propagation — Planet.tsx’s ancestor click-to-focus never arms', () => {
    goLive(ALL_RETREATS)
    act(() => beginRetreatDestinationPick())
    mount()

    const ev = new MouseEvent('pointerdown', { bubbles: true, button: 0 })
    const stopSpy = vi.spyOn(ev, 'stopPropagation')
    act(() => decals()[0]!.dispatchEvent(ev))

    expect(stopSpy).toHaveBeenCalled()
  })

  it('the area’s own handler never fires — handleSetupAreaClick is not called', () => {
    goLive(ALL_RETREATS)
    act(() => beginRetreatDestinationPick())
    mount()

    act(() => decals()[0]!.dispatchEvent(new MouseEvent('click', { bubbles: true })))

    expect(handleSetupAreaClick).not.toHaveBeenCalled()
  })
})

describe('the highlight cannot outlive the offer', () => {
  it('cancelling the pick removes every decal', () => {
    goLive(ALL_RETREATS)
    act(() => beginRetreatDestinationPick())
    mount()
    expect(decals()).toHaveLength(2)

    act(() => endRetreatDestinationPick())

    expect(container.innerHTML).toBe('')
  })

  it('the concluding reseed removes them too, with nobody clicking anything', () => {
    // `decideRetreat` → `concludeBattle` in the same call: the battle's frame and its `legal` go
    // away together. A decal still on the board after that would be aiming at a finished game.
    goLive(ALL_RETREATS)
    act(() => beginRetreatDestinationPick())
    mount()
    expect(decals()).toHaveLength(2)

    act(() => {
      useLiveStore.getState().setProjection(wire(false), index())
      useLiveStore.getState().setLegal([], 2, DEFENDER)
    })

    expect(container.innerHTML).toBe('')
  })
})

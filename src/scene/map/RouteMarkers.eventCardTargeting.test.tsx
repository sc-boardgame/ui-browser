// @vitest-environment jsdom
/**
 * RouteMarkers.eventCardTargeting.test.tsx — the M3 map wiring (iteration 12; doc
 * `.../iteration12/02-architecture.md` §2.1, `07-implementation-seams.md` §2, `04-milestones.md`
 * §2.6's M3 row). **This is the card the maintainer actually reported**, verbatim: *"there is an
 * event card that destroys all transports on a route — I don't want to select the route in the
 * buttonarea, I want to click the route on the map!! When clicking that event card I want the
 * event cards to be hidden and then have a free view on the map where I can click the transport
 * route."* (Stellar Maelstrom, `DestroysTransportsOnChosenRoute`.)
 *
 * `eventCardTargeting.test.tsx` (M1) already proves the one-function property at the pure-logic
 * layer: `eventCardAcceptsRouteClick` IS the presence check `eventCardCommandForRouteClick` wraps,
 * so a highlight hook and a click handler calling either can never disagree. This file proves the
 * OTHER half — that `RouteMarkers.tsx`'s live-mode snappoint actually wires those two functions to
 * the ring color and to a real pointer gesture — mirroring `AreaMarkers.eventCardTargeting.test.tsx`
 * (M2) closely, one board feature over.
 *
 * Mounted through plain `react-dom`, no `<Canvas>`/no real R3F reconciler — this repo's standing
 * idiom for scene components. `<mesh>`/`<meshBasicMaterial>`/`<ringGeometry>`/`<circleGeometry>`
 * come out as lowercase custom elements with array/string props serialized onto attributes
 * (`position`, `color`, `args`), which is what the queries below key on. Every press dispatches a
 * REAL `pointerdown` before the `click` (05-testing.md §1's rule) — no `.click()`-only gesture
 * anywhere in this file.
 *
 * Each route snappoint now renders TWO co-located meshes (`RouteSnapRing`'s own doc comment): the
 * pre-existing thin visible ring, and a new bigger invisible `circleGeometry` hit target
 * (`ROUTE_PICK_RADIUS`) carrying the live-mode pointer handlers. `ringMeshForRoute`/
 * `hitMeshForRoute` below tell the two apart by their child geometry tag, never by DOM order.
 */
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import type { Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { Command, EventCardDefJson, EventCardResolution, PlayerView as WirePlayerView } from 'sc-console/core'
import { planetId, cardId, type PlanetId, type PlanetState } from '../../engine/types'
import { useConsoleStore } from '../../console/consoleStore'
import { useGameStore } from '../../state/gameStore'
import { useLiveStore } from '../../live/liveStore'
import { setLiveSession } from '../../live/sessionRegistry'
import { uiEventCardId } from '../../live/projection/projectCatalog'
import { useEventCardPlayStore } from '../../live/hud/eventCardPlayStore'
import { eventCardAcceptsRouteClick } from '../../live/eventCardTargeting'
import type { ProjectionIndex } from '../../live/projection/projectView'
import { PLANET_ID_MAPPING } from '../../live/projection/planetIdMap'
import { gridToWorld } from '../constants'
import { DROP_HIGHLIGHT_COLOR, ROUTE_PICK_RADIUS, SNAP_ANCHOR_COLOR } from '../sceneConstants'
import { routeSnappoints } from './routes'
import { RouteMarkers } from './RouteMarkers'

const cmd = (o: Record<string, unknown>): Command => o as unknown as Command
const res = (o: Record<string, unknown>): EventCardResolution => o as unknown as EventCardResolution

/** Stellar Maelstrom — `DestroysTransportsOnChosenRoute`, the M3 acceptance criterion's own
 *  example and the card the maintainer actually reported. */
const MAELSTROM = 14
const DEF: EventCardDefJson = {
  id: MAELSTROM,
  printedName: 'Stellar Maelstrom',
  effects: [{ kind: 'DestroysTransportsOnChosenRoute' }],
} as unknown as EventCardDefJson

// Three planets, three connections (a triangle) -> three distinct route snappoints, mirroring
// AreaMarkers' own "offer two of three, withhold the middle one" shape.
const PLANET_A = planetId('planetA')
const PLANET_B = planetId('planetB')
const PLANET_C = planetId('planetC')

function planetsFixture(): PlanetState[] {
  const areas = (prefix: string) => [
    { id: `${prefix}-area-0`, index: 0, capacity: 2, unitCategory: 'all' as const },
    { id: `${prefix}-area-1`, index: 1, capacity: 2, unitCategory: 'all' as const },
  ]
  return [
    { id: PLANET_A, pos: { x: 0, z: 0 }, directions: ['R', 'D'], orderSlots: [], unitGroups: [], bases: [], areaCount: 2, areas: areas('a') },
    { id: PLANET_B, pos: { x: 1, z: 0 }, directions: ['L'], orderSlots: [], unitGroups: [], bases: [], areaCount: 2, areas: areas('b') },
    { id: PLANET_C, pos: { x: 0, z: 1 }, directions: ['U'], orderSlots: [], unitGroups: [], bases: [], areaCount: 2, areas: areas('c') },
  ]
}

const CONNECTIONS: [PlanetId, PlanetId][] = [
  [PLANET_A, PLANET_B],
  [PLANET_B, PLANET_C],
  [PLANET_A, PLANET_C],
]

// The exact snap geometry `RouteMarkers.tsx` itself computes from the fixtures above — never
// hand-guessed, the same technique `AreaMarkers.eventCardTargeting.test.tsx` uses via
// `areaSnappoints`.
const SNAPS = routeSnappoints(
  planetsFixture().map((p) => ({ id: p.id as string, world: gridToWorld(p.pos.x, p.pos.z) })),
  CONNECTIONS.map(([a, b]) => [a as string, b as string]),
)

const UI_ROUTE_AB = `route-${PLANET_A}-${PLANET_B}`
const UI_ROUTE_BC = `route-${PLANET_B}-${PLANET_C}`
const UI_ROUTE_AC = `route-${PLANET_A}-${PLANET_C}`

// A REAL, non-identity wire<->ui route pair — proves the "matched, never constructed" seam
// actually translates, the same design choice `eventCardTargeting.test.tsx` makes for areas.
const WIRE_ROUTE_AB = 4
const WIRE_ROUTE_AC = 9
// route B-C (wire 11) is deliberately left OUT of `legal` and out of `uiRouteByRouteId` — the
// non-target case, mirroring AreaMarkers' unoffered "area 1".

function regroupingWireView(): WirePlayerView {
  return {
    player: 'p1',
    state: {
      flow: {
        stack: [
          { '@kind': 'RegroupingFrame', step: 'PLAY_EVENT_CARDS', owesDiscard: [], pendingStrategyChoices: [] },
        ],
      },
      players: [],
      routes: [],
      eventCards: [],
    },
  } as unknown as WirePlayerView
}

function index(): ProjectionIndex {
  return {
    unitsByGroup: new Map(),
    uiRouteByRouteId: new Map([
      [WIRE_ROUTE_AB, UI_ROUTE_AB],
      [WIRE_ROUTE_AC, UI_ROUTE_AC],
    ]),
    routeIdByUiRoute: new Map([
      [UI_ROUTE_AB, WIRE_ROUTE_AB],
      [UI_ROUTE_AC, WIRE_ROUTE_AC],
    ]),
    planetIdMap: PLANET_ID_MAPPING,
    layout: {} as ProjectionIndex['layout'],
    resourceCardIdByUiId: new Map(),
    baseIdByUiBase: new Map(),
    transportIdByUiMarker: new Map(),
  }
}

/** A `PlayEventCard` for `MAELSTROM`, carrying one `ChooseRouteChoice` naming `route`. */
function play(route: number): Command {
  return cmd({
    '@type': 'PlayEventCard',
    player: 'p1',
    cards: [MAELSTROM],
    resolutions: [{ key: MAELSTROM, value: res({ '@kind': 'ChooseRouteChoice', route }) }],
  })
}

/** Live at Regrouping Step 8, Stellar Maelstrom in hand and selected, `legal` offering exactly
 *  routes A-B and A-C (route B-C is deliberately NOT offered — the non-target case). */
function goLive(legal: Command[]): void {
  useConsoleStore.setState({ activeSeat: 'p1', mapLive: true, pendingConfirm: null, open: false, notices: [] })
  useGameStore.setState({ planets: planetsFixture(), connections: CONNECTIONS, routeMarkers: [] })
  useLiveStore.getState().setProjection(regroupingWireView(), index())
  useLiveStore.getState().setLegal(legal, 1, 'p1')
  useGameStore.setState((s) => ({
    localPlayer: { ...s.localPlayer, eventCardsInHand: [cardId(uiEventCardId(MAELSTROM))] },
  }))
  useEventCardPlayStore.setState({ selectedCardId: cardId(uiEventCardId(MAELSTROM)), trayHidden: false })
  setLiveSession({
    submit: async () => ({ ok: true, events: [] }),
    catalog: {
      eventCardDef: (id: number) => (id === MAELSTROM ? DEF : undefined),
      eventCardName: () => 'Stellar Maelstrom',
      planetName: (id: string) => id,
      resourceDef: () => undefined,
      buildingDef: () => undefined,
    },
  } as never)
}

const OFFERED_AB = play(WIRE_ROUTE_AB)
const OFFERED_AC = play(WIRE_ROUTE_AC)

let container: HTMLDivElement
let root: Root | null = null

function mount(): void {
  act(() => {
    root = createRoot(container)
    root.render(<RouteMarkers />)
  })
}

function unmount(): void {
  if (root) {
    const r = root
    act(() => r.unmount())
    root = null
  }
}

function meshes(): Element[] {
  return [...container.querySelectorAll('mesh')]
}

function worldOf(uiRouteId: string): { x: number; z: number } {
  const snap = SNAPS.find((s) => s.id === uiRouteId)
  if (!snap) throw new Error(`no snap fixture for ${uiRouteId}`)
  return snap.world
}

function meshesAt(uiRouteId: string): Element[] {
  const target = worldOf(uiRouteId)
  return meshes().filter((el) => {
    const pos = el.getAttribute('position')
    if (!pos) return false
    const [x, , z] = pos.split(',').map(Number)
    return x === target.x && z === target.z
  })
}

/** The thin, always-visible ring — carries the highlight color, never a pointer handler. */
function ringMeshForRoute(uiRouteId: string): Element {
  const found = meshesAt(uiRouteId).find((el) => el.querySelector('ringgeometry') !== null)
  if (!found) throw new Error(`no ring mesh for ${uiRouteId}`)
  return found
}

/** The bigger, invisible `ROUTE_PICK_RADIUS` circle — carries the live-mode click/pointerdown
 *  handlers. This is the element every gesture test below dispatches events on. */
function hitMeshForRoute(uiRouteId: string): Element {
  const found = meshesAt(uiRouteId).find((el) => el.querySelector('circlegeometry') !== null)
  if (!found) throw new Error(`no hit mesh for ${uiRouteId}`)
  return found
}

function ringColor(el: Element): string | null {
  return el.querySelector('meshbasicmaterial')?.getAttribute('color') ?? null
}

function reset(): void {
  useConsoleStore.setState({ activeSeat: null, mapLive: true, pendingConfirm: null, open: false, notices: [] })
  useLiveStore.getState().clear()
  useGameStore.setState({ planets: [], connections: [], routeMarkers: [] })
  useEventCardPlayStore.setState({ selectedCardId: null, trayHidden: false })
  setLiveSession(null)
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

describe('the one-function property: the ring highlight IS the click-acceptance set', () => {
  it('exactly the routes `legal` offers light up — not all three, not a fixture-matched guess', () => {
    goLive([OFFERED_AB, OFFERED_AC])
    mount()

    expect(ringColor(ringMeshForRoute(UI_ROUTE_AB))).toBe(DROP_HIGHLIGHT_COLOR)
    expect(ringColor(ringMeshForRoute(UI_ROUTE_BC))).toBe(SNAP_ANCHOR_COLOR)
    expect(ringColor(ringMeshForRoute(UI_ROUTE_AC))).toBe(DROP_HIGHLIGHT_COLOR)
  })

  it('the highlight set and the click-acceptance set are the SAME set, compared DIRECTLY (05-testing.md §2)', () => {
    // Not each compared against a fixture separately — this is the one-function property itself:
    // a highlight hook and a click handler both wrapping `eventCardAcceptsRouteClick` can never
    // drift, and this test would catch it even if BOTH sides drifted from the fixture the same way.
    goLive([OFFERED_AB, OFFERED_AC])
    mount()
    const allIds = [UI_ROUTE_AB, UI_ROUTE_BC, UI_ROUTE_AC]

    const highlighted = allIds.filter((id) => ringColor(ringMeshForRoute(id)) === DROP_HIGHLIGHT_COLOR).sort()
    const accepted = allIds.filter((id) => eventCardAcceptsRouteClick(id)).sort()

    expect(highlighted).toEqual(accepted)
    expect(highlighted).toEqual([UI_ROUTE_AB, UI_ROUTE_AC].sort())
  })

  it('withdrawing the offer (a re-seed) turns the ring dark again — never a stale highlight (H7)', () => {
    goLive([OFFERED_AB])
    mount()
    expect(ringColor(ringMeshForRoute(UI_ROUTE_AB))).toBe(DROP_HIGHLIGHT_COLOR)

    act(() => {
      useLiveStore.getState().setLegal([], 2, 'p1')
    })

    expect(ringColor(ringMeshForRoute(UI_ROUTE_AB))).toBe(SNAP_ANCHOR_COLOR)
  })
})

describe('a click on a highlighted route submits that offered command, by `toBe` identity', () => {
  it('route A-B: the exact `legal` element, never a lookalike', async () => {
    goLive([OFFERED_AB, OFFERED_AC])
    const { session, submit } = recordingSession()
    setLiveSession(session)
    mount()

    const mesh = hitMeshForRoute(UI_ROUTE_AB)
    await act(async () => {
      mesh.dispatchEvent(new MouseEvent('pointerdown', { bubbles: true, button: 0 }))
      mesh.dispatchEvent(new MouseEvent('click', { bubbles: true }))
      await Promise.resolve()
    })

    expect(submit).toHaveBeenCalledTimes(1)
    expect(submit.mock.calls[0]![0]).toBe(OFFERED_AB)
  })

  it('route A-C: the OTHER offered command, by identity — proves the click is matched, not just counted', async () => {
    goLive([OFFERED_AB, OFFERED_AC])
    const { session, submit } = recordingSession()
    setLiveSession(session)
    mount()

    const mesh = hitMeshForRoute(UI_ROUTE_AC)
    await act(async () => {
      mesh.dispatchEvent(new MouseEvent('pointerdown', { bubbles: true, button: 0 }))
      mesh.dispatchEvent(new MouseEvent('click', { bubbles: true }))
      await Promise.resolve()
    })

    expect(submit).toHaveBeenCalledTimes(1)
    expect(submit.mock.calls[0]![0]).toBe(OFFERED_AC)
  })
})

describe('a click on a NON-target route submits nothing and does not clear the selection', () => {
  it('route B-C (not offered): no submit, selection survives', async () => {
    goLive([OFFERED_AB, OFFERED_AC])
    const { session, submit } = recordingSession()
    setLiveSession(session)
    mount()

    const mesh = hitMeshForRoute(UI_ROUTE_BC)
    await act(async () => {
      mesh.dispatchEvent(new MouseEvent('pointerdown', { bubbles: true, button: 0 }))
      mesh.dispatchEvent(new MouseEvent('click', { bubbles: true }))
      await Promise.resolve()
    })

    expect(submit).not.toHaveBeenCalled()
    // The second half that matters (05-testing.md's own emphasis): a miss must not clear the
    // tray's selection out from under the player.
    expect(useEventCardPlayStore.getState().selectedCardId).toBe(cardId(uiEventCardId(MAELSTROM)))
  })
})

describe('hazard H4/H-N1 — this click must not also arm an ancestor gesture', () => {
  it('onClick stops propagation on a target route', () => {
    goLive([OFFERED_AB])
    mount()
    const mesh = hitMeshForRoute(UI_ROUTE_AB)

    const ev = new MouseEvent('click', { bubbles: true })
    const stopSpy = vi.spyOn(ev, 'stopPropagation')
    act(() => mesh.dispatchEvent(ev))

    expect(stopSpy).toHaveBeenCalled()
  })

  it('onPointerDown ALSO stops propagation on a target route', () => {
    goLive([OFFERED_AB])
    mount()
    const mesh = hitMeshForRoute(UI_ROUTE_AB)

    const ev = new MouseEvent('pointerdown', { bubbles: true, button: 0 })
    const stopSpy = vi.spyOn(ev, 'stopPropagation')
    act(() => mesh.dispatchEvent(ev))

    expect(stopSpy).toHaveBeenCalled()
  })

  it('a NON-target route does NOT stop propagation on pointerdown — no other gesture on this snap is disturbed', () => {
    goLive([OFFERED_AB])
    mount()
    const mesh = hitMeshForRoute(UI_ROUTE_BC)

    const ev = new MouseEvent('pointerdown', { bubbles: true, button: 0 })
    const stopSpy = vi.spyOn(ev, 'stopPropagation')
    act(() => mesh.dispatchEvent(ev))

    expect(stopSpy).not.toHaveBeenCalled()
  })
})

describe('the ROUTE_PICK_RADIUS hit-test geometry is pinned against its own constant', () => {
  it("the hit mesh's circle radius IS `ROUTE_PICK_RADIUS` — a later tuning change follows this test", () => {
    goLive([OFFERED_AB])
    mount()

    const args = hitMeshForRoute(UI_ROUTE_AB).querySelector('circlegeometry')!.getAttribute('args')
    const [radius] = args!.split(',').map(Number)
    expect(radius).toBe(ROUTE_PICK_RADIUS)
  })
})

describe('mock mode: byte-identical — zero event-card affordance anywhere', () => {
  it('no highlight even though the (mock-mode-inert) fixture would otherwise offer one', () => {
    goLive([OFFERED_AB])
    useConsoleStore.setState({ activeSeat: null }) // mock mode: no live seat
    mount()

    expect(ringColor(ringMeshForRoute(UI_ROUTE_AB))).toBe(SNAP_ANCHOR_COLOR)
  })

  it('a click in mock mode submits nothing through the event-card path', async () => {
    goLive([OFFERED_AB])
    const { session, submit } = recordingSession()
    setLiveSession(session)
    useConsoleStore.setState({ activeSeat: null })
    mount()

    // Live-mode-only handlers are not even attached (`live ? handler : undefined`), so the hit
    // mesh itself is present but inert — dispatching on it must not submit anything.
    const mesh = hitMeshForRoute(UI_ROUTE_AB)
    await act(async () => {
      mesh.dispatchEvent(new MouseEvent('pointerdown', { bubbles: true, button: 0 }))
      mesh.dispatchEvent(new MouseEvent('click', { bubbles: true }))
      await Promise.resolve()
    })

    expect(submit).not.toHaveBeenCalled()
  })
})

// ── fixtures used only below this line ──────────────────────────────────────────────────────────

function recordingSession(result: { ok: true; events: never[] } = { ok: true, events: [] }) {
  const submit = vi.fn(async (_cmd: Command | Record<string, unknown>) => result)
  const catalog = {
    eventCardDef: (id: number) => (id === MAELSTROM ? DEF : undefined),
    eventCardName: () => 'Stellar Maelstrom',
    planetName: (id: string) => id,
    resourceDef: () => undefined,
    buildingDef: () => undefined,
  }
  return { session: { submit, catalog } as never, submit }
}

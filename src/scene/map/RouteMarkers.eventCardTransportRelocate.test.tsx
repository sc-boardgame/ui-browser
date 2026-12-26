// @vitest-environment jsdom
/**
 * RouteMarkers.eventCardTransportRelocate.test.tsx — the M10 map wiring (iteration 12; doc
 * `.../iteration12/04-milestones.md` §2 Wave 4, `07-implementation-seams.md` §5 pattern). The
 * "move" sibling of `RouteMarkers.eventCardTransportGain.test.tsx` (M9's DRAG-a-TILE-onto-a-route
 * gesture), one gesture over: this drags an EXISTING transport marker, already on the board,
 * route→route.
 *
 * `RouteMarkerToken` itself (the coin model) is mocked — it loads a real `.obj` via
 * `@react-three/fiber`'s `useLoader`, which throws outside a real `<Canvas>`/Suspense tree (this
 * repo's own tests never mount it with a real `useLoader` for exactly that reason; every other
 * `RouteMarkers.*.test.tsx` file sidesteps it by keeping `gameStore.routeMarkers` EMPTY). This is
 * the first test file that needs an actual marker on screen, so it mocks the presentational-only
 * child (byte-for-byte the same technique `Planet.depletion.test.tsx` already uses for its own
 * heavy token children) and leaves `RouteMarkers.tsx`'s own logic — the thing under test — real.
 *
 * Every marker-press gesture below dispatches a REAL `pointerdown` (05-testing.md §1's rule, H1's
 * own "no `.click()`-only gesture") on the WRAPPING `<group>` `RouteMarkers.tsx` itself renders —
 * never on the mocked child. Route-side acceptance (`accepts`/`onDrop`) is read off the REAL
 * registered `RouteDropTarget`, mirroring `RouteMarkers.eventCardTransportGain.test.tsx`'s own
 * "read the registry directly" idiom (that file's header: "there is no DOM event to fake for a
 * registry entry itself").
 */
vi.mock('./tokens/RouteMarkerToken', () => ({
  RouteMarkerToken: () => <group data-route-marker-token="" />,
}))

import { act } from 'react'
import { createRoot } from 'react-dom/client'
import type { Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { Command, EventCardDefJson, PlayerView as WirePlayerView } from 'sc-console/core'
import { planetId, cardId, type PlanetId, type PlanetState } from '../../engine/types'
import { useConsoleStore } from '../../console/consoleStore'
import { useGameStore } from '../../state/gameStore'
import { useUiStore } from '../../state/uiStore'
import { useLiveStore } from '../../live/liveStore'
import { setLiveSession } from '../../live/sessionRegistry'
import { uiEventCardId } from '../../live/projection/projectCatalog'
import { useEventCardPlayStore } from '../../live/hud/eventCardPlayStore'
import { useEventCardComposeStore } from '../../live/hud/eventCardComposeStore'
import { liveAcceptsRelocateTransportDrop } from '../../live/liveGestures'
import type { ProjectionIndex } from '../../live/projection/projectView'
import { PLANET_ID_MAPPING } from '../../live/projection/planetIdMap'
import { gridToWorld } from '../constants'
import { DROP_HIGHLIGHT_COLOR, SNAP_ANCHOR_COLOR } from '../sceneConstants'
import { routeSnappoints } from './routes'
import { RouteMarkers } from './RouteMarkers'

const cmd = (o: Record<string, unknown>): Command => o as unknown as Command

// Emergency Rerouting's real printed effect (`eventCardPlay.test.ts`'s TAXONOMY row).
const EMERGENCY_REROUTING = 30
const DEF: EventCardDefJson = {
  id: EMERGENCY_REROUTING,
  printedName: 'Emergency Rerouting',
  effects: [{ kind: 'RelocatesOrGrantsTransports', maxTransportsToRelocate: 2, transportRouteCount: 1 }],
} as unknown as EventCardDefJson

const PLANET_A = planetId('planetA')
const PLANET_B = planetId('planetB')
const PLANET_C = planetId('planetC')

function planetsFixture(): PlanetState[] {
  const areas = (prefix: string) => [{ id: `${prefix}-area-0`, index: 0, capacity: 2, unitCategory: 'all' as const }]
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

const SNAPS = routeSnappoints(
  planetsFixture().map((p) => ({ id: p.id as string, world: gridToWorld(p.pos.x, p.pos.z) })),
  CONNECTIONS.map(([a, b]) => [a as string, b as string]),
)

const UI_ROUTE_AB = `route-${PLANET_A}-${PLANET_B}`
const UI_ROUTE_BC = `route-${PLANET_B}-${PLANET_C}`
const UI_ROUTE_AC = `route-${PLANET_A}-${PLANET_C}`

const WIRE_ROUTE_AB = 4
const WIRE_ROUTE_AC = 9
// route B-C (wire 11) is deliberately left OUT of `legal`/the index entirely — no marker starts
// there and no candidate ever names it as a destination — mirroring
// `RouteMarkers.eventCardTransportGain.test.tsx`'s own "offer two of three, withhold the middle
// one" shape, kept here purely as the uninvolved third route a couple of tests below check STAYS
// dark / still falls through to the pre-M10 behaviour.

const TRANSPORT_1 = { owner: 'p1', index: 0 }
const TRANSPORT_2 = { owner: 'p1', index: 1 }
// Each marker starts at the OTHER one's own destination route, deliberately (never at B-C, the
// route neither move ever names) — a distinct origin per marker keeps `clusterOffsets` a trivial
// `{x:0,z:0}` for each (no two markers ever share one snappoint here), which is what lets
// `markerGroup(uiRouteId)` below find each one by its exact, un-spread world position.
const UI_MARKER_1 = 'tr-p1-0' // starts at A-C; this session's own candidate moves it to A-B
const UI_MARKER_2 = 'tr-p1-1' // starts at A-B; this session's own candidate moves it to A-C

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
    transportIdByUiMarker: new Map([
      [UI_MARKER_1, TRANSPORT_1],
      [UI_MARKER_2, TRANSPORT_2],
    ]),
  }
}

/** A `PlayEventCard` for Emergency Rerouting, carrying one `RelocateTransportsChoice` naming BOTH
 *  moves at once — `RelocateTransportsChoice`'s own shape is one candidate per whole combination,
 *  unlike `GainTransportsChoice`'s one-route-per-candidate shape M9's own fixture reads. */
function relocateBoth(): Command {
  return cmd({
    '@type': 'PlayEventCard',
    player: 'p1',
    cards: [EMERGENCY_REROUTING],
    resolutions: [
      {
        key: EMERGENCY_REROUTING,
        value: {
          '@kind': 'RelocateTransportsChoice',
          moves: [
            { key: TRANSPORT_1, value: WIRE_ROUTE_AB },
            { key: TRANSPORT_2, value: WIRE_ROUTE_AC },
          ],
        },
      },
    ],
  })
}

const RELOCATE_MODEL = {
  kind: 'relocateTransports',
  max: 2,
  transports: { items: [], total: 0, noun: 'transports' },
  routes: { items: [], total: 0, noun: 'routes' },
} as never

function routeMarkersFixture() {
  return [
    { id: UI_MARKER_1, routeId: UI_ROUTE_AC, heroArt: undefined },
    { id: UI_MARKER_2, routeId: UI_ROUTE_AB, heroArt: undefined },
  ]
}

/** Live at Regrouping Step 8, Emergency Rerouting selected, the "move" branch already chosen, and
 *  both transports on the board (see `routeMarkersFixture`'s own comment for where). */
function goLive(legal: Command[], { withBranchChosen = true } = {}): void {
  useConsoleStore.setState({ activeSeat: 'p1', mapLive: true, pendingConfirm: null, open: false, notices: [] })
  useGameStore.setState({ planets: planetsFixture(), connections: CONNECTIONS, routeMarkers: routeMarkersFixture() })
  useLiveStore.getState().setProjection(regroupingWireView(), index())
  useLiveStore.getState().setLegal(legal, 1, 'p1')
  useGameStore.setState((s) => ({
    localPlayer: { ...s.localPlayer, eventCardsInHand: [cardId(uiEventCardId(EMERGENCY_REROUTING))] },
  }))
  useEventCardPlayStore.setState({ selectedCardId: cardId(uiEventCardId(EMERGENCY_REROUTING)), trayHidden: false })
  if (withBranchChosen) useEventCardComposeStore.getState().setBranch('transportMoves', RELOCATE_MODEL)
  setLiveSession({
    submit: async () => ({ ok: true, events: [] }),
    catalog: {
      eventCardDef: (id: number) => (id === EMERGENCY_REROUTING ? DEF : undefined),
      eventCardName: () => 'Emergency Rerouting',
      planetName: (id: string) => id,
      resourceDef: () => undefined,
      buildingDef: () => undefined,
    },
  } as never)
}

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

function elementsAtPosition(tag: string, world: { x: number; z: number }): Element[] {
  return [...container.querySelectorAll(tag)].filter((el) => {
    const pos = el.getAttribute('position')
    if (!pos) return false
    const [x, , z] = pos.split(',').map(Number)
    return x === world.x && z === world.z
  })
}

function ringMeshForRoute(uiRouteId: string): Element {
  const found = elementsAtPosition('mesh', worldOf(uiRouteId)).find((el) => el.querySelector('ringgeometry') !== null)
  if (!found) throw new Error(`no ring mesh for ${uiRouteId}`)
  return found
}

function ringColor(el: Element): string | null {
  return el.querySelector('meshbasicmaterial')?.getAttribute('color') ?? null
}

/** The wrapping `<group>` `RouteMarkers.tsx` itself renders for one marker — identified by its
 *  OWN position (the marker's origin route's snap world position; every fixture marker here has a
 *  distinct origin, so no `clusterOffsets` spread arithmetic is needed) and distinguished from the
 *  outer root `<group>` (no `position` prop at all) by requiring one. */
function markerGroup(uiOriginRouteId: string): Element {
  const found = elementsAtPosition('group', worldOf(uiOriginRouteId))[0]
  if (!found) throw new Error(`no marker wrapper group at ${uiOriginRouteId}`)
  return found
}

/** The REAL registered `RouteDropTarget` for `uiRouteId`. */
function dropTargetFor(uiRouteId: string) {
  const target = useUiStore.getState().dropTargets[uiRouteId]
  if (!target) throw new Error(`no registered drop target for ${uiRouteId}`)
  return target
}

function reset(): void {
  useConsoleStore.setState({ activeSeat: null, mapLive: true, pendingConfirm: null, open: false, notices: [] })
  useLiveStore.getState().clear()
  useGameStore.setState({ planets: [], connections: [], routeMarkers: [] })
  useGameStore.setState({ localPlayer: { eventCardsInHand: [], pendingEventCardResolution: undefined } as never })
  useEventCardPlayStore.setState({ selectedCardId: null, trayHidden: false })
  useEventCardComposeStore.getState().clear()
  useUiStore.getState().setDrag(null)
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

describe('routeMarkerDraggable via a REAL pointerdown on the marker\'s own wrapping <group>', () => {
  it('an eligible marker starts a drag: `uiStore.drag` is set with its OWN id and kind', () => {
    goLive([relocateBoth()])
    mount()

    const group = markerGroup(UI_ROUTE_AC) // marker 1's own, un-shared origin
    act(() => {
      group.dispatchEvent(new MouseEvent('pointerdown', { bubbles: true, button: 0 }))
    })

    const drag = useUiStore.getState().drag
    expect(drag).not.toBeNull()
    expect(drag?.kind).toBe('routeMarker')
    expect(drag?.entityId).toBe(UI_MARKER_1)
  })

  it('the OTHER eligible marker starts ITS OWN drag, by identity — proves this is matched, not just counted', () => {
    goLive([relocateBoth()])
    mount()

    const group = markerGroup(UI_ROUTE_AB) // marker 2's own, un-shared origin
    act(() => {
      group.dispatchEvent(new MouseEvent('pointerdown', { bubbles: true, button: 0 }))
    })

    expect(useUiStore.getState().drag?.entityId).toBe(UI_MARKER_2)
  })

  it('BEFORE the "move" branch is chosen: pressing a marker starts NO drag at all (H12)', () => {
    goLive([relocateBoth()], { withBranchChosen: false })
    mount()

    const group = markerGroup(UI_ROUTE_AC)
    act(() => {
      group.dispatchEvent(new MouseEvent('pointerdown', { bubbles: true, button: 0 }))
    })

    expect(useUiStore.getState().drag).toBeNull()
  })

  it('mock mode: pressing a marker still starts a drag unconditionally — byte-identical to before this milestone', () => {
    goLive([relocateBoth()])
    useConsoleStore.setState({ activeSeat: null }) // mock mode
    mount()

    const group = markerGroup(UI_ROUTE_AC)
    act(() => {
      group.dispatchEvent(new MouseEvent('pointerdown', { bubbles: true, button: 0 }))
    })

    expect(useUiStore.getState().drag).not.toBeNull()
  })
})

describe('the ring highlight tracks the ACTUAL in-flight drag, one specific transport at a time', () => {
  it('before any drag starts: no route highlights, even with an active session', () => {
    goLive([relocateBoth()])
    mount()

    expect(ringColor(ringMeshForRoute(UI_ROUTE_AB))).toBe(SNAP_ANCHOR_COLOR)
    expect(ringColor(ringMeshForRoute(UI_ROUTE_AC))).toBe(SNAP_ANCHOR_COLOR)
  })

  it('while dragging transport 1: ONLY its own destination (A-B) lights up, not transport 2\'s (A-C)', () => {
    goLive([relocateBoth()])
    mount()

    act(() => {
      useUiStore.getState().setDrag({ entityId: UI_MARKER_1, kind: 'routeMarker', fromPlanet: null, fromRoute: UI_ROUTE_AC })
    })

    expect(ringColor(ringMeshForRoute(UI_ROUTE_AB))).toBe(DROP_HIGHLIGHT_COLOR)
    expect(ringColor(ringMeshForRoute(UI_ROUTE_AC))).toBe(SNAP_ANCHOR_COLOR)
  })

  it('while dragging transport 2: the highlight set flips to ITS OWN destination (A-C)', () => {
    goLive([relocateBoth()])
    mount()

    act(() => {
      useUiStore.getState().setDrag({ entityId: UI_MARKER_2, kind: 'routeMarker', fromPlanet: null, fromRoute: UI_ROUTE_AB })
    })

    expect(ringColor(ringMeshForRoute(UI_ROUTE_AC))).toBe(DROP_HIGHLIGHT_COLOR)
    expect(ringColor(ringMeshForRoute(UI_ROUTE_AB))).toBe(SNAP_ANCHOR_COLOR)
  })

  it('the highlight IS the SAME presence check the drop target\'s own `accepts` uses (05-testing.md §2)', () => {
    goLive([relocateBoth()])
    mount()
    act(() => {
      useUiStore.getState().setDrag({ entityId: UI_MARKER_1, kind: 'routeMarker', fromPlanet: null, fromRoute: UI_ROUTE_AC })
    })

    const allIds = [UI_ROUTE_AB, UI_ROUTE_AC]
    const highlighted = allIds.filter((id) => ringColor(ringMeshForRoute(id)) === DROP_HIGHLIGHT_COLOR)
    const accepted = allIds.filter((id) => liveAcceptsRelocateTransportDrop(UI_MARKER_1, id))
    expect(highlighted).toEqual(accepted)
    expect(highlighted).toEqual([UI_ROUTE_AB])
  })

  it('ending the drag (drag cleared) turns every ring dark again', () => {
    goLive([relocateBoth()])
    mount()
    act(() => {
      useUiStore.getState().setDrag({ entityId: UI_MARKER_1, kind: 'routeMarker', fromPlanet: null, fromRoute: UI_ROUTE_AC })
    })
    expect(ringColor(ringMeshForRoute(UI_ROUTE_AB))).toBe(DROP_HIGHLIGHT_COLOR)

    act(() => {
      useUiStore.getState().setDrag(null)
    })

    expect(ringColor(ringMeshForRoute(UI_ROUTE_AB))).toBe(SNAP_ANCHOR_COLOR)
  })
})

describe('the registered `RouteDropTarget` accepts and commits a `routeMarker` drop, per M10 gating', () => {
  it('accepts transport 1 onto ITS OWN destination, refuses it onto transport 2\'s', () => {
    goLive([relocateBoth()])
    mount()

    expect(dropTargetFor(UI_ROUTE_AB).accepts({ kind: 'routeMarker', id: UI_MARKER_1 })).toBe(true)
    expect(dropTargetFor(UI_ROUTE_AC).accepts({ kind: 'routeMarker', id: UI_MARKER_1 })).toBe(false)
  })

  it('onDrop composes into `eventCardComposeStore.picked` — never submits on its own', async () => {
    goLive([relocateBoth()])
    const submit = vi.fn(async (_cmd: Command) => ({ ok: true as const, events: [] as never[] }))
    setLiveSession({
      submit,
      catalog: {
        eventCardDef: (id: number) => (id === EMERGENCY_REROUTING ? DEF : undefined),
        eventCardName: () => 'Emergency Rerouting',
        planetName: (id: string) => id,
        resourceDef: () => undefined,
        buildingDef: () => undefined,
      },
    } as never)
    mount()

    act(() => dropTargetFor(UI_ROUTE_AB).onDrop({ kind: 'routeMarker', id: UI_MARKER_1 }))
    await act(async () => {
      await Promise.resolve()
    })

    expect(submit).not.toHaveBeenCalled()
    expect(useEventCardComposeStore.getState().picked).toHaveLength(1)
  })

  it('onDrop on a pairing this session never offered is a silent no-op — no optimistic local move either', () => {
    goLive([relocateBoth()])
    mount()

    act(() => dropTargetFor(UI_ROUTE_AC).onDrop({ kind: 'routeMarker', id: UI_MARKER_1 }))

    expect(useEventCardComposeStore.getState().picked).toHaveLength(0)
    // And the pre-M10 optimistic `moveRouteMarker` fallback must NOT have fired either — the
    // marker stays registered at its original route, never silently relocated client-side.
    expect(useGameStore.getState().routeMarkers.find((m) => m.id === UI_MARKER_1)?.routeId).toBe(UI_ROUTE_AC)
  })

  it('BEFORE the "move" branch is chosen: a `routeMarker` payload still falls through to the pre-M10 unconditional accept', () => {
    // H12-shaped: with no M10 session active, `relocateTransportSessionActive()` is false, so
    // `accepts` falls all the way through to `return p.kind === 'routeMarker'` — byte-identical to
    // every milestone before this one, exactly as `RouteMarkers.eventCardTransportGain.test.tsx`'s
    // own "disjoint by kind" case pins for the M9 gain session.
    goLive([relocateBoth()], { withBranchChosen: false })
    mount()

    expect(dropTargetFor(UI_ROUTE_BC).accepts({ kind: 'routeMarker', id: UI_MARKER_1 })).toBe(true)
  })

  it('a drop after the session ended mid-drag moves nothing: the server never agreed to it', () => {
    goLive([relocateBoth()], { withBranchChosen: false })
    mount()

    act(() => dropTargetFor(UI_ROUTE_AB).onDrop({ kind: 'routeMarker', id: UI_MARKER_1 }))

    expect(useGameStore.getState().routeMarkers.find((m) => m.id === UI_MARKER_1)?.routeId).toBe(UI_ROUTE_AC)
  })

  it('a `setupTransport`/`grantedTransport` payload is unaffected — disjoint by kind (H12)', () => {
    goLive([relocateBoth()])
    mount()

    expect(dropTargetFor(UI_ROUTE_AB).accepts({ kind: 'setupTransport', id: 'transport' })).toBe(false)
    expect(dropTargetFor(UI_ROUTE_AB).accepts({ kind: 'grantedTransport', id: 'transport' })).toBe(false)
  })
})

describe('mock mode: byte-identical — zero event-card affordance anywhere', () => {
  it('no highlight even with the (mock-mode-inert) session fixture and an in-flight drag', () => {
    goLive([relocateBoth()])
    useConsoleStore.setState({ activeSeat: null })
    mount()
    act(() => {
      useUiStore.getState().setDrag({ entityId: UI_MARKER_1, kind: 'routeMarker', fromPlanet: null, fromRoute: UI_ROUTE_AC })
    })

    expect(ringColor(ringMeshForRoute(UI_ROUTE_AB))).toBe(SNAP_ANCHOR_COLOR)
  })

  it('the drop target still accepts unconditionally, exactly as before this milestone', () => {
    goLive([relocateBoth()])
    useConsoleStore.setState({ activeSeat: null })
    mount()

    expect(dropTargetFor(UI_ROUTE_AB).accepts({ kind: 'routeMarker', id: UI_MARKER_1 })).toBe(true)
    expect(dropTargetFor(UI_ROUTE_AC).accepts({ kind: 'routeMarker', id: UI_MARKER_1 })).toBe(true)
  })
})

// Only reached if a test above left a stray `mesh` query orphaned — a cheap sanity check that the
// fixture itself renders the expected number of route rings (3 real routes) regardless of markers.
describe('sanity: the fixture renders exactly the three route rings', () => {
  it('three ring meshes, one per connection', () => {
    goLive([relocateBoth()])
    mount()
    const rings = meshes().filter((el) => el.querySelector('ringgeometry') !== null)
    expect(rings).toHaveLength(3)
  })
})

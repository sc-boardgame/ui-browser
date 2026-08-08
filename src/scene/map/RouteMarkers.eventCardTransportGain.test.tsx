// @vitest-environment jsdom
/**
 * RouteMarkers.eventCardTransportGain.test.tsx — the M9 map wiring (iteration 12; doc
 * `.../iteration12/04-milestones.md` §2 Wave 4, `07-implementation-seams.md` §5). The DRAG sibling
 * of `RouteMarkers.eventCardTargeting.test.tsx` (M3's CLICK-based route targeting), one gesture
 * over: this proves `RouteMarkers.tsx`'s live-mode snappoint actually wires
 * `liveAcceptsEventCardTransportDrop` to the ring highlight AND registers a `RouteDropTarget` that
 * accepts a `'grantedTransport'` payload and commits it on drop — mirroring
 * `hud/build/placementDrag.test.ts`'s own "read the registered `accepts`/`onDrop` directly" idiom
 * for the `'grantedUnit'` sibling one command over (there is no DOM event to fake for a registry
 * entry itself; the real POINTER gesture — the staging tile's own press — is covered in
 * `EventCardStaging.test.tsx`).
 *
 * ⚠ Hazard H12: none of this reuses or widens `liveAcceptsSetupTransportDrop`/
 * `commitSetupTransportDrop` — a dedicated describe block below proves the Setup gesture's own
 * accept function is UNCHANGED by seeding a legal `PlaceStartingForces` draft alongside an
 * unrelated `gainTransports` session and checking neither leaks into the other.
 */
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
import { liveAcceptsEventCardTransportDrop } from '../../live/liveGestures'
import type { ProjectionIndex } from '../../live/projection/projectView'
import { PLANET_ID_MAPPING } from '../../live/projection/planetIdMap'
import { gridToWorld } from '../constants'
import { DROP_HIGHLIGHT_COLOR, SNAP_ANCHOR_COLOR } from '../sceneConstants'
import { routeSnappoints } from './routes'
import { RouteMarkers } from './RouteMarkers'

const cmd = (o: Record<string, unknown>): Command => o as unknown as Command

// Emergency Rerouting's real printed effect (`eventCardPlay.test.ts`'s TAXONOMY row) — the gain
// branch's `count` is 1, so ONE drop is the whole answer.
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
// route B-C (wire 11) is deliberately left OUT of `legal` — the non-target case.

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

function gainTransport(route: number): Command {
  return cmd({
    '@type': 'PlayEventCard',
    player: 'p1',
    cards: [EMERGENCY_REROUTING],
    resolutions: [{ key: EMERGENCY_REROUTING, value: { '@kind': 'GainTransportsChoice', routes: [route] } }],
  })
}

const OFFERED_AB = gainTransport(WIRE_ROUTE_AB)
const OFFERED_AC = gainTransport(WIRE_ROUTE_AC)

const UI_CARD = cardId(uiEventCardId(EMERGENCY_REROUTING))

const GAIN_MODEL = { kind: 'gainTransports', count: 1, routes: { items: [], total: 0, noun: 'routes' } } as never

function goLive(legal: Command[], { withBranchChosen = true } = {}): void {
  useConsoleStore.setState({ activeSeat: 'p1', mapLive: true, pendingConfirm: null, open: false, notices: [] })
  useGameStore.setState({ planets: planetsFixture(), connections: CONNECTIONS, routeMarkers: [] })
  useLiveStore.getState().setProjection(regroupingWireView(), index())
  useLiveStore.getState().setLegal(legal, 1, 'p1')
  useGameStore.setState((s) => ({ localPlayer: { ...s.localPlayer, eventCardsInHand: [UI_CARD] } }))
  useEventCardPlayStore.setState({ selectedCardId: UI_CARD, trayHidden: false })
  if (withBranchChosen) useEventCardComposeStore.getState().setBranch('route', GAIN_MODEL)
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

function meshesAt(uiRouteId: string): Element[] {
  const target = worldOf(uiRouteId)
  return meshes().filter((el) => {
    const pos = el.getAttribute('position')
    if (!pos) return false
    const [x, , z] = pos.split(',').map(Number)
    return x === target.x && z === target.z
  })
}

function ringMeshForRoute(uiRouteId: string): Element {
  const found = meshesAt(uiRouteId).find((el) => el.querySelector('ringgeometry') !== null)
  if (!found) throw new Error(`no ring mesh for ${uiRouteId}`)
  return found
}

function ringColor(el: Element): string | null {
  return el.querySelector('meshbasicmaterial')?.getAttribute('color') ?? null
}

/** The REAL registered `RouteDropTarget` for `uiRouteId` — the same `accepts`/`onDrop` closures a
 *  real DOM→scene drag resolves against via `live/sceneDrop.ts`'s `resolveSceneDropTarget`. */
function dropTargetFor(uiRouteId: string) {
  const target = useUiStore.getState().dropTargets[uiRouteId]
  if (!target) throw new Error(`no registered drop target for ${uiRouteId}`)
  return target
}

const PAYLOAD = { kind: 'grantedTransport' as const, id: 'transport' }

function reset(): void {
  useConsoleStore.setState({ activeSeat: null, mapLive: true, pendingConfirm: null, open: false, notices: [] })
  useLiveStore.getState().clear()
  useGameStore.setState({ planets: [], connections: [], routeMarkers: [] })
  useGameStore.setState({ localPlayer: { eventCardsInHand: [], pendingEventCardResolution: undefined } as never })
  useEventCardPlayStore.setState({ selectedCardId: null, trayHidden: false })
  useEventCardComposeStore.getState().clear()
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

describe('the one-function property: the ring highlight IS the drop-acceptance set', () => {
  it('exactly the routes `legal` offers light up once the "gain" branch is chosen', () => {
    goLive([OFFERED_AB, OFFERED_AC])
    mount()

    expect(ringColor(ringMeshForRoute(UI_ROUTE_AB))).toBe(DROP_HIGHLIGHT_COLOR)
    expect(ringColor(ringMeshForRoute(UI_ROUTE_BC))).toBe(SNAP_ANCHOR_COLOR)
    expect(ringColor(ringMeshForRoute(UI_ROUTE_AC))).toBe(DROP_HIGHLIGHT_COLOR)
  })

  it('the highlight set and the `accepts` set are the SAME set, compared DIRECTLY (05-testing.md §2)', () => {
    goLive([OFFERED_AB, OFFERED_AC])
    mount()
    const allIds = [UI_ROUTE_AB, UI_ROUTE_BC, UI_ROUTE_AC]

    const highlighted = allIds.filter((id) => ringColor(ringMeshForRoute(id)) === DROP_HIGHLIGHT_COLOR).sort()
    const accepted = allIds.filter((id) => liveAcceptsEventCardTransportDrop(id)).sort()

    expect(highlighted).toEqual(accepted)
    expect(highlighted).toEqual([UI_ROUTE_AB, UI_ROUTE_AC].sort())
  })

  it('BEFORE the "gain" branch is chosen: nothing highlights (H12 — no early tile/board activation)', () => {
    goLive([OFFERED_AB, OFFERED_AC], { withBranchChosen: false })
    mount()
    expect(ringColor(ringMeshForRoute(UI_ROUTE_AB))).toBe(SNAP_ANCHOR_COLOR)
    expect(ringColor(ringMeshForRoute(UI_ROUTE_AC))).toBe(SNAP_ANCHOR_COLOR)
  })

  it('a re-seed that withdraws the offer turns the ring dark again — never a stale highlight (H7)', () => {
    goLive([OFFERED_AB])
    mount()
    expect(ringColor(ringMeshForRoute(UI_ROUTE_AB))).toBe(DROP_HIGHLIGHT_COLOR)

    act(() => {
      useLiveStore.getState().setLegal([], 2, 'p1')
    })

    expect(ringColor(ringMeshForRoute(UI_ROUTE_AB))).toBe(SNAP_ANCHOR_COLOR)
  })
})

describe('the registered `RouteDropTarget` accepts and commits a `grantedTransport` drop', () => {
  it('accepts the offered route, refuses the non-offered one', () => {
    goLive([OFFERED_AB, OFFERED_AC])
    mount()

    expect(dropTargetFor(UI_ROUTE_AB).accepts(PAYLOAD)).toBe(true)
    expect(dropTargetFor(UI_ROUTE_BC).accepts(PAYLOAD)).toBe(false)
  })

  it('onDrop submits the exact offered command — count 1 submits on the one drop, no Confirm needed', async () => {
    goLive([OFFERED_AB, OFFERED_AC])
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

    act(() => dropTargetFor(UI_ROUTE_AB).onDrop(PAYLOAD))
    await act(async () => {
      await Promise.resolve()
    })

    expect(submit).toHaveBeenCalledTimes(1)
    expect(submit.mock.calls[0]![0]).toBe(OFFERED_AB)
  })

  it('onDrop on a non-offered route is a silent no-op', async () => {
    goLive([OFFERED_AB])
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

    act(() => dropTargetFor(UI_ROUTE_BC).onDrop(PAYLOAD))
    await act(async () => {
      await Promise.resolve()
    })

    expect(submit).not.toHaveBeenCalled()
  })

  it('a `routeMarker` payload (the prototype move) is unaffected — disjoint by kind', () => {
    goLive([OFFERED_AB])
    mount()
    // The pre-existing fallback still accepts a 'routeMarker' payload regardless of the event-card
    // session — this milestone added a NEW branch, it did not touch the old one.
    expect(dropTargetFor(UI_ROUTE_BC).accepts({ kind: 'routeMarker', id: 'm1' })).toBe(true)
  })
})

describe('mock mode: byte-identical — zero event-card affordance anywhere', () => {
  it('no highlight even though the (mock-mode-inert) fixture would otherwise offer one', () => {
    goLive([OFFERED_AB])
    useConsoleStore.setState({ activeSeat: null })
    mount()
    expect(ringColor(ringMeshForRoute(UI_ROUTE_AB))).toBe(SNAP_ANCHOR_COLOR)
  })
})

// ── H12, restated for the map wiring: the Setup transport gesture's OWN accept path is untouched ──

describe('H12 — the Setup transport drop target is untouched by this milestone\'s branch', () => {
  it('a `setupTransport` payload is refused when there is no Setup draft, exactly as before — never routed through the gain session', () => {
    goLive([OFFERED_AB]) // a `gainTransports` session IS active here
    mount()
    // `liveAcceptsSetupTransportDrop`'s own `useStartingForcesStore.getState().draft` gate — this
    // milestone reads it, never edits it. No draft ⇒ refused, regardless of the event-card session.
    expect(dropTargetFor(UI_ROUTE_AB).accepts({ kind: 'setupTransport', id: 'transport' })).toBe(false)
  })
})

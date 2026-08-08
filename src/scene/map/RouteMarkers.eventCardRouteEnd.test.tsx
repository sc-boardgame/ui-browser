// @vitest-environment jsdom
/**
 * RouteMarkers.eventCardRouteEnd — **Navigation Error** on the board (iteration 12, M11; doc
 * `.../iteration12/04-milestones.md` §2 Wave 5 / §2.6's M11 row: *"pick one z-axis end, then
 * another, Confirm"*).
 *
 * The FIFTH highlight/accept branch on this file's snappoints, and the first one that lives on the
 * Z-AXIS snaps rather than the normal route midpoints. A z-axis route renders TWO snappoints
 * (`zaxis-<planet>-<direction>`, one per end), which is exactly what lets a "swap two route ends"
 * resolution be pointed at directly — there is no separate major/minor mode to enter, because the
 * ends are already separate things on screen.
 *
 * Two mounts, deliberately (see `mount`/`mountMap` below for the full reason): the acceptance
 * criterion is asserted against the WHOLE surface — `<RouteMarkers>` for the picks plus
 * `<CommandsArea>`/`<EventCardTray>` for the shipped `ConfirmComposeRow` that submits them, so
 * "click an end, click another, Confirm submits" runs end to end through real DOM events — while
 * the highlight/acceptance/propagation cases mount the map alone, exactly as
 * `RouteMarkers.eventCardTargeting.test.tsx` (M3) does. Every press dispatches a REAL
 * `pointerdown` before its `click` (05-testing.md §1, hazard H1) — there is no `.click()`-only
 * gesture anywhere in this file.
 *
 * `ringMeshForSnap`/`hitMeshForSnap` mirror `RouteMarkers.eventCardTargeting.test.tsx`'s own
 * helpers: the two co-located meshes are told apart by their child geometry tag, never by DOM
 * order.
 */
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import type { Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type {
  Command,
  EventCardDefJson,
  EventCardResolution,
  PlayerView as WirePlayerView,
  SubmitResult,
} from 'sc-console/core'
import { planetId, cardId, type PlanetId, type PlanetState } from '../../engine/types'
import { useConsoleStore } from '../../console/consoleStore'
import { useGameStore } from '../../state/gameStore'
import { useLiveStore } from '../../live/liveStore'
import { setLiveSession } from '../../live/sessionRegistry'
import { uiEventCardId } from '../../live/projection/projectCatalog'
import { LABEL_CONFIRM_COMPOSE } from '../../live/eventCardPlay'
import { useEventCardPlayStore } from '../../live/hud/eventCardPlayStore'
import { useEventCardComposeStore } from '../../live/hud/eventCardComposeStore'
import { CommandsArea } from '../../live/hud/CommandsArea'
import { isEventCardSelectionSurface } from '../../live/hud/eventCardSurfaces'
import { EventCardTray } from '../../hud/event/EventCardTray'
import { PopLayerProvider } from '../../hud/common/PopLayer'
import { liveAcceptsEventCardRouteEndClick } from '../../live/liveGestures'
import type { ProjectionIndex } from '../../live/projection/projectView'
import { DROP_HIGHLIGHT_COLOR, SNAP_ANCHOR_COLOR } from '../sceneConstants'
import { zAxisSnappoints } from './routes'
import { RouteMarkers } from './RouteMarkers'

const cmd = (o: Record<string, unknown>): Command => o as unknown as Command
const res = (o: Record<string, unknown>): EventCardResolution => o as unknown as EventCardResolution

/** Navigation Error — `SwapsZAxisRouteEndpoints`, stage I, 2 printed copies. */
const CARD = 13
const UI = cardId(uiEventCardId(CARD))
const DEF = {
  id: CARD,
  printedName: 'Navigation Error',
  kind: 'NORMAL',
  stage: 'I',
  keepInPlayArea: false,
  cardText: '',
  abilities: [],
  strategy: false,
  effects: [{ kind: 'SwapsZAxisRouteEndpoints' }],
} as unknown as EventCardDefJson

const R1 = 1
const R2 = 2

// Three planets, no normal connections — every snappoint in this fixture is a z-axis END, which is
// what this milestone targets. `char` deliberately carries one MAJOR end (route 1) and one MINOR
// end (route 2): a fixture where one planet means one route cannot catch an end mixed up with its
// partner.
const CHAR = planetId('char')
const TORUS = planetId('torus')
const VYCTORV = planetId('vyctorv')

const SNAP_R1_MAJOR = `zaxis-${CHAR}-U`
const SNAP_R1_MINOR = `zaxis-${TORUS}-D`
const SNAP_R2_MAJOR = `zaxis-${VYCTORV}-L`
const SNAP_R2_MINOR = `zaxis-${CHAR}-R`
const ALL_SNAPS = [SNAP_R1_MAJOR, SNAP_R1_MINOR, SNAP_R2_MAJOR, SNAP_R2_MINOR]

function planetsFixture(): PlanetState[] {
  const areas = (prefix: string) => [
    { id: `${prefix}-area-0`, index: 0, capacity: 2, unitCategory: 'all' as const },
  ]
  return [
    {
      id: CHAR,
      pos: { x: 0, z: 0 },
      directions: ['U', 'R'],
      orderSlots: [],
      unitGroups: [],
      bases: [],
      areaCount: 1,
      areas: areas('c'),
      zAxisRouteMarkers: [
        { direction: 'U' as const, colorName: 'red' },
        { direction: 'R' as const, colorName: 'blue' },
      ],
    },
    {
      id: TORUS,
      pos: { x: 2, z: 0 },
      directions: ['D'],
      orderSlots: [],
      unitGroups: [],
      bases: [],
      areaCount: 1,
      areas: areas('t'),
      zAxisRouteMarkers: [{ direction: 'D' as const, colorName: 'red' }],
    },
    {
      id: VYCTORV,
      pos: { x: 0, z: 2 },
      directions: ['L'],
      orderSlots: [],
      unitGroups: [],
      bases: [],
      areaCount: 1,
      areas: areas('v'),
      zAxisRouteMarkers: [{ direction: 'L' as const, colorName: 'blue' }],
    },
  ] as unknown as PlanetState[]
}

/** The exact snap geometry `RouteMarkers.tsx` itself computes — never hand-guessed. */
const SNAPS = zAxisSnappoints(
  planetsFixture().map((p) => ({
    id: p.id as string,
    pos: p.pos,
    rotationY: p.rotationY,
    zAxisRouteMarkers: p.zAxisRouteMarkers,
  })),
)

const CONNECTIONS: [PlanetId, PlanetId][] = []

/** `uiRouteByRouteId` carries the MAJOR end's snap id ONLY — `galaxyLayout.ts`'s own contract. */
const UI_ROUTE_BY_ROUTE_ID = new Map<number, string>([
  [R1, SNAP_R1_MAJOR],
  [R2, SNAP_R2_MAJOR],
])

function index(): ProjectionIndex {
  return {
    unitsByGroup: new Map(),
    uiRouteByRouteId: UI_ROUTE_BY_ROUTE_ID,
    routeIdByUiRoute: new Map([...UI_ROUTE_BY_ROUTE_ID].map(([id, ui]) => [ui, id])),
    planetIdMap: { toUi: (id: string) => id, toEngine: (id: string) => id, engineIds: [], uiIds: [] },
    layout: {
      planets: new Map(),
      connections: [],
      routeIdByUiRoute: new Map(),
      uiRouteByRouteId: new Map(),
      zAxisRoutes: [
        { id: R1, ends: [{ uiPlanetId: CHAR as string, direction: 'U' }, { uiPlanetId: TORUS as string, direction: 'D' }] },
        { id: R2, ends: [{ uiPlanetId: VYCTORV as string, direction: 'L' }, { uiPlanetId: CHAR as string, direction: 'R' }] },
      ],
      diagnostics: [],
    },
    resourceCardIdByUiId: new Map(),
    baseIdByUiBase: new Map(),
    transportIdByUiMarker: new Map(),
  } as unknown as ProjectionIndex
}

function regroupingWireView(): WirePlayerView {
  return {
    player: 'p1',
    state: {
      flow: {
        stack: [{ '@kind': 'RegroupingFrame', step: 'PLAY_EVENT_CARDS', owesDiscard: [], pendingStrategyChoices: [] }],
      },
      players: [],
      routes: [],
      planets: [],
      eventCards: [],
    },
  } as unknown as WirePlayerView
}

function catalog() {
  return {
    units: {},
    cards: { [UI]: { id: UI, name: 'Navigation Error' } },
    cardBackArt: '',
    planetsMeta: {},
    resourceHeaders: { crystal: '', gas: '' },
    buildTracks: { terran: [], protoss: [], zerg: [] },
    raceBuildCosts: {},
    buildings: {},
    modules: {},
  } as unknown as ReturnType<typeof useGameStore.getState>['catalog']
}

const swap = (routeA: number, routeAMajorEnd: boolean, routeB: number, routeBMajorEnd: boolean) =>
  res({ '@kind': 'SwapZAxisRouteEndpointsChoice', routeA, routeAMajorEnd, routeB, routeBMajorEnd })

function play(resolution: EventCardResolution): Command {
  return cmd({
    '@type': 'PlayEventCard',
    player: 'p1',
    cards: [CARD],
    resolutions: [{ key: CARD, value: resolution }],
  })
}

/** `LegalCommandGenerator.swapZAxisRouteEndpointsChoices`' own shape: every ORDERED pair of
 *  distinct z-axis routes × all four major/minor combinations. */
const LEGAL: Command[] = [
  swap(R1, true, R2, true),
  swap(R1, true, R2, false),
  swap(R1, false, R2, true),
  swap(R1, false, R2, false),
  swap(R2, true, R1, true),
  swap(R2, true, R1, false),
  swap(R2, false, R1, true),
  swap(R2, false, R1, false),
].map(play)

let container: HTMLDivElement
let root: Root | null = null
let submit: ReturnType<typeof vi.fn>

function goLive(legal: readonly Command[] = LEGAL): void {
  useConsoleStore.setState({ activeSeat: 'p1', mapLive: true, pendingConfirm: null, open: false, notices: [] })
  useGameStore.setState({ planets: planetsFixture(), connections: CONNECTIONS, routeMarkers: [], catalog: catalog() })
  useLiveStore.getState().setProjection(regroupingWireView(), index())
  useLiveStore.getState().setLegal([...legal], 1, 'p1')
  useGameStore.setState((s) => ({ localPlayer: { ...s.localPlayer, eventCardsInHand: [UI] } }))
  useEventCardPlayStore.setState({ selectedCardId: UI, trayHidden: false })
}

/**
 * The FULL surface — map + tray + Commands bar — for the end-to-end "pick, pick, Confirm" cases and
 * for the lifetime/H1 ones, which need `EventCardTray`'s own effects and `ConfirmComposeRow`.
 */
function mount(): void {
  act(() => {
    root = createRoot(container)
    root.render(
      <PopLayerProvider>
        <RouteMarkers />
        <EventCardTray />
        <CommandsArea />
      </PopLayerProvider>,
    )
  })
}

/**
 * The MAP alone — `RouteMarkers.eventCardTargeting.test.tsx`'s own shape (M3), used for every
 * highlight/acceptance/propagation case below.
 *
 * Why it matters here and not for a press on a TARGET end: a target press stops propagation on
 * `pointerdown`, so `EventCardTray`'s shipped click-away never sees it. A press on a NON-target
 * one deliberately does not (hazard H4's third case — no other gesture on that snap may be
 * disturbed), so with the tray co-mounted the tray's own click-away fires and clears the selection.
 * That is the app's pre-existing behaviour for any non-surface `pointerdown`, shared with M2/M3/M4
 * and untouched by this milestone; mounting the map alone keeps these cases about the MAP.
 */
function mountMap(): void {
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

function worldOf(uiSnapId: string): { x: number; z: number } {
  const snap = SNAPS.find((s) => s.id === uiSnapId)
  if (!snap) throw new Error(`no snap fixture for ${uiSnapId}`)
  return snap.world
}

function meshesAt(uiSnapId: string): Element[] {
  const target = worldOf(uiSnapId)
  return [...container.querySelectorAll('mesh')].filter((el) => {
    const pos = el.getAttribute('position')
    if (!pos) return false
    const [x, , z] = pos.split(',').map(Number)
    return x === target.x && z === target.z
  })
}

function ringMeshForSnap(uiSnapId: string): Element {
  const found = meshesAt(uiSnapId).find((el) => el.querySelector('ringgeometry') !== null)
  if (!found) throw new Error(`no ring mesh for ${uiSnapId}`)
  return found
}

function hitMeshForSnap(uiSnapId: string): Element {
  const found = meshesAt(uiSnapId).find((el) => el.querySelector('circlegeometry') !== null)
  if (!found) throw new Error(`no hit mesh for ${uiSnapId}`)
  return found
}

function ringColor(uiSnapId: string): string | null {
  return ringMeshForSnap(uiSnapId).querySelector('meshbasicmaterial')?.getAttribute('color') ?? null
}

function highlighted(): string[] {
  return ALL_SNAPS.filter((id) => ringColor(id) === DROP_HIGHLIGHT_COLOR).sort()
}

/** A REAL press on a scene mesh: `pointerdown` first, then `click`. Never `.click()` alone. */
function pressSnap(uiSnapId: string): void {
  const mesh = hitMeshForSnap(uiSnapId)
  act(() => {
    mesh.dispatchEvent(new MouseEvent('pointerdown', { bubbles: true, button: 0 }))
  })
  act(() => {
    mesh.dispatchEvent(new MouseEvent('click', { bubbles: true }))
  })
}

/** A REAL press on a DOM row: `pointerdown` (what the tray's click-away listens for), then `click`. */
function pressRow(el: HTMLElement): void {
  act(() => {
    el.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true }))
  })
  act(() => {
    el.click()
  })
}

function confirmRow(): HTMLButtonElement | undefined {
  return [...container.querySelectorAll<HTMLButtonElement>('.live-commands__row')].find((b) =>
    (b.textContent ?? '').startsWith(LABEL_CONFIRM_COMPOSE),
  )
}

function reset(): void {
  useConsoleStore.setState({ activeSeat: null, mapLive: true, pendingConfirm: null, open: false, notices: [] })
  useLiveStore.getState().clear()
  useGameStore.setState({ planets: [], connections: [], routeMarkers: [] })
  useEventCardPlayStore.setState({ selectedCardId: null, trayHidden: false })
  useEventCardComposeStore.getState().clear()
  setLiveSession(null)
}

beforeEach(() => {
  container = document.createElement('div')
  document.body.appendChild(container)
  reset()
  submit = vi.fn(async (_c: unknown) => ({ ok: true, events: [] }) as unknown as SubmitResult)
  setLiveSession({
    submit,
    catalog: {
      eventCardDef: (id: number) => (id === CARD ? DEF : undefined),
      eventCardName: () => 'Navigation Error',
      planetName: (id: string) => id,
      resourceDef: () => undefined,
      buildingDef: () => undefined,
    },
  } as never)
})

afterEach(() => {
  unmount()
  container.remove()
  reset()
})

// ── the acceptance criterion, end to end ──────────────────────────────────────────────────────

describe('pick one z-axis end, then another, then Confirm (04-milestones.md §2.6, M11)', () => {
  it('two real map clicks and one real Confirm press submit ONE composed command', async () => {
    goLive()
    mount()

    pressSnap(SNAP_R1_MAJOR)
    expect(useEventCardComposeStore.getState().picked).toHaveLength(1)
    // Not submitted yet: a swap needs BOTH ends, so no single click can be the whole answer.
    expect(submit).not.toHaveBeenCalled()

    pressSnap(SNAP_R2_MINOR)
    expect(useEventCardComposeStore.getState().picked).toHaveLength(2)
    expect(submit).not.toHaveBeenCalled()

    const button = confirmRow()
    expect(button).toBeDefined()
    expect(button!.disabled).toBe(false)
    await act(async () => {
      pressRow(button!)
      await Promise.resolve()
    })

    expect(submit).toHaveBeenCalledTimes(1)
    const sent = submit.mock.calls[0]![0] as unknown as {
      '@type': string
      resolutions: { key: number; value: EventCardResolution }[]
    }
    expect(sent['@type']).toBe('PlayEventCard')
    expect(sent.resolutions).toHaveLength(1)
    // The candidate's OWN slot order, not the click order — the pick is an unordered pair.
    expect(sent.resolutions[0]!.value).toEqual({
      '@kind': 'SwapZAxisRouteEndpointsChoice',
      routeA: R1,
      routeAMajorEnd: true,
      routeB: R2,
      routeBMajorEnd: false,
    })
  })

  it('the submitted command keeps every field but `resolutions` `toBe`-identical to a `legal` carrier', async () => {
    goLive()
    mount()
    pressSnap(SNAP_R1_MINOR)
    pressSnap(SNAP_R2_MAJOR)
    await act(async () => {
      pressRow(confirmRow()!)
      await Promise.resolve()
    })

    const sent = submit.mock.calls[0]![0] as unknown as Record<string, unknown>
    // The carrier is whichever `legal` element the plan took; every one of them agrees on every
    // field but `resolutions`, so identity against ANY of them is the real assertion.
    const carrier = LEGAL[0] as unknown as Record<string, unknown>
    expect(Object.keys(sent).sort()).toEqual(Object.keys(carrier).sort())
    for (const key of Object.keys(carrier)) {
      if (key === 'resolutions') continue
      expect(sent[key], key).toBe(carrier[key])
    }
  })

  it('clicking the two ends in the OTHER order submits the identical resolution', async () => {
    goLive()
    mount()
    pressSnap(SNAP_R2_MINOR)
    pressSnap(SNAP_R1_MAJOR)
    await act(async () => {
      pressRow(confirmRow()!)
      await Promise.resolve()
    })
    const sent = submit.mock.calls[0]![0] as unknown as { resolutions: { value: EventCardResolution }[] }
    expect(sent.resolutions[0]!.value).toEqual({
      '@kind': 'SwapZAxisRouteEndpointsChoice',
      routeA: R1,
      routeAMajorEnd: true,
      routeB: R2,
      routeBMajorEnd: false,
    })
  })
})

// ── the one-function property, on screen ──────────────────────────────────────────────────────

describe('the ring highlight IS the click-acceptance set, at every step of the pick', () => {
  it('compared DIRECTLY, before the first pick, after it, and after the second', () => {
    goLive()
    mountMap()
    const accepted = () => ALL_SNAPS.filter((id) => liveAcceptsEventCardRouteEndClick(id)).sort()

    expect(highlighted()).toEqual(accepted())
    expect(highlighted()).toEqual([...ALL_SNAPS].sort())

    pressSnap(SNAP_R1_MAJOR)
    expect(highlighted()).toEqual(accepted())
    // The first pick's own route-mate goes dark — the two ends must be on DIFFERENT routes, and no
    // offered candidate ever names one route twice.
    expect(highlighted()).toEqual([SNAP_R1_MAJOR, SNAP_R2_MAJOR, SNAP_R2_MINOR].sort())

    pressSnap(SNAP_R2_MAJOR)
    expect(highlighted()).toEqual(accepted())
    expect(highlighted()).toEqual([SNAP_R1_MAJOR, SNAP_R2_MAJOR].sort())
  })

  it('clicking the same end twice un-picks it and restores the full highlight — a misclick is recoverable', () => {
    goLive()
    mountMap()
    pressSnap(SNAP_R1_MAJOR)
    expect(useEventCardComposeStore.getState().picked).toHaveLength(1)
    pressSnap(SNAP_R1_MAJOR)
    expect(useEventCardComposeStore.getState().picked).toHaveLength(0)
    expect(highlighted()).toEqual([...ALL_SNAPS].sort())
  })

  it('clicking the SAME ROUTE’s other end after the first pick changes nothing at all', () => {
    goLive()
    mountMap()
    pressSnap(SNAP_R1_MAJOR)
    pressSnap(SNAP_R1_MINOR)
    // Refused, not silently accepted and not silently swapped: the first pick survives intact,
    // nothing is submitted, and the highlight is unchanged.
    expect(useEventCardComposeStore.getState().picked).toEqual([{ kind: 'routeEnd', route: R1, majorEnd: true }])
    expect(submit).not.toHaveBeenCalled()
    expect(highlighted()).toEqual([SNAP_R1_MAJOR, SNAP_R2_MAJOR, SNAP_R2_MINOR].sort())
    // …and the map itself never clears the tray's selection out from under the player.
    expect(useEventCardPlayStore.getState().selectedCardId).toBe(UI)
  })

  it('withdrawing the offer (a re-seed) turns every ring dark in the same frame (H7)', () => {
    goLive()
    mountMap()
    expect(highlighted()).toHaveLength(4)
    act(() => {
      useLiveStore.getState().setLegal([], 2, 'p1')
    })
    expect(highlighted()).toEqual([])
  })

  it('a narrower `legal` lights up only the ends that `legal` actually offers', () => {
    goLive([play(swap(R1, false, R2, true))])
    mountMap()
    expect(highlighted()).toEqual([SNAP_R1_MINOR, SNAP_R2_MAJOR].sort())
  })
})

// ── lifetime, propagation, and mock mode ──────────────────────────────────────────────────────

describe('the in-progress pick does not survive a selection change (H7)', () => {
  it('clearing the tray selection drops `picked` and darkens the board', () => {
    goLive()
    mount()
    pressSnap(SNAP_R1_MAJOR)
    expect(useEventCardComposeStore.getState().picked).toHaveLength(1)

    act(() => {
      useEventCardPlayStore.getState().clearSelection()
    })

    expect(useEventCardComposeStore.getState().picked).toHaveLength(0)
    expect(highlighted()).toEqual([])
  })
})

describe('hazard H4/H-N1 — this click must not also arm an ancestor gesture', () => {
  it('onClick stops propagation on a target end', () => {
    goLive()
    mountMap()
    const mesh = hitMeshForSnap(SNAP_R1_MAJOR)
    const ev = new MouseEvent('click', { bubbles: true })
    const stopSpy = vi.spyOn(ev, 'stopPropagation')
    act(() => {
      mesh.dispatchEvent(ev)
    })
    expect(stopSpy).toHaveBeenCalled()
  })

  it('onPointerDown ALSO stops propagation on a target end', () => {
    goLive()
    mountMap()
    const mesh = hitMeshForSnap(SNAP_R1_MAJOR)
    const ev = new MouseEvent('pointerdown', { bubbles: true, button: 0 })
    const stopSpy = vi.spyOn(ev, 'stopPropagation')
    act(() => {
      mesh.dispatchEvent(ev)
    })
    expect(stopSpy).toHaveBeenCalled()
  })

  it('a NON-target end does NOT stop propagation — no other gesture on that snap is disturbed', () => {
    goLive()
    mountMap()
    pressSnap(SNAP_R1_MAJOR) // narrows the set: R1's minor end is now a non-target
    const mesh = hitMeshForSnap(SNAP_R1_MINOR)
    const ev = new MouseEvent('pointerdown', { bubbles: true, button: 0 })
    const stopSpy = vi.spyOn(ev, 'stopPropagation')
    act(() => {
      mesh.dispatchEvent(ev)
    })
    expect(stopSpy).not.toHaveBeenCalled()
  })
})

describe('hazard H1 — the Confirm row survives its own `pointerdown`', () => {
  it('the row is inside a marked event-card surface, so the tray’s click-away leaves it alone', () => {
    goLive()
    mount()
    pressSnap(SNAP_R1_MAJOR)
    pressSnap(SNAP_R2_MINOR)
    const button = confirmRow()!
    // Verified rather than assumed (M10b's own finding): rows inside `CommandsArea`'s
    // `.live-commands` bar INHERIT `data-event-card-surface` through `closest()`.
    expect(isEventCardSelectionSurface(button)).toBe(true)

    act(() => {
      button.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true }))
    })
    // Still there, still enabled — the picks and the selection both survived the press.
    expect(confirmRow()).toBeDefined()
    expect(confirmRow()!.disabled).toBe(false)
    expect(useEventCardComposeStore.getState().picked).toHaveLength(2)
  })
})

describe('mock mode: byte-identical — zero event-card affordance on any z-axis end', () => {
  it('no highlight, and a click picks nothing', () => {
    goLive()
    useConsoleStore.setState({ activeSeat: null }) // mock mode: no live seat
    mountMap()
    for (const id of ALL_SNAPS) expect(ringColor(id)).toBe(SNAP_ANCHOR_COLOR)
    pressSnap(SNAP_R1_MAJOR)
    expect(useEventCardComposeStore.getState().picked).toHaveLength(0)
    expect(submit).not.toHaveBeenCalled()
  })
})

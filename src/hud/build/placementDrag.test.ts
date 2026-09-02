import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type {
  Command,
  PlayerView as WirePlayerView,
  ResourceCardId,
  SubmitResult,
  UnitId,
} from 'sc-console/core'
import { useConsoleStore } from '../../console/consoleStore'
import { setLiveCameraController } from '../../live/cameraRegistry'
import { useBuildDragStore } from '../../live/buildDragStore'
import { useLiveToastStore } from '../../live/hud/liveToasts'
import { useLiveStore } from '../../live/liveStore'
import { setLiveSession } from '../../live/sessionRegistry'
import type { ProjectionIndex } from '../../live/projection/projectView'
import { PLANET_ID_MAPPING } from '../../live/projection/planetIdMap'
import { useGameStore } from '../../state/gameStore'
import { planetId, unitDefId } from '../../engine/types'
import type { BuildingTrack, ResourceCardState } from '../../engine/types'
import { useBuildStagingStore } from '../../state/buildStagingStore'
import { getPlacementGround, setPlacementGround, usePlacementStore } from '../../state/placementStore'
import { useUiStore } from '../../state/uiStore'
import type { DropTarget } from '../../state/uiStore'
import { useBuildStore } from './buildStore'
import type { PlacedItem } from './buildComposition'
import { setStagingDropElement } from './stagingDropTarget'
import { DRAG_THRESHOLD_PX, isClickNotDrag, releasePlacementDrag, trackPlacementGround } from './placementDrag'
import { EMPTY_PAYMENT, paymentOf } from 'sc-console/core'

// ── the pure half ────────────────────────────────────────────────────────────────────────────

describe('isClickNotDrag (doc 04 §3 — the click-vs-drag threshold)', () => {
  it('a zero-travel release is a click', () => {
    expect(isClickNotDrag(0, 0)).toBe(true)
  })

  it('is symmetric in sign and axis', () => {
    for (const [dx, dy] of [
      [3, 0],
      [-3, 0],
      [0, 3],
      [0, -3],
    ] as const) {
      expect(isClickNotDrag(dx, dy)).toBe(true)
    }
  })

  it('the threshold itself still counts as a click (inclusive boundary)', () => {
    expect(isClickNotDrag(DRAG_THRESHOLD_PX, 0)).toBe(true)
    expect(isClickNotDrag(0, DRAG_THRESHOLD_PX)).toBe(true)
    expect(isClickNotDrag(-DRAG_THRESHOLD_PX, 0)).toBe(true)
  })

  it('one pixel past the threshold, on either axis, is a drag', () => {
    expect(isClickNotDrag(DRAG_THRESHOLD_PX + 1, 0)).toBe(false)
    expect(isClickNotDrag(0, DRAG_THRESHOLD_PX + 1)).toBe(false)
  })

  it('measures EUCLIDEAN travel, not per-axis (diagonal slip past the radius is a drag)', () => {
    // 3,3 => 4.24 > 4: neither axis alone exceeds the threshold, but the travel does.
    expect(isClickNotDrag(3, 3)).toBe(false)
    // 2,2 => 2.83 <= 4: still a click.
    expect(isClickNotDrag(2, 2)).toBe(true)
  })
})

describe('trackPlacementGround', () => {
  beforeEach(() => {
    setLiveCameraController(null)
    setPlacementGround(null)
    usePlacementStore.setState({ drag: null, pending: [] })
  })

  it('writes the camera controller\'s ground hit into the module ref', () => {
    setLiveCameraController({ groundHitFromClient: (x, y) => ({ x, z: y }) })
    trackPlacementGround(7, 11)
    expect(getPlacementGround()).toEqual({ x: 7, z: 11 })
  })

  it('writes null when no camera is mounted, or when the pointer is off-map', () => {
    setPlacementGround({ x: 1, z: 1 })
    trackPlacementGround(10, 20) // no controller registered
    expect(getPlacementGround()).toBeNull()

    setLiveCameraController({ groundHitFromClient: () => null })
    setPlacementGround({ x: 1, z: 1 })
    trackPlacementGround(10, 20)
    expect(getPlacementGround()).toBeNull()
  })

  it('never touches store state — it is a per-pointermove write (placementStore\'s header)', () => {
    setLiveCameraController({ groundHitFromClient: (x, y) => ({ x, z: y }) })
    const before = usePlacementStore.getState()
    trackPlacementGround(1, 2)
    expect(usePlacementStore.getState()).toBe(before)
  })
})

// ── the release sequence (doc 04 §5.3) ───────────────────────────────────────────────────────
//
// No DOM, no components: every collaborator is a real module whose state the test sets directly.
// This is the one place the cart rollback is provable, and it is the half most likely to be wrong.

const u = (type: string, index: number): UnitId => ({ owner: 'p1', type, index })
const cmd = (o: Record<string, unknown>): Command => o as unknown as Command

function index(): ProjectionIndex {
  return {
    unitsByGroup: new Map<string, UnitId[]>([['ug-tarsonis-a0-p1', [u('marine', 0)]]]),
    uiRouteByRouteId: new Map(),
    routeIdByUiRoute: new Map(),
    planetIdMap: PLANET_ID_MAPPING,
    layout: {} as ProjectionIndex['layout'],
    resourceCardIdByUiId: new Map<string, ResourceCardId>([
      ['res-tarsonis-1', AREA_CARD],
      ['res-tarsonis-2', AREA_CARD_2],
    ]),
    baseIdByUiBase: new Map(),
    transportIdByUiMarker: new Map(),
  }
}

function wireViewWithBuildFrame(planet: string): WirePlayerView {
  return {
    state: {
      flow: {
        stack: [
          {
            '@kind': 'BuildFrame',
            step: 'UNITS',
            order: { owner: 'p1', type: 'BUILD', special: false, index: 0 },
            planet,
            unitsBuilt: 0,
            baseBuilt: false,
            buildingPurchased: false,
            modulePurchased: false,
          },
        ],
      },
    },
  } as unknown as WirePlayerView
}

const AREA_CARD: ResourceCardId = { '@kind': 'AreaResourceCardId', planet: 'tarsonis', areaIndex: 0 }
const AREA_CARD_2: ResourceCardId = { '@kind': 'AreaResourceCardId', planet: 'tarsonis', areaIndex: 1 }

const parked: PlacedItem = { id: 'placed-1', kind: 'unit', unitDefId: 'marine', x: 0.3, y: 0.7 }

/** Marine costs 2 crystal — seeded into `gameStore.catalog.buildTracks` so `releasePlacementDrag`'s
 *  `costOfUnit` (which flattens every race's tracks) resolves a real cost, exactly as it would from
 *  a live-projected catalog (Iteration 4 live-defect fix, `live/buildPayment.ts`'s header). */
const MARINE_TRACKS: BuildingTrack[] = [
  {
    track: 'FIRST',
    buildingName: 'Barracks',
    units: [{ unitDefId: unitDefId('marine'), name: 'Marine', cost: { crystal: 2, gas: 0 }, level: 1 }],
  },
]

/** `res-tarsonis-1`/`res-tarsonis-2` as crystal cards — `stagedToPaymentWire` needs the TYPE
 *  (`gameStore.localPlayer.resourceCards`), not just the wire mapping the `index()` below carries. */
const CRYSTAL_CARDS: ResourceCardState[] = [
  { id: 'res-tarsonis-1', planetId: planetId('tarsonis'), areaIndex: 0, type: 'crystal', value: 0, art: '', workersPlaced: 0 },
  { id: 'res-tarsonis-2', planetId: planetId('tarsonis'), areaIndex: 1, type: 'crystal', value: 0, art: '', workersPlaced: 0 },
]

function seedCatalogAndCards(): void {
  useGameStore.setState((s) => ({
    catalog: { ...s.catalog, buildTracks: { ...s.catalog.buildTracks, terran: MARINE_TRACKS } },
    localPlayer: { ...s.localPlayer, resourceCards: CRYSTAL_CARDS },
  }))
}

function areaTarget(over: Partial<DropTarget> = {}): DropTarget {
  return {
    id: 'tarsonis#area1',
    kind: 'planet',
    worldAnchor: { x: 0, y: 0, z: 0 },
    planetId: 'tarsonis',
    areaIndex: 1,
    accepts: () => true,
    onDrop: () => {},
    ...over,
  }
}

/** A session whose `submit` resolves to whatever the test wants, recording what it was given. */
function fakeSession(result: SubmitResult) {
  // Typed parameter so `submit.mock.calls[0][0]` is the command, not an empty tuple.
  const submit = vi.fn(async (_cmd: Command | Record<string, unknown>) => result)
  return { session: { submit } as never, submit }
}

describe('releasePlacementDrag', () => {
  beforeEach(() => {
    useConsoleStore.setState({ activeSeat: 'p1', mapLive: true, pendingConfirm: null, notices: [] })
    useLiveStore.getState().clear()
    useUiStore.setState({ dropTargets: {} })
    usePlacementStore.setState({ drag: null, pending: [] })
    useBuildStore.setState({ items: [parked] })
    useBuildStagingStore.setState({ staged: { 'res-tarsonis-1': 2 } })
    seedCatalogAndCards()
    useBuildDragStore.getState().setActive('marine')
    setLiveCameraController({ groundHitFromClient: () => ({ x: 0, z: 0 }) })
    setLiveSession(null)
    setPlacementGround({ x: 0, z: 0 })
    usePlacementStore.getState().startDrag({
      kind: 'unit',
      placedItemId: parked.id,
      unitDefId: 'marine',
      label: 'Marine',
      origin: { x: parked.x, y: parked.y },
    })
  })

  it('always ends the drag, clears the ground ref and drops the highlight — even on a miss', async () => {
    // No registered targets at all → miss.
    await releasePlacementDrag(10, 20)
    expect(usePlacementStore.getState().drag).toBeNull()
    expect(useBuildDragStore.getState().activeUnitDefId).toBeNull()
  })

  it('a MISS leaves the cart untouched (snap-back) and sends nothing', async () => {
    const { session, submit } = fakeSession({ ok: true, events: [] })
    setLiveSession(session)
    await releasePlacementDrag(10, 20)
    expect(useBuildStore.getState().items).toEqual([parked])
    expect(usePlacementStore.getState().pending).toEqual([])
    expect(submit).not.toHaveBeenCalled()
  })

  it('a target that accepts but is not an AREA (no planetId/areaIndex) is a miss, not a guess', async () => {
    useUiStore.getState().registerDropTarget(
      areaTarget({ id: 'route-tarsonis-braken', planetId: undefined, areaIndex: undefined }),
    )
    const { session, submit } = fakeSession({ ok: true, events: [] })
    setLiveSession(session)
    await releasePlacementDrag(10, 20)
    expect(useBuildStore.getState().items).toEqual([parked])
    expect(submit).not.toHaveBeenCalled()
  })

  it('on a HIT it removes the item, submits the composed BuildUnit and reaps the pending entry', async () => {
    useUiStore.getState().registerDropTarget(areaTarget())
    useLiveStore.getState().setProjection(wireViewWithBuildFrame('tarsonis'), index())
    useLiveStore
      .getState()
      .setLegal([cmd({ '@type': 'BuildUnit', player: 'p1', unit: 'marine', areaIndex: 1, payment: EMPTY_PAYMENT })], 1, 'p1')
    const { session, submit } = fakeSession({ ok: true, events: [] })
    setLiveSession(session)

    await releasePlacementDrag(10, 20)

    expect(submit).toHaveBeenCalledTimes(1)
    const sent = submit.mock.calls[0]![0] as unknown as { '@type': string; payment: unknown }
    expect(sent['@type']).toBe('BuildUnit')
    expect(sent.payment).toEqual(paymentOf([{ key: AREA_CARD, value: 2 }]))
    expect(useBuildStore.getState().items).toEqual([]) // left the staging
    expect(usePlacementStore.getState().pending).toEqual([]) // reaped on resolve
    expect(useBuildStagingStore.getState().staged).toEqual({}) // fully spent ⇒ nothing left staged
  })

  // ── Iteration 4 live-defect fix: the maintainer-reported bug ────────────────────────────────
  //
  // "When there is more resources available than a unit actually costs, the server rejects with
  // IncorrectResourcePayment... the remaining workers should STAY on their resource cards and the
  // available minerals should stay as well." Marine costs 2 crystal (`seedCatalogAndCards`); this
  // stages 5 on ONE card so 3 must remain after an accepted build.
  it('LIVE-DEFECT FIX: staged EXCEEDS cost → sends only the cost, and the surplus stays staged', async () => {
    useBuildStagingStore.setState({ staged: { 'res-tarsonis-1': 5 } })
    useUiStore.getState().registerDropTarget(areaTarget())
    useLiveStore.getState().setProjection(wireViewWithBuildFrame('tarsonis'), index())
    useLiveStore
      .getState()
      .setLegal([cmd({ '@type': 'BuildUnit', player: 'p1', unit: 'marine', areaIndex: 1, payment: EMPTY_PAYMENT })], 1, 'p1')
    const { session, submit } = fakeSession({ ok: true, events: [] })
    setLiveSession(session)

    await releasePlacementDrag(10, 20)

    const sent = submit.mock.calls[0]![0] as unknown as { payment: unknown }
    expect(sent.payment).toEqual(paymentOf([{ key: AREA_CARD, value: 2 }])) // NOT all 5
    // The 3 surplus workers (and the minerals they represent) stay exactly where they were staged.
    expect(useBuildStagingStore.getState().staged).toEqual({ 'res-tarsonis-1': 3 })
  })

  it('LIVE-DEFECT FIX: staged spans two cards beyond the cost → only what was drawn on leaves staging', async () => {
    // res-tarsonis-1 sorts before res-tarsonis-2, so the deterministic draw takes 2 from the first
    // card and leaves the second (and any of the first's surplus, here none) untouched.
    useBuildStagingStore.setState({ staged: { 'res-tarsonis-1': 2, 'res-tarsonis-2': 4 } })
    useUiStore.getState().registerDropTarget(areaTarget())
    useLiveStore.getState().setProjection(wireViewWithBuildFrame('tarsonis'), index())
    useLiveStore
      .getState()
      .setLegal([cmd({ '@type': 'BuildUnit', player: 'p1', unit: 'marine', areaIndex: 1, payment: EMPTY_PAYMENT })], 1, 'p1')
    const { session, submit } = fakeSession({ ok: true, events: [] })
    setLiveSession(session)

    await releasePlacementDrag(10, 20)

    const sent = submit.mock.calls[0]![0] as unknown as { payment: unknown }
    expect(sent.payment).toEqual(paymentOf([{ key: AREA_CARD, value: 2 }]))
    expect(useBuildStagingStore.getState().staged).toEqual({ 'res-tarsonis-2': 4 })
  })

  it('LIVE-DEFECT FIX: staged INSUFFICIENT for cost → the item is restored and staging is untouched', async () => {
    useBuildStagingStore.setState({ staged: { 'res-tarsonis-1': 1 } }) // marine needs 2
    useUiStore.getState().registerDropTarget(areaTarget())
    useLiveStore.getState().setProjection(wireViewWithBuildFrame('tarsonis'), index())
    useLiveStore
      .getState()
      .setLegal([cmd({ '@type': 'BuildUnit', player: 'p1', unit: 'marine', areaIndex: 1, payment: EMPTY_PAYMENT })], 1, 'p1')
    const { session, submit } = fakeSession({ ok: true, events: [] })
    setLiveSession(session)

    await releasePlacementDrag(10, 20)

    expect(submit).not.toHaveBeenCalled() // no fabricated short payment sent to the server
    expect(useBuildStore.getState().items).toEqual([parked]) // rolled back, same id/position
    expect(useBuildStagingStore.getState().staged).toEqual({ 'res-tarsonis-1': 1 }) // untouched
  })

  it('a REJECTION puts the item back with its ORIGINAL id and position, and keeps the staging', async () => {
    useUiStore.getState().registerDropTarget(areaTarget())
    useLiveStore.getState().setProjection(wireViewWithBuildFrame('tarsonis'), index())
    useLiveStore
      .getState()
      .setLegal([cmd({ '@type': 'BuildUnit', player: 'p1', unit: 'marine', areaIndex: 1, payment: EMPTY_PAYMENT })], 1, 'p1')
    const { session } = fakeSession({
      ok: false,
      rejection: { '@kind': 'IncorrectResourcePayment', rule: 'BLD-BG-010' },
    } as unknown as SubmitResult)
    setLiveSession(session)

    await releasePlacementDrag(10, 20)

    expect(useBuildStore.getState().items).toEqual([parked]) // same id, same x/y
    expect(usePlacementStore.getState().pending).toEqual([]) // provisional model gone
    // The player must be able to correct the payment and retry, so the staging survives.
    expect(useBuildStagingStore.getState().staged).toEqual({ 'res-tarsonis-1': 2 })
  })

  it('an ERROR (nothing legal here) rolls the cart back exactly like a rejection', async () => {
    useUiStore.getState().registerDropTarget(areaTarget())
    useLiveStore.getState().setProjection(wireViewWithBuildFrame('tarsonis'), index())
    useLiveStore.getState().setLegal([], 1, 'p1') // no legal BuildUnit at all
    const { session, submit } = fakeSession({ ok: true, events: [] })
    setLiveSession(session)

    await releasePlacementDrag(10, 20)

    expect(submit).not.toHaveBeenCalled()
    expect(useBuildStore.getState().items).toEqual([parked])
    expect(usePlacementStore.getState().pending).toEqual([])
  })

  // ── Iteration 4 follow-up bug fix (docs .../iteration4/`08-deviations.md`) ───────────────────
  //
  // The bug, reproduced end-to-end: a parked unit is now always draggable, so the registered
  // `AreaMarkers` target's `accepts()` — which in real live play routes through
  // `liveAcceptsBuildDrop` → `matchBuildUnitDrop`, exactly `submitBuildPlacement`'s own legality
  // check — answers `false` for an illegal drop. Before the fix, `resolveBuildPlacementTarget`
  // filtered candidates through that SAME `accepts()`, so the release never found a target at all
  // and returned silently: no toast, no submit, no restore-with-feedback — just an unexplained
  // snap-back. This target's `accepts: () => false` mirrors that real rejecting target directly
  // (unlike the test above, whose stub `accepts` defaults to `() => true` and so never actually
  // exercised the broken filter). The fix must still resolve a target, still reach
  // `submitBuildPlacement`, still hit its `candidates.length === 0` branch, and this time surface
  // the toast AND restore the cart item.
  it('REGRESSION: an illegal-per-accepts() area target still resolves, reaches submitBuildPlacement, toasts, and restores the item', async () => {
    useUiStore.getState().registerDropTarget(areaTarget({ accepts: () => false }))
    useLiveStore.getState().setProjection(wireViewWithBuildFrame('tarsonis'), index())
    useLiveStore.getState().setLegal([], 1, 'p1') // no legal BuildUnit at all ⇒ 0 candidates at submit
    useLiveToastStore.setState({ toasts: [] })
    useConsoleStore.setState({ notices: [] })
    const { session, submit } = fakeSession({ ok: true, events: [] })
    setLiveSession(session)

    await releasePlacementDrag(10, 20)

    expect(submit).not.toHaveBeenCalled()
    // the toast is the whole point of this fix — silently returning is the bug
    expect(useLiveToastStore.getState().toasts.length).toBeGreaterThan(0)
    expect(useLiveToastStore.getState().toasts[0]!.lines.join(' ')).toContain(
      "can't build this here right now",
    )
    expect(useConsoleStore.getState().notices.length).toBeGreaterThan(0)
    // and the unit returns to its exact parking position
    expect(useBuildStore.getState().items).toEqual([parked])
    expect(usePlacementStore.getState().pending).toEqual([])
  })

  it('is a no-op when no placement drag is in flight', async () => {
    usePlacementStore.getState().endDrag()
    useUiStore.getState().registerDropTarget(areaTarget())
    const { session, submit } = fakeSession({ ok: true, events: [] })
    setLiveSession(session)
    await releasePlacementDrag(10, 20)
    expect(submit).not.toHaveBeenCalled()
    expect(useBuildStore.getState().items).toEqual([parked])
  })
})

// ── Iteration 4 follow-up (doc 04 §8): worker/transport release rules ──────────────────────────
//
// Both branches reuse `releasePlacementDrag`'s exact rollback/consume discipline the unit case
// above exercises — these tests pin the two NEW release rules (a DOM-rect check for workers; a
// route/z-axis resolve for transports) plus that shared plumbing for each.

const parkedWorker: PlacedItem = { id: 'placed-w1', kind: 'worker', x: 0.3, y: 0.7 }
const parkedTransport: PlacedItem = { id: 'placed-t1', kind: 'transport', x: 0.4, y: 0.6 }

/** Registers a fake parking-drop element whose `getBoundingClientRect()` returns `rect` — enough
 *  for `getStagingDropRect()`/`dropPositionInRect` to hit-test against, with no real DOM. */
function fakeParkingRect(rect: { left: number; top: number; width: number; height: number }): void {
  setStagingDropElement({ getBoundingClientRect: () => rect } as unknown as HTMLElement)
}

const BUILD_WORKERS = cmd({
  '@type': 'BuildWorkers',
  player: 'p1',
  order: { owner: 'p1', type: 'BUILD', special: false, index: 0 },
  count: 1,
  payment: EMPTY_PAYMENT,
})

describe('releasePlacementDrag — kind: "worker" (Iteration 4 follow-up, doc 04 §8)', () => {
  beforeEach(() => {
    useConsoleStore.setState({ activeSeat: 'p1', mapLive: true, pendingConfirm: null, notices: [] })
    useLiveStore.getState().clear()
    useUiStore.setState({ dropTargets: {} })
    usePlacementStore.setState({ drag: null, pending: [] })
    useBuildStore.setState({ items: [parkedWorker] })
    useBuildStagingStore.setState({ staged: { 'res-tarsonis-1': 2 } })
    seedCatalogAndCards()
    setLiveSession(null)
    setStagingDropElement(null)
    usePlacementStore.getState().startDrag({
      kind: 'worker',
      placedItemId: parkedWorker.id,
      label: 'Worker',
      origin: { x: parkedWorker.x, y: parkedWorker.y },
      cost: { crystal: 2, gas: 0 },
    })
  })
  afterEach(() => {
    setStagingDropElement(null)
  })

  it('a release INSIDE the parking rect is a no-op — no build fires, the item stays', async () => {
    fakeParkingRect({ left: 0, top: 0, width: 100, height: 100 })
    const { session, submit } = fakeSession({ ok: true, events: [] })
    setLiveSession(session)

    await releasePlacementDrag(50, 50) // (0.5, 0.5) — inside the rect

    expect(submit).not.toHaveBeenCalled()
    expect(useBuildStore.getState().items).toEqual([parkedWorker])
    expect(usePlacementStore.getState().drag).toBeNull() // the drag itself still ends
  })

  it('no parking rect registered at all is treated the same as "inside" — a no-op, never a fire', async () => {
    const { session, submit } = fakeSession({ ok: true, events: [] })
    setLiveSession(session)

    await releasePlacementDrag(9999, 9999)

    expect(submit).not.toHaveBeenCalled()
    expect(useBuildStore.getState().items).toEqual([parkedWorker])
  })

  it('a release OUTSIDE the parking rect fires: submits the offered BuildWorkers, removes the cart item', async () => {
    fakeParkingRect({ left: 0, top: 0, width: 100, height: 100 })
    useLiveStore.getState().setProjection({} as unknown as WirePlayerView, index())
    useLiveStore.getState().setLegal([BUILD_WORKERS], 1, 'p1')
    const { session, submit } = fakeSession({ ok: true, events: [] })
    setLiveSession(session)

    await releasePlacementDrag(500, 500) // (5, 5) — far outside the rect

    expect(submit).toHaveBeenCalledTimes(1)
    const sent = submit.mock.calls[0]![0] as unknown as { '@type': string; payment: unknown }
    expect(sent['@type']).toBe('BuildWorkers')
    expect(sent.payment).toEqual(paymentOf([{ key: AREA_CARD, value: 2 }]))
    expect(useBuildStore.getState().items).toEqual([])
  })

  it('ACCEPTED → consume()s only the spent staging, never clear()', async () => {
    fakeParkingRect({ left: 0, top: 0, width: 100, height: 100 })
    useBuildStagingStore.setState({ staged: { 'res-tarsonis-1': 5 } })
    useLiveStore.getState().setProjection({} as unknown as WirePlayerView, index())
    useLiveStore.getState().setLegal([BUILD_WORKERS], 1, 'p1')
    const { session } = fakeSession({ ok: true, events: [] })
    setLiveSession(session)

    await releasePlacementDrag(500, 500)

    expect(useBuildStagingStore.getState().staged).toEqual({ 'res-tarsonis-1': 3 }) // 5 staged - 2 spent
  })

  // ── sc-boardgame/ui-browser#9 regression: consume() must track what was ACTUALLY submitted
  // (the discount candidate's own composed payment), never a caller-side recompute against the
  // FULL printed cost — that recompute would silently under-consume (or, for a full discount,
  // never consume at all) once a special order's SPO-BG-060 discount changes what got sent.
  it('ACCEPTED via the DISCOUNTED candidate (staged exactly one short) → consumes exactly the discounted spend (issue #9 regression)', async () => {
    fakeParkingRect({ left: 0, top: 0, width: 100, height: 100 })
    // One short of the drag's own cost (2) — exactly the SPO-BG-060 discount case.
    useBuildStagingStore.setState({ staged: { 'res-tarsonis-1': 1 } })
    useLiveStore.getState().setProjection({} as unknown as WirePlayerView, index())
    const plainWorkers = cmd({ ...BUILD_WORKERS, useSpecialDiscount: false })
    const discountedWorkers = cmd({ ...BUILD_WORKERS, useSpecialDiscount: true })
    useLiveStore.getState().setLegal([plainWorkers, discountedWorkers], 1, 'p1')
    const { session, submit } = fakeSession({ ok: true, events: [] })
    setLiveSession(session)

    await releasePlacementDrag(500, 500)

    const sent = submit.mock.calls[0]![0] as unknown as { useSpecialDiscount: boolean; payment: unknown }
    expect(sent.useSpecialDiscount).toBe(true)
    expect(sent.payment).toEqual(paymentOf([{ key: AREA_CARD, value: 1 }]))
    // Before the fix, a caller-side recompute against the FULL cost (2) would find the staging
    // map "insufficient" (only 1 staged) and skip consume() entirely — leaving this worker
    // permanently marked as staged even though the accepted build already spent it.
    expect(useBuildStagingStore.getState().staged).toEqual({})
  })

  // The exact reported scenario (sc-boardgame/ui-browser#9): a 1-mineral item made FREE by the
  // special-order discount. The engine's discounted payment for it is a genuinely EMPTY wire
  // array — not a missing/falsy field to be treated as "nothing to send" or "not ready".
  it('ACCEPTED via the DISCOUNTED candidate with a ZERO payment (issue #9\'s own scenario: a 1-mineral item made free) submits an EMPTY payment, not blocked', async () => {
    fakeParkingRect({ left: 0, top: 0, width: 100, height: 100 })
    usePlacementStore.getState().startDrag({
      kind: 'worker',
      placedItemId: parkedWorker.id,
      label: 'Worker',
      origin: { x: parkedWorker.x, y: parkedWorker.y },
      cost: { crystal: 1, gas: 0 }, // the Marine's own printed cost from the reported game
    })
    useBuildStagingStore.setState({ staged: {} }) // nothing staged at all — zero, not "not ready"
    useLiveStore.getState().setProjection({} as unknown as WirePlayerView, index())
    const oneMineralPlain = cmd({ ...BUILD_WORKERS, useSpecialDiscount: false })
    const oneMineralDiscounted = cmd({ ...BUILD_WORKERS, useSpecialDiscount: true })
    useLiveStore.getState().setLegal([oneMineralPlain, oneMineralDiscounted], 1, 'p1')
    const { session, submit } = fakeSession({ ok: true, events: [] })
    setLiveSession(session)

    await releasePlacementDrag(500, 500)

    expect(submit).toHaveBeenCalledTimes(1) // an empty staged map must never short-circuit the submit
    const sent = submit.mock.calls[0]![0] as unknown as { useSpecialDiscount: boolean; payment: unknown }
    expect(sent.useSpecialDiscount).toBe(true)
    expect(sent.payment).toEqual(EMPTY_PAYMENT) // a genuinely empty payment array, not undefined/omitted
    expect(useBuildStore.getState().items).toEqual([]) // the cart item was spent, not rolled back
    expect(useBuildStagingStore.getState().staged).toEqual({}) // nothing to consume, nothing left stale
  })

  it('REJECTED → restores the cart item and leaves the staging untouched', async () => {
    fakeParkingRect({ left: 0, top: 0, width: 100, height: 100 })
    useLiveStore.getState().setProjection({} as unknown as WirePlayerView, index())
    useLiveStore.getState().setLegal([BUILD_WORKERS], 1, 'p1')
    const { session } = fakeSession({
      ok: false,
      rejection: { '@kind': 'InsufficientWorkers', rule: 'BLD-BG-020' },
    } as unknown as SubmitResult)
    setLiveSession(session)

    await releasePlacementDrag(500, 500)

    expect(useBuildStore.getState().items).toEqual([parkedWorker])
    expect(useBuildStagingStore.getState().staged).toEqual({ 'res-tarsonis-1': 2 })
  })

  it('INSUFFICIENT staged for cost → nothing submitted, item restored, staging untouched', async () => {
    fakeParkingRect({ left: 0, top: 0, width: 100, height: 100 })
    useBuildStagingStore.setState({ staged: { 'res-tarsonis-1': 1 } }) // cost is 2
    useLiveStore.getState().setProjection({} as unknown as WirePlayerView, index())
    useLiveStore.getState().setLegal([BUILD_WORKERS], 1, 'p1')
    const { session, submit } = fakeSession({ ok: true, events: [] })
    setLiveSession(session)

    await releasePlacementDrag(500, 500)

    expect(submit).not.toHaveBeenCalled()
    expect(useBuildStore.getState().items).toEqual([parkedWorker])
    expect(useBuildStagingStore.getState().staged).toEqual({ 'res-tarsonis-1': 1 })
  })
})

function routeTarget(over: Partial<DropTarget> = {}): DropTarget {
  return {
    id: 'route-tarsonis-braken',
    kind: 'slot',
    worldAnchor: { x: 0, y: 0, z: 0 },
    routeId: 'route-tarsonis-braken',
    accepts: () => true,
    onDrop: () => {},
    ...over,
  }
}

function indexWithRoute(): ProjectionIndex {
  return { ...index(), routeIdByUiRoute: new Map([['route-tarsonis-braken', 10]]) }
}

const BUILD_TRANSPORT = cmd({
  '@type': 'BuildTransport',
  player: 'p1',
  order: { owner: 'p1', type: 'BUILD', special: false, index: 0 },
  route: 10,
  payment: EMPTY_PAYMENT,
})

describe('releasePlacementDrag — kind: "transport" (Iteration 4 follow-up, doc 04 §8)', () => {
  beforeEach(() => {
    useConsoleStore.setState({ activeSeat: 'p1', mapLive: true, pendingConfirm: null, notices: [] })
    useLiveStore.getState().clear()
    useUiStore.setState({ dropTargets: {} })
    usePlacementStore.setState({ drag: null, pending: [] })
    useBuildStore.setState({ items: [parkedTransport] })
    useBuildStagingStore.setState({ staged: { 'res-tarsonis-1': 3 } })
    seedCatalogAndCards()
    setLiveCameraController({ groundHitFromClient: () => ({ x: 0, z: 0 }) })
    setLiveSession(null)
    // [Iteration 5, doc 09 §6] `releaseTransportPlacement` now gates on `isSubmitReleaseNow`
    // BEFORE the raycast — every test below releases at (10, 20)/(500, 500), so the registered
    // parking rect must exclude both, far away from either.
    fakeParkingRect({ left: 2000, top: 2000, width: 50, height: 50 })
    usePlacementStore.getState().startDrag({
      kind: 'transport',
      placedItemId: parkedTransport.id,
      label: 'Transport',
      origin: { x: parkedTransport.x, y: parkedTransport.y },
      cost: { crystal: 3, gas: 0 },
    })
  })
  afterEach(() => {
    setLiveCameraController(null)
    setStagingDropElement(null)
  })

  it('a MISS (no route target in range) leaves the cart untouched and sends nothing', async () => {
    const { session, submit } = fakeSession({ ok: true, events: [] })
    setLiveSession(session)

    await releasePlacementDrag(10, 20)

    expect(useBuildStore.getState().items).toEqual([parkedTransport])
    expect(submit).not.toHaveBeenCalled()
  })

  it('a HIT resolves the route, removes the cart item, and submits the composed BuildTransport', async () => {
    useUiStore.getState().registerDropTarget(routeTarget())
    useLiveStore.getState().setProjection({} as unknown as WirePlayerView, indexWithRoute())
    useLiveStore.getState().setLegal([BUILD_TRANSPORT], 1, 'p1')
    const { session, submit } = fakeSession({ ok: true, events: [] })
    setLiveSession(session)

    await releasePlacementDrag(10, 20)

    expect(submit).toHaveBeenCalledTimes(1)
    const sent = submit.mock.calls[0]![0] as unknown as { '@type': string; payment: unknown }
    expect(sent['@type']).toBe('BuildTransport')
    expect(sent.payment).toEqual(paymentOf([{ key: AREA_CARD, value: 3 }]))
    expect(useBuildStore.getState().items).toEqual([])
  })

  it('ACCEPTED → consumes only the spent staging', async () => {
    useBuildStagingStore.setState({ staged: { 'res-tarsonis-1': 7 } })
    useUiStore.getState().registerDropTarget(routeTarget())
    useLiveStore.getState().setProjection({} as unknown as WirePlayerView, indexWithRoute())
    useLiveStore.getState().setLegal([BUILD_TRANSPORT], 1, 'p1')
    const { session } = fakeSession({ ok: true, events: [] })
    setLiveSession(session)

    await releasePlacementDrag(10, 20)

    expect(useBuildStagingStore.getState().staged).toEqual({ 'res-tarsonis-1': 4 }) // 7 staged - 3 spent
  })

  it('REJECTED → restores the cart item and keeps the staging', async () => {
    useUiStore.getState().registerDropTarget(routeTarget())
    useLiveStore.getState().setProjection({} as unknown as WirePlayerView, indexWithRoute())
    useLiveStore.getState().setLegal([BUILD_TRANSPORT], 1, 'p1')
    const { session } = fakeSession({
      ok: false,
      rejection: { '@kind': 'TransportAlreadyOnRoute', rule: 'BLD-BG-030' },
    } as unknown as SubmitResult)
    setLiveSession(session)

    await releasePlacementDrag(10, 20)

    expect(useBuildStore.getState().items).toEqual([parkedTransport])
    expect(useBuildStagingStore.getState().staged).toEqual({ 'res-tarsonis-1': 3 })
  })

  it('a resolved-but-ILLEGAL route toasts via submitBuildTransportPlacement and restores the item', async () => {
    useUiStore.getState().registerDropTarget(routeTarget())
    useLiveStore.getState().setProjection({} as unknown as WirePlayerView, indexWithRoute())
    useLiveStore.getState().setLegal([], 1, 'p1') // no legal BuildTransport at all
    useLiveToastStore.setState({ toasts: [] })
    const { session, submit } = fakeSession({ ok: true, events: [] })
    setLiveSession(session)

    await releasePlacementDrag(10, 20)

    expect(submit).not.toHaveBeenCalled()
    expect(useLiveToastStore.getState().toasts.length).toBeGreaterThan(0)
    expect(useBuildStore.getState().items).toEqual([parkedTransport])
  })

  it('INSUFFICIENT staged for cost → nothing submitted, item restored, staging untouched', async () => {
    useBuildStagingStore.setState({ staged: { 'res-tarsonis-1': 1 } }) // cost is 3
    useUiStore.getState().registerDropTarget(routeTarget())
    useLiveStore.getState().setProjection({} as unknown as WirePlayerView, indexWithRoute())
    useLiveStore.getState().setLegal([BUILD_TRANSPORT], 1, 'p1')
    const { session, submit } = fakeSession({ ok: true, events: [] })
    setLiveSession(session)

    await releasePlacementDrag(10, 20)

    expect(submit).not.toHaveBeenCalled()
    expect(useBuildStore.getState().items).toEqual([parkedTransport])
    expect(useBuildStagingStore.getState().staged).toEqual({ 'res-tarsonis-1': 1 })
  })
})

// ── Iteration 5, Stream 8 part C (doc 09 §3.5/§5/§6): building/module release rules ────────────
//
// WORKER-shaped: no map target, gated on `isSubmitReleaseNow` (`fakeParkingRect` below sets up the
// SAME rect the worker block uses).

const parkedBuilding: PlacedItem = { id: 'placed-b1', kind: 'building', buildingDefId: 'terran_barracks_2', x: 0.3, y: 0.7 }
const parkedModule: PlacedItem = {
  id: 'placed-m1',
  kind: 'module',
  moduleDefId: { race: 'terran', type: 'SUPPLY' },
  x: 0.4,
  y: 0.6,
}

const PURCHASE_BUILDING = cmd({
  '@type': 'PurchaseBuildingOrModule',
  player: 'p1',
  order: { owner: 'p1', type: 'BUILD', special: false, index: 0 },
  upgrade: { '@kind': 'Building', id: 'terran_barracks_2' },
  payment: EMPTY_PAYMENT,
  useSpecialDiscount: false,
})

describe('releasePlacementDrag — kind: "building" (Iteration 5, doc 09 §3.5/§5/§6)', () => {
  beforeEach(() => {
    useConsoleStore.setState({ activeSeat: 'p1', mapLive: true, pendingConfirm: null, notices: [] })
    useLiveStore.getState().clear()
    useUiStore.setState({ dropTargets: {} })
    usePlacementStore.setState({ drag: null, pending: [] })
    useBuildStore.setState({ items: [parkedBuilding] })
    useBuildStagingStore.setState({ staged: { 'res-tarsonis-1': 2 } })
    seedCatalogAndCards()
    setLiveSession(null)
    setStagingDropElement(null)
    usePlacementStore.getState().startDrag({
      kind: 'building',
      placedItemId: parkedBuilding.id,
      buildingDefId: 'terran_barracks_2',
      label: 'Barracks',
      origin: { x: parkedBuilding.x, y: parkedBuilding.y },
      cost: { crystal: 2, gas: 0 },
    })
  })
  afterEach(() => {
    setStagingDropElement(null)
  })

  it('a release INSIDE the parking rect is a no-op', async () => {
    fakeParkingRect({ left: 0, top: 0, width: 100, height: 100 })
    const { session, submit } = fakeSession({ ok: true, events: [] })
    setLiveSession(session)

    await releasePlacementDrag(50, 50)

    expect(submit).not.toHaveBeenCalled()
    expect(useBuildStore.getState().items).toEqual([parkedBuilding])
  })

  it('a release OUTSIDE the parking rect fires: submits the offered PurchaseBuildingOrModule, removes the cart item', async () => {
    fakeParkingRect({ left: 0, top: 0, width: 100, height: 100 })
    useLiveStore.getState().setProjection({} as unknown as WirePlayerView, index())
    useLiveStore.getState().setLegal([PURCHASE_BUILDING], 1, 'p1')
    const { session, submit } = fakeSession({ ok: true, events: [] })
    setLiveSession(session)

    await releasePlacementDrag(500, 500)

    expect(submit).toHaveBeenCalledTimes(1)
    const sent = submit.mock.calls[0]![0] as unknown as { '@type': string; upgrade: unknown; payment: unknown }
    expect(sent['@type']).toBe('PurchaseBuildingOrModule')
    expect(sent.upgrade).toEqual({ '@kind': 'Building', id: 'terran_barracks_2' })
    expect(sent.payment).toEqual(paymentOf([{ key: AREA_CARD, value: 2 }]))
    expect(useBuildStore.getState().items).toEqual([])
  })

  it('ACCEPTED → consume()s only the spent staging', async () => {
    fakeParkingRect({ left: 0, top: 0, width: 100, height: 100 })
    useBuildStagingStore.setState({ staged: { 'res-tarsonis-1': 5 } })
    useLiveStore.getState().setProjection({} as unknown as WirePlayerView, index())
    useLiveStore.getState().setLegal([PURCHASE_BUILDING], 1, 'p1')
    const { session } = fakeSession({ ok: true, events: [] })
    setLiveSession(session)

    await releasePlacementDrag(500, 500)

    expect(useBuildStagingStore.getState().staged).toEqual({ 'res-tarsonis-1': 3 })
  })

  it('REJECTED → restores the cart item and leaves the staging untouched', async () => {
    fakeParkingRect({ left: 0, top: 0, width: 100, height: 100 })
    useLiveStore.getState().setProjection({} as unknown as WirePlayerView, index())
    useLiveStore.getState().setLegal([PURCHASE_BUILDING], 1, 'p1')
    const { session } = fakeSession({
      ok: false,
      rejection: { '@kind': 'BuildingAlreadyPurchasedThisOrder', rule: 'BLD-BG-010' },
    } as unknown as SubmitResult)
    setLiveSession(session)

    await releasePlacementDrag(500, 500)

    expect(useBuildStore.getState().items).toEqual([parkedBuilding])
    expect(useBuildStagingStore.getState().staged).toEqual({ 'res-tarsonis-1': 2 })
  })

  // [Iteration 5, doc 09 §6 + the live defect that corrected it] The DOM half of
  // `isSubmitReleaseNow`. This file's environment is `node` (no `document`), so the branch is
  // driven with a minimal stub — only `querySelectorAll` and the two element members the function
  // actually reads. That is enough to pin the one thing the pure `isSubmitRelease` tests cannot:
  // that the FADED-BACK panels are excluded from the blocking set and the opaque ones are not.
  describe('the .hud-modal DOM read', () => {
    /** Install a `document` stub exposing exactly the `.hud-modal` panels described. */
    function fakeModals(modals: { rect: DropRectLike; faded: boolean }[]): () => void {
      const elements = modals.map((m) => ({
        getBoundingClientRect: () => m.rect,
        classList: { contains: (c: string) => m.faded && c === 'hud-modal--placement-drag' },
      }))
      const stub = { querySelectorAll: () => elements }
      ;(globalThis as { document?: unknown }).document = stub
      return () => {
        delete (globalThis as { document?: unknown }).document
      }
    }

    // The shipped Resources placement at a 1600×900 viewport (`buildLayout.ts`): left 1vw, width
    // 27vw, top 2.5vh, height 92vh — i.e. it covers the left quarter of the MAP for almost its
    // whole height. A planet drawn under it is a perfectly ordinary drop target.
    const RESOURCES = { left: 16, top: 22.5, width: 432, height: 828 }
    const OVER_RESOURCES = { x: 320, y: 540 }

    it('a release over a FADED panel still fires — it is transparent and click-through', async () => {
      const restore = fakeModals([{ rect: RESOURCES, faded: true }])
      try {
        fakeParkingRect({ left: 480, top: 22.5, width: 608, height: 378 })
        useLiveStore.getState().setProjection({} as unknown as WirePlayerView, index())
        useLiveStore.getState().setLegal([PURCHASE_BUILDING], 1, 'p1')
        const { session, submit } = fakeSession({ ok: true, events: [] })
        setLiveSession(session)

        await releasePlacementDrag(OVER_RESOURCES.x, OVER_RESOURCES.y)

        expect(submit).toHaveBeenCalledTimes(1)
        expect(useBuildStore.getState().items).toEqual([])
      } finally {
        restore()
      }
    })

    it('a release over an OPAQUE panel still snaps back — doc 09 §6 is intact', async () => {
      const restore = fakeModals([{ rect: RESOURCES, faded: false }])
      try {
        fakeParkingRect({ left: 480, top: 22.5, width: 608, height: 378 })
        useLiveStore.getState().setProjection({} as unknown as WirePlayerView, index())
        useLiveStore.getState().setLegal([PURCHASE_BUILDING], 1, 'p1')
        const { session, submit } = fakeSession({ ok: true, events: [] })
        setLiveSession(session)

        await releasePlacementDrag(OVER_RESOURCES.x, OVER_RESOURCES.y)

        expect(submit).not.toHaveBeenCalled()
        expect(useBuildStore.getState().items).toEqual([parkedBuilding])
      } finally {
        restore()
      }
    })
  })
})

/** The shape `isSubmitReleaseNow` reads off a `.hud-modal` element (a `DOMRect` subset). */
interface DropRectLike {
  left: number
  top: number
  width: number
  height: number
}

const PURCHASE_MODULE = cmd({
  '@type': 'PurchaseBuildingOrModule',
  player: 'p1',
  order: { owner: 'p1', type: 'BUILD', special: false, index: 0 },
  upgrade: { '@kind': 'Module', id: { race: 'TERRAN', type: 'SUPPLY' } },
  payment: EMPTY_PAYMENT,
  useSpecialDiscount: false,
})

describe('releasePlacementDrag — kind: "module" (Iteration 5, doc 09 §3.5/§5/§6)', () => {
  beforeEach(() => {
    useConsoleStore.setState({ activeSeat: 'p1', mapLive: true, pendingConfirm: null, notices: [] })
    useLiveStore.getState().clear()
    useUiStore.setState({ dropTargets: {} })
    usePlacementStore.setState({ drag: null, pending: [] })
    useBuildStore.setState({ items: [parkedModule] })
    useBuildStagingStore.setState({ staged: { 'res-tarsonis-1': 1 } })
    seedCatalogAndCards()
    setLiveSession(null)
    setStagingDropElement(null)
    usePlacementStore.getState().startDrag({
      kind: 'module',
      placedItemId: parkedModule.id,
      moduleDefId: { race: 'terran', type: 'SUPPLY' },
      label: 'Supply Module',
      origin: { x: parkedModule.x, y: parkedModule.y },
      cost: { crystal: 1, gas: 0 },
    })
  })
  afterEach(() => {
    setStagingDropElement(null)
  })

  it('a release INSIDE the parking rect is a no-op', async () => {
    fakeParkingRect({ left: 0, top: 0, width: 100, height: 100 })
    const { session, submit } = fakeSession({ ok: true, events: [] })
    setLiveSession(session)

    await releasePlacementDrag(50, 50)

    expect(submit).not.toHaveBeenCalled()
    expect(useBuildStore.getState().items).toEqual([parkedModule])
  })

  it('a release OUTSIDE the parking rect fires: submits the offered PurchaseBuildingOrModule (Module upgrade), converting race to wire casing', async () => {
    fakeParkingRect({ left: 0, top: 0, width: 100, height: 100 })
    useLiveStore.getState().setProjection({} as unknown as WirePlayerView, index())
    useLiveStore.getState().setLegal([PURCHASE_MODULE], 1, 'p1')
    const { session, submit } = fakeSession({ ok: true, events: [] })
    setLiveSession(session)

    await releasePlacementDrag(500, 500)

    expect(submit).toHaveBeenCalledTimes(1)
    const sent = submit.mock.calls[0]![0] as unknown as { '@type': string; upgrade: unknown; payment: unknown }
    expect(sent['@type']).toBe('PurchaseBuildingOrModule')
    expect(sent.upgrade).toEqual({ '@kind': 'Module', id: { race: 'TERRAN', type: 'SUPPLY' } })
    expect(sent.payment).toEqual(paymentOf([{ key: AREA_CARD, value: 1 }]))
    expect(useBuildStore.getState().items).toEqual([])
  })

  it('INSUFFICIENT staged for cost → nothing submitted, item restored, staging untouched', async () => {
    fakeParkingRect({ left: 0, top: 0, width: 100, height: 100 })
    useBuildStagingStore.setState({ staged: {} })
    useLiveStore.getState().setProjection({} as unknown as WirePlayerView, index())
    useLiveStore.getState().setLegal([PURCHASE_MODULE], 1, 'p1')
    const { session, submit } = fakeSession({ ok: true, events: [] })
    setLiveSession(session)

    await releasePlacementDrag(500, 500)

    expect(submit).not.toHaveBeenCalled()
    expect(useBuildStore.getState().items).toEqual([parkedModule])
  })
})

// ── Iteration 5, Stream 8 part C (doc 09 §4/§5): base release (UNIT-shaped, raycast) ────────────

const parkedBase: PlacedItem = { id: 'placed-base1', kind: 'base', x: 0.5, y: 0.5 }

const BUILD_BASE = cmd({
  '@type': 'BuildBase',
  player: 'p1',
  order: { owner: 'p1', type: 'BUILD', special: false, index: 0 },
  areaIndex: 1,
  payment: EMPTY_PAYMENT,
  useSpecialDiscount: false,
})

describe('releasePlacementDrag — kind: "base" (Iteration 5, doc 09 §4/§5)', () => {
  beforeEach(() => {
    useConsoleStore.setState({ activeSeat: 'p1', mapLive: true, pendingConfirm: null, notices: [] })
    useLiveStore.getState().clear()
    useUiStore.setState({ dropTargets: {} })
    usePlacementStore.setState({ drag: null, pending: [] })
    useBuildStore.setState({ items: [parkedBase] })
    useBuildStagingStore.setState({ staged: { 'res-tarsonis-1': 2 } })
    seedCatalogAndCards()
    setLiveCameraController({ groundHitFromClient: () => ({ x: 0, z: 0 }) })
    setLiveSession(null)
    usePlacementStore.getState().startDrag({
      kind: 'base',
      placedItemId: parkedBase.id,
      label: 'Base',
      origin: { x: parkedBase.x, y: parkedBase.y },
      cost: { crystal: 2, gas: 0 },
    })
  })
  afterEach(() => {
    setLiveCameraController(null)
  })

  it('a MISS (no area target in range) leaves the cart untouched and sends nothing', async () => {
    const { session, submit } = fakeSession({ ok: true, events: [] })
    setLiveSession(session)

    await releasePlacementDrag(10, 20)

    expect(useBuildStore.getState().items).toEqual([parkedBase])
    expect(submit).not.toHaveBeenCalled()
  })

  it('a HIT resolves the area, removes the cart item, and submits the composed BuildBase', async () => {
    useUiStore.getState().registerDropTarget(areaTarget())
    useLiveStore.getState().setProjection(wireViewWithBuildFrame('tarsonis'), index())
    useLiveStore.getState().setLegal([BUILD_BASE], 1, 'p1')
    const { session, submit } = fakeSession({ ok: true, events: [] })
    setLiveSession(session)

    await releasePlacementDrag(10, 20)

    expect(submit).toHaveBeenCalledTimes(1)
    const sent = submit.mock.calls[0]![0] as unknown as { '@type': string; areaIndex: number; payment: unknown }
    expect(sent['@type']).toBe('BuildBase')
    expect(sent.areaIndex).toBe(1)
    expect(sent.payment).toEqual(paymentOf([{ key: AREA_CARD, value: 2 }]))
    expect(useBuildStore.getState().items).toEqual([])
  })

  it('ACCEPTED → consumes only the spent staging', async () => {
    useUiStore.getState().registerDropTarget(areaTarget())
    useLiveStore.getState().setProjection(wireViewWithBuildFrame('tarsonis'), index())
    useLiveStore.getState().setLegal([BUILD_BASE], 1, 'p1')
    useBuildStagingStore.setState({ staged: { 'res-tarsonis-1': 5 } })
    const { session } = fakeSession({ ok: true, events: [] })
    setLiveSession(session)

    await releasePlacementDrag(10, 20)

    expect(useBuildStagingStore.getState().staged).toEqual({ 'res-tarsonis-1': 3 })
  })

  it('REJECTED → restores the cart item and keeps the staging', async () => {
    useUiStore.getState().registerDropTarget(areaTarget())
    useLiveStore.getState().setProjection(wireViewWithBuildFrame('tarsonis'), index())
    useLiveStore.getState().setLegal([BUILD_BASE], 1, 'p1')
    const { session } = fakeSession({
      ok: false,
      rejection: { '@kind': 'NoFriendlyUnitInArea', rule: 'STP-BG-010' },
    } as unknown as SubmitResult)
    setLiveSession(session)

    await releasePlacementDrag(10, 20)

    expect(useBuildStore.getState().items).toEqual([parkedBase])
    expect(useBuildStagingStore.getState().staged).toEqual({ 'res-tarsonis-1': 2 })
  })
})

// ── Iteration 6, Stream H2 (doc `.../iteration6/10-technology-purchase.md` §6) ──────────────────
//
// `kind: 'technology'` is WORKER-shaped: no map target, the shared `isSubmitReleaseNow` gate, and
// the same capture-remove-submit-or-restore discipline. These pin the two acceptance lines the
// release owns — an under-staged purchase comes back into the cart WITHOUT a round trip, and a
// successful one leaves the cart and consumes only what was actually spent.

const parkedTechnology: PlacedItem = {
  id: 'placed-tech1',
  kind: 'technology',
  technologyId: 'Stim Packs',
  x: 0.25,
  y: 0.75,
}

const PURCHASE_TECHNOLOGY = cmd({
  '@type': 'PurchaseTechnology',
  player: 'p1',
  order: { owner: 'p1', type: 'RESEARCH', special: false, index: 0 },
  techName: 'Stim Packs',
  payment: EMPTY_PAYMENT,
})

describe('releasePlacementDrag — kind: "technology" (Iteration 6, doc 10 §6)', () => {
  beforeEach(() => {
    useConsoleStore.setState({ activeSeat: 'p1', mapLive: true, pendingConfirm: null, notices: [] })
    useLiveStore.getState().clear()
    useLiveToastStore.setState({ toasts: [] })
    useUiStore.setState({ dropTargets: {} })
    usePlacementStore.setState({ drag: null, pending: [] })
    useBuildStore.setState({ items: [parkedTechnology] })
    useBuildStagingStore.setState({ staged: { 'res-tarsonis-1': 2 } })
    seedCatalogAndCards()
    setLiveSession(null)
    setStagingDropElement(null)
    usePlacementStore.getState().startDrag({
      kind: 'technology',
      placedItemId: parkedTechnology.id,
      technologyId: 'Stim Packs',
      label: 'Stim Packs',
      origin: { x: parkedTechnology.x, y: parkedTechnology.y },
      cost: { crystal: 2, gas: 0 },
    })
  })
  afterEach(() => {
    setStagingDropElement(null)
  })

  it('a release INSIDE the Staging rect is a no-op — nothing submitted, the item stays parked', async () => {
    fakeParkingRect({ left: 0, top: 0, width: 100, height: 100 })
    const { session, submit } = fakeSession({ ok: true, events: [] })
    setLiveSession(session)

    await releasePlacementDrag(50, 50)

    expect(submit).not.toHaveBeenCalled()
    expect(useBuildStore.getState().items).toEqual([parkedTechnology])
    expect(usePlacementStore.getState().drag).toBeNull()
  })

  it('a release OUTSIDE it submits the offered PurchaseTechnology and removes the cart item', async () => {
    fakeParkingRect({ left: 0, top: 0, width: 100, height: 100 })
    useLiveStore.getState().setProjection({} as unknown as WirePlayerView, index())
    useLiveStore.getState().setLegal([PURCHASE_TECHNOLOGY], 1, 'p1')
    const { session, submit } = fakeSession({ ok: true, events: [] })
    setLiveSession(session)

    await releasePlacementDrag(500, 500)

    expect(submit).toHaveBeenCalledTimes(1)
    const sent = submit.mock.calls[0]![0] as unknown as { '@type': string; techName: string; payment: unknown }
    expect(sent['@type']).toBe('PurchaseTechnology')
    expect(sent.techName).toBe('Stim Packs') // carried verbatim from the offer, never re-derived
    expect(sent.payment).toEqual(paymentOf([{ key: AREA_CARD, value: 2 }]))
    expect(useBuildStore.getState().items).toEqual([])
  })

  it('ACCEPTED → consumes only the spent staging, never clear()', async () => {
    fakeParkingRect({ left: 0, top: 0, width: 100, height: 100 })
    useBuildStagingStore.setState({ staged: { 'res-tarsonis-1': 5 } })
    useLiveStore.getState().setProjection({} as unknown as WirePlayerView, index())
    useLiveStore.getState().setLegal([PURCHASE_TECHNOLOGY], 1, 'p1')
    const { session } = fakeSession({ ok: true, events: [] })
    setLiveSession(session)

    await releasePlacementDrag(500, 500)

    expect(useBuildStagingStore.getState().staged).toEqual({ 'res-tarsonis-1': 3 })
  })

  /**
   * The acceptance line (doc 05, part three): "an underpaid one toasts honestly and the item
   * returns to the cart". Both halves, plus the crucial third — the session is never touched, so
   * this costs no server round-trip.
   */
  it('UNDER-staged → toast, item RESTORED to the cart verbatim, and no round trip', async () => {
    fakeParkingRect({ left: 0, top: 0, width: 100, height: 100 })
    useBuildStagingStore.setState({ staged: { 'res-tarsonis-1': 1 } }) // the drag's cost is 2
    useLiveStore.getState().setProjection({} as unknown as WirePlayerView, index())
    useLiveStore.getState().setLegal([PURCHASE_TECHNOLOGY], 1, 'p1')
    const { session, submit } = fakeSession({ ok: true, events: [] })
    setLiveSession(session)

    await releasePlacementDrag(500, 500)

    expect(submit).not.toHaveBeenCalled()
    expect(useLiveToastStore.getState().toasts.length).toBeGreaterThan(0)
    // Restored with its ORIGINAL id and parking position — `restoreItem`, not a fresh add.
    expect(useBuildStore.getState().items).toEqual([parkedTechnology])
    expect(useBuildStagingStore.getState().staged).toEqual({ 'res-tarsonis-1': 1 }) // untouched
  })

  it('REJECTED by the server → the item comes back into the cart too', async () => {
    fakeParkingRect({ left: 0, top: 0, width: 100, height: 100 })
    useLiveStore.getState().setProjection({} as unknown as WirePlayerView, index())
    useLiveStore.getState().setLegal([PURCHASE_TECHNOLOGY], 1, 'p1')
    const rejection = { '@kind': 'IncorrectResourcePayment', rule: 'RES-BG-020' }
    const { session } = fakeSession({ ok: false, rejection } as unknown as SubmitResult)
    setLiveSession(session)

    await releasePlacementDrag(500, 500)

    expect(useBuildStore.getState().items).toEqual([parkedTechnology])
  })

  it('no legal PurchaseTechnology at all → honest toast, item back in the cart, nothing submitted', async () => {
    fakeParkingRect({ left: 0, top: 0, width: 100, height: 100 })
    useLiveStore.getState().setProjection({} as unknown as WirePlayerView, index())
    useLiveStore.getState().setLegal([], 1, 'p1')
    const { session, submit } = fakeSession({ ok: true, events: [] })
    setLiveSession(session)

    await releasePlacementDrag(500, 500)

    expect(submit).not.toHaveBeenCalled()
    expect(useLiveToastStore.getState().toasts.length).toBeGreaterThan(0)
    expect(useBuildStore.getState().items).toEqual([parkedTechnology])
  })
})

// ── Iteration 6, Stream I-b (doc `.../iteration6/11-strategy-payment.md` §5) ────────────────────
//
// The SAME parked item and the SAME release path, forking on `PlacementDrag.funding` — the value
// `usePlacedItemDrag` captured at drag-start from a `legal` presence check. These pin the fork
// itself: which command actually goes to the wire, and that the default/absent value is still
// M13's.

const FUNDED_TECHNOLOGY = cmd({
  '@type': 'PlayEventCard',
  player: 'p1',
  cards: [7],
  resolutions: [
    {
      key: 7,
      value: { '@kind': 'PurchaseTechnologyChoice', techName: 'Stim Packs', payment: EMPTY_PAYMENT, addOneToHand: false },
    },
  ],
})

describe('releasePlacementDrag — kind: "technology", funding: "eventCard" (doc 11 §5)', () => {
  beforeEach(() => {
    useConsoleStore.setState({ activeSeat: 'p1', mapLive: true, pendingConfirm: null, notices: [] })
    useLiveStore.getState().clear()
    useLiveToastStore.setState({ toasts: [] })
    useUiStore.setState({ dropTargets: {} })
    usePlacementStore.setState({ drag: null, pending: [] })
    useBuildStore.setState({ items: [parkedTechnology] })
    useBuildStagingStore.setState({ staged: { 'res-tarsonis-1': 2 } })
    seedCatalogAndCards()
    setLiveSession(null)
    setStagingDropElement(null)
    usePlacementStore.getState().startDrag({
      kind: 'technology',
      placedItemId: parkedTechnology.id,
      technologyId: 'Stim Packs',
      label: 'Stim Packs',
      origin: { x: parkedTechnology.x, y: parkedTechnology.y },
      cost: { crystal: 2, gas: 0 },
      funding: 'eventCard',
    })
  })
  afterEach(() => {
    setStagingDropElement(null)
  })

  it('submits the PlayEventCard, with the payment substituted INSIDE the resolution', async () => {
    fakeParkingRect({ left: 0, top: 0, width: 100, height: 100 })
    useLiveStore.getState().setProjection({} as unknown as WirePlayerView, index())
    useLiveStore.getState().setLegal([FUNDED_TECHNOLOGY], 1, 'p1')
    const { session, submit } = fakeSession({ ok: true, events: [] })
    setLiveSession(session)

    await releasePlacementDrag(500, 500)

    expect(submit).toHaveBeenCalledTimes(1)
    const sent = submit.mock.calls[0]![0] as unknown as {
      '@type': string
      resolutions: { value: { techName: string; payment: unknown; addOneToHand: boolean } }[]
    }
    expect(sent['@type']).toBe('PlayEventCard')
    expect(sent.resolutions[0]!.value.techName).toBe('Stim Packs') // verbatim from the offer
    expect(sent.resolutions[0]!.value.addOneToHand).toBe(false)
    expect(sent.resolutions[0]!.value.payment).toEqual(paymentOf([{ key: AREA_CARD, value: 2 }]))
    expect(useBuildStore.getState().items).toEqual([])
  })

  /**
   * The fork is the ONLY difference: everything around it — the release gate, the cart
   * capture/restore, the no-round-trip under-staged answer — is the shared code path.
   */
  it('UNDER-staged → toast, item RESTORED, and no round trip (same shared path as M13)', async () => {
    fakeParkingRect({ left: 0, top: 0, width: 100, height: 100 })
    useBuildStagingStore.setState({ staged: { 'res-tarsonis-1': 1 } }) // the drag's cost is 2
    useLiveStore.getState().setProjection({} as unknown as WirePlayerView, index())
    useLiveStore.getState().setLegal([FUNDED_TECHNOLOGY], 1, 'p1')
    const { session, submit } = fakeSession({ ok: true, events: [] })
    setLiveSession(session)

    await releasePlacementDrag(500, 500)

    expect(submit).not.toHaveBeenCalled()
    expect(useLiveToastStore.getState().toasts.length).toBeGreaterThan(0)
    expect(useBuildStore.getState().items).toEqual([parkedTechnology])
  })

  it('never falls back to the plain PurchaseTechnology when only THAT one is legal', async () => {
    // The matchers are disjoint by `@type`, so a legal set carrying only the PLAIN command offers
    // this drag nothing at all — it must toast, not silently submit the other command.
    fakeParkingRect({ left: 0, top: 0, width: 100, height: 100 })
    useLiveStore.getState().setProjection({} as unknown as WirePlayerView, index())
    useLiveStore.getState().setLegal([PURCHASE_TECHNOLOGY], 1, 'p1')
    const { session, submit } = fakeSession({ ok: true, events: [] })
    setLiveSession(session)

    await releasePlacementDrag(500, 500)

    expect(submit).not.toHaveBeenCalled()
    expect(useBuildStore.getState().items).toEqual([parkedTechnology])
  })
})

describe('releasePlacementDrag — kind: "technology" with NO funding field (M13 regression)', () => {
  /**
   * `funding` is optional, and its absence must mean exactly what M13 always did. This is the
   * byte-identical guard for every technology drag that predates Stream I-b: with BOTH commands
   * legal at once, an absent `funding` must still send the plain `PurchaseTechnology`, so a wrong
   * default would be visible here rather than inert.
   */
  it('defaults to the Research order path — an absent funding field is M13, unchanged', async () => {
    useConsoleStore.setState({ activeSeat: 'p1', mapLive: true, pendingConfirm: null, notices: [] })
    useLiveStore.getState().clear()
    useLiveToastStore.setState({ toasts: [] })
    useUiStore.setState({ dropTargets: {} })
    usePlacementStore.setState({ drag: null, pending: [] })
    useBuildStore.setState({ items: [parkedTechnology] })
    useBuildStagingStore.setState({ staged: { 'res-tarsonis-1': 2 } })
    seedCatalogAndCards()
    setStagingDropElement(null)
    usePlacementStore.getState().startDrag({
      kind: 'technology',
      placedItemId: parkedTechnology.id,
      technologyId: 'Stim Packs',
      label: 'Stim Packs',
      origin: { x: parkedTechnology.x, y: parkedTechnology.y },
      cost: { crystal: 2, gas: 0 },
      // no `funding` — exactly the shape every drag had before Stream I-b
    })
    fakeParkingRect({ left: 0, top: 0, width: 100, height: 100 })
    useLiveStore.getState().setProjection({} as unknown as WirePlayerView, index())
    useLiveStore.getState().setLegal([PURCHASE_TECHNOLOGY, FUNDED_TECHNOLOGY], 1, 'p1')
    const { session, submit } = fakeSession({ ok: true, events: [] })
    setLiveSession(session)

    await releasePlacementDrag(500, 500)

    expect((submit.mock.calls[0]![0] as unknown as { '@type': string })['@type']).toBe('PurchaseTechnology')
    setStagingDropElement(null)
  })
})

// ── Iteration 11, M6b (doc `.../iteration11/03-resolution-kinds/09-purchaseBuildingOrModule.md`) ──
//
// `releasePlacementDrag — kind: "technology", funding: "eventCard"`'s exact shape, one command
// over: the SAME parked `'building'`/`'module'` items and the SAME release path, forking on
// `PlacementDrag.funding`. APPEND-ONLY from here.

const FUNDED_BUILDING = cmd({
  '@type': 'PlayEventCard',
  player: 'p1',
  cards: [7],
  resolutions: [
    {
      key: 7,
      value: {
        '@kind': 'PurchaseBuildingOrModuleChoice',
        upgrade: { '@kind': 'Building', id: 'terran_barracks_2' },
        payment: EMPTY_PAYMENT,
      },
    },
  ],
})

describe('releasePlacementDrag — kind: "building", funding: "eventCard" (Iteration 11, M6b)', () => {
  beforeEach(() => {
    useConsoleStore.setState({ activeSeat: 'p1', mapLive: true, pendingConfirm: null, notices: [] })
    useLiveStore.getState().clear()
    useLiveToastStore.setState({ toasts: [] })
    useUiStore.setState({ dropTargets: {} })
    usePlacementStore.setState({ drag: null, pending: [] })
    useBuildStore.setState({ items: [parkedBuilding] })
    useBuildStagingStore.setState({ staged: { 'res-tarsonis-1': 2 } })
    seedCatalogAndCards()
    setLiveSession(null)
    setStagingDropElement(null)
    usePlacementStore.getState().startDrag({
      kind: 'building',
      placedItemId: parkedBuilding.id,
      buildingDefId: 'terran_barracks_2',
      label: 'Barracks',
      origin: { x: parkedBuilding.x, y: parkedBuilding.y },
      cost: { crystal: 2, gas: 0 },
      funding: 'eventCard',
    })
  })
  afterEach(() => {
    setStagingDropElement(null)
  })

  it('submits the PlayEventCard, with the payment substituted INSIDE the resolution', async () => {
    fakeParkingRect({ left: 0, top: 0, width: 100, height: 100 })
    useLiveStore.getState().setProjection({} as unknown as WirePlayerView, index())
    useLiveStore.getState().setLegal([FUNDED_BUILDING], 1, 'p1')
    const { session, submit } = fakeSession({ ok: true, events: [] })
    setLiveSession(session)

    await releasePlacementDrag(500, 500)

    expect(submit).toHaveBeenCalledTimes(1)
    const sent = submit.mock.calls[0]![0] as unknown as {
      '@type': string
      resolutions: { value: { upgrade: unknown; payment: unknown } }[]
    }
    expect(sent['@type']).toBe('PlayEventCard')
    expect(sent.resolutions[0]!.value.upgrade).toEqual({ '@kind': 'Building', id: 'terran_barracks_2' })
    expect(sent.resolutions[0]!.value.payment).toEqual(paymentOf([{ key: AREA_CARD, value: 2 }]))
    expect(useBuildStore.getState().items).toEqual([])
  })

  it('never falls back to the plain PurchaseBuildingOrModule when only THAT one is legal', async () => {
    fakeParkingRect({ left: 0, top: 0, width: 100, height: 100 })
    useLiveStore.getState().setProjection({} as unknown as WirePlayerView, index())
    useLiveStore.getState().setLegal([PURCHASE_BUILDING], 1, 'p1')
    const { session, submit } = fakeSession({ ok: true, events: [] })
    setLiveSession(session)

    await releasePlacementDrag(500, 500)

    expect(submit).not.toHaveBeenCalled()
    expect(useBuildStore.getState().items).toEqual([parkedBuilding])
  })
})

describe('releasePlacementDrag — kind: "building" with NO funding field (M6a regression)', () => {
  /** The byte-identical guard M13's own technology sibling has: with BOTH commands legal at once,
   *  an absent `funding` must still send the plain `PurchaseBuildingOrModule`. */
  it('defaults to the plain purchase path — an absent funding field is unchanged by M6b', async () => {
    useConsoleStore.setState({ activeSeat: 'p1', mapLive: true, pendingConfirm: null, notices: [] })
    useLiveStore.getState().clear()
    useLiveToastStore.setState({ toasts: [] })
    useUiStore.setState({ dropTargets: {} })
    usePlacementStore.setState({ drag: null, pending: [] })
    useBuildStore.setState({ items: [parkedBuilding] })
    useBuildStagingStore.setState({ staged: { 'res-tarsonis-1': 2 } })
    seedCatalogAndCards()
    setStagingDropElement(null)
    usePlacementStore.getState().startDrag({
      kind: 'building',
      placedItemId: parkedBuilding.id,
      buildingDefId: 'terran_barracks_2',
      label: 'Barracks',
      origin: { x: parkedBuilding.x, y: parkedBuilding.y },
      cost: { crystal: 2, gas: 0 },
      // no `funding` — exactly the shape every drag had before M6b
    })
    fakeParkingRect({ left: 0, top: 0, width: 100, height: 100 })
    useLiveStore.getState().setProjection({} as unknown as WirePlayerView, index())
    useLiveStore.getState().setLegal([PURCHASE_BUILDING, FUNDED_BUILDING], 1, 'p1')
    const { session, submit } = fakeSession({ ok: true, events: [] })
    setLiveSession(session)

    await releasePlacementDrag(500, 500)

    expect((submit.mock.calls[0]![0] as unknown as { '@type': string })['@type']).toBe('PurchaseBuildingOrModule')
    setStagingDropElement(null)
  })
})

// ── Iteration 11, M7: the granted-unit release (doc `.../iteration11/03-resolution-kinds/ ─────────
//    01-gainUnits.md` §5) ───────────────────────────────────────────────────────────────────────
// Own import line, own `describe` block at the BOTTOM of this file. Nothing above is touched.
import { grantedUnitDropId, submitGrantedUnitDrop } from '../../live/liveGestures'
import { uiEventCardId } from '../../live/projection/projectCatalog'
import type { DropTarget as UiDropTarget } from '../../state/uiStore'
import type { Rejection as WireRejection } from 'sc-console/core'

describe("releasePlacementDrag — kind: 'grantedUnit' (iteration 11 M7)", () => {
  const CARD = uiEventCardId(20)
  const gift = cmd({
    '@type': 'PlayEventCard',
    player: 'p1',
    cards: [20],
    resolutions: [{ key: 20, value: { '@kind': 'GainUnitsChoice', optionIndex: 1, planet: 'tarsonis', areaIndex: 1 } }],
  })

  beforeEach(() => {
    useConsoleStore.setState({ activeSeat: 'p1', mapLive: true, pendingConfirm: null, notices: [] })
    useLiveStore.getState().clear()
    useUiStore.setState({ dropTargets: {} })
    usePlacementStore.setState({ drag: null, pending: [] })
    // A parked build item is present ON PURPOSE: the assertions below prove this release never
    // touches the cart, which is only meaningful if there is a cart to touch.
    useBuildStore.setState({ items: [parked] })
    useBuildStagingStore.setState({ staged: { 'res-tarsonis-1': 2 } })
    seedCatalogAndCards()
    setLiveCameraController({ groundHitFromClient: () => ({ x: 0, z: 0 }) })
    setLiveSession(null)
    setPlacementGround({ x: 0, z: 0 })
    usePlacementStore.getState().startDrag({
      kind: 'grantedUnit',
      cardId: CARD,
      optionIndex: 1,
      label: '2× Zergling',
      unitDefIds: ['zerg_zergling', 'zerg_zergling'],
      origin: { x: 5, y: 6 },
    })
  })

  it('ends the drag and clears the ground ref, exactly like every other kind', async () => {
    await releasePlacementDrag(10, 20)
    expect(usePlacementStore.getState().drag).toBeNull()
    expect(getPlacementGround()).toBeNull()
  })

  it('a MISS sends nothing and, having taken nothing, restores nothing', async () => {
    const { session, submit } = fakeSession({ ok: true, events: [] })
    setLiveSession(session)
    await releasePlacementDrag(10, 20) // no registered targets → miss
    expect(submit).not.toHaveBeenCalled()
    expect(useBuildStore.getState().items).toEqual([parked])
  })

  it('on a HIT it hands the payload to the winning target’s own onDrop (the shared search, not a second commit path)', async () => {
    const onDrop = vi.fn<UiDropTarget['onDrop']>(() => {})
    useUiStore.getState().registerDropTarget(areaTarget({ onDrop }))
    await releasePlacementDrag(10, 20)
    expect(onDrop).toHaveBeenCalledTimes(1)
    expect(onDrop.mock.calls[0]![0]).toEqual({ kind: 'grantedUnit', id: grantedUnitDropId(CARD, 1) })
  })

  it('the payload it offers is the one the target’s own `accepts` is asked about', async () => {
    const accepts = vi.fn<UiDropTarget['accepts']>(() => true)
    useUiStore.getState().registerDropTarget(areaTarget({ accepts }))
    await releasePlacementDrag(10, 20)
    expect(accepts).toHaveBeenCalled()
    expect(accepts.mock.calls[0]![0]).toEqual({ kind: 'grantedUnit', id: grantedUnitDropId(CARD, 1) })
  })

  it('a target that REFUSES the payload is not a target at all — nothing is dropped on it', async () => {
    const onDrop = vi.fn()
    useUiStore.getState().registerDropTarget(areaTarget({ accepts: () => false, onDrop }))
    await releasePlacementDrag(10, 20)
    expect(onDrop).not.toHaveBeenCalled()
  })

  // ── 05-testing.md §3 M7's named assertion: the no-cart-item divergence ────────────────────────
  //
  // Every OTHER release in `placementDrag.ts` captures a `buildStore` cart entry and `restoreItem`s
  // it when the submit is rejected. A granted-unit tile is a `legal`-derived READ with no cart
  // entry behind it, so there is nothing to restore — the tile simply keeps rendering, because
  // `legal` still offers it. A restore path here would create a SECOND source of truth for a tile
  // that already has one.
  describe('a rejected submit rolls nothing back', () => {
    it('never calls buildStore.restoreItem, and never removes a cart item either', async () => {
      const restoreItem = vi.spyOn(useBuildStore.getState(), 'restoreItem')
      const removeItem = vi.spyOn(useBuildStore.getState(), 'removeItem')
      const rejection = { code: 'ILLEGAL', message: 'nope' } as unknown as WireRejection
      const { session, submit } = fakeSession({ ok: false, rejection } as unknown as SubmitResult)
      setLiveSession(session)
      useLiveStore.getState().setLegal([gift], 1, 'p1')
      // The REAL AreaMarkers `onDrop` body for this payload kind — so the submit genuinely runs.
      useUiStore
        .getState()
        .registerDropTarget(areaTarget({ onDrop: (p) => submitGrantedUnitDrop(p.id, 'tarsonis', 1) }))

      await releasePlacementDrag(10, 20)
      await Promise.resolve() // let the fire-and-forget submit settle

      expect(submit).toHaveBeenCalledTimes(1)
      expect(submit.mock.calls[0]![0]).toBe(gift) // the offered command, by reference
      expect(restoreItem).not.toHaveBeenCalled()
      expect(removeItem).not.toHaveBeenCalled()
      expect(useBuildStore.getState().items).toEqual([parked]) // the cart is exactly as it was
      restoreItem.mockRestore()
      removeItem.mockRestore()
    })

    it('leaves the worker staging untouched too — a grant is not paid for', async () => {
      const rejection = { code: 'ILLEGAL', message: 'nope' } as unknown as WireRejection
      const { session } = fakeSession({ ok: false, rejection } as unknown as SubmitResult)
      setLiveSession(session)
      useLiveStore.getState().setLegal([gift], 1, 'p1')
      useUiStore
        .getState()
        .registerDropTarget(areaTarget({ onDrop: (p) => submitGrantedUnitDrop(p.id, 'tarsonis', 1) }))

      await releasePlacementDrag(10, 20)
      await Promise.resolve()

      expect(useBuildStagingStore.getState().staged).toEqual({ 'res-tarsonis-1': 2 })
    })
  })

  it('stages no provisional PendingUnit — a branch can grant several units at one point', async () => {
    useUiStore.getState().registerDropTarget(areaTarget())
    await releasePlacementDrag(10, 20)
    expect(usePlacementStore.getState().pending).toEqual([])
  })
})

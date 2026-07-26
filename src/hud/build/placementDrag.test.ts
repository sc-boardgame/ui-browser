import { beforeEach, describe, expect, it, vi } from 'vitest'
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
import { DRAG_THRESHOLD_PX, isClickNotDrag, releasePlacementDrag, trackPlacementGround } from './placementDrag'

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

const u = (type: string, index: number): UnitId => ({ type, index })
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
      .setLegal([cmd({ '@type': 'BuildUnit', player: 'p1', unit: 'marine', areaIndex: 1, payment: [] })], 1)
    const { session, submit } = fakeSession({ ok: true, events: [] })
    setLiveSession(session)

    await releasePlacementDrag(10, 20)

    expect(submit).toHaveBeenCalledTimes(1)
    const sent = submit.mock.calls[0]![0] as unknown as { '@type': string; payment: unknown }
    expect(sent['@type']).toBe('BuildUnit')
    expect(sent.payment).toEqual([{ key: AREA_CARD, value: 2 }])
    expect(useBuildStore.getState().items).toEqual([]) // left the parking space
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
      .setLegal([cmd({ '@type': 'BuildUnit', player: 'p1', unit: 'marine', areaIndex: 1, payment: [] })], 1)
    const { session, submit } = fakeSession({ ok: true, events: [] })
    setLiveSession(session)

    await releasePlacementDrag(10, 20)

    const sent = submit.mock.calls[0]![0] as unknown as { payment: unknown }
    expect(sent.payment).toEqual([{ key: AREA_CARD, value: 2 }]) // NOT all 5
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
      .setLegal([cmd({ '@type': 'BuildUnit', player: 'p1', unit: 'marine', areaIndex: 1, payment: [] })], 1)
    const { session, submit } = fakeSession({ ok: true, events: [] })
    setLiveSession(session)

    await releasePlacementDrag(10, 20)

    const sent = submit.mock.calls[0]![0] as unknown as { payment: unknown }
    expect(sent.payment).toEqual([{ key: AREA_CARD, value: 2 }])
    expect(useBuildStagingStore.getState().staged).toEqual({ 'res-tarsonis-2': 4 })
  })

  it('LIVE-DEFECT FIX: staged INSUFFICIENT for cost → the item is restored and staging is untouched', async () => {
    useBuildStagingStore.setState({ staged: { 'res-tarsonis-1': 1 } }) // marine needs 2
    useUiStore.getState().registerDropTarget(areaTarget())
    useLiveStore.getState().setProjection(wireViewWithBuildFrame('tarsonis'), index())
    useLiveStore
      .getState()
      .setLegal([cmd({ '@type': 'BuildUnit', player: 'p1', unit: 'marine', areaIndex: 1, payment: [] })], 1)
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
      .setLegal([cmd({ '@type': 'BuildUnit', player: 'p1', unit: 'marine', areaIndex: 1, payment: [] })], 1)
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
    useLiveStore.getState().setLegal([], 1) // no legal BuildUnit at all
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
    useLiveStore.getState().setLegal([], 1) // no legal BuildUnit at all ⇒ 0 candidates at submit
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

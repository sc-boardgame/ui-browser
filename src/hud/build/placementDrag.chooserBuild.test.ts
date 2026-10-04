/**
 * sc-boardgame/ui-browser#136 — "when building workers they don't disappear from the staging area".
 *
 * Reported from a Brood War game where the player held three mineral resource tokens. The server
 * then offers each build twice (a worker-paid and a token-paid representative), the release could
 * not pick one, and the chooser opened. The release put the cart item back at once and the row the
 * player then picked was submitted verbatim: accepted, the worker was built, yet its staging piece
 * and the staged workers stayed put. These tests pin the release's outcome to the PICK: an accepted
 * pick keeps the item gone and consumes the staged payment it actually sent; a rejected or dismissed
 * one puts the item back with the staging untouched.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type {
  Command,
  PlayerView as WirePlayerView,
  ResourceCardId,
  SubmitResult,
} from 'sc-console/core'
import { EMPTY_PAYMENT, paymentOf } from 'sc-console/core'
import { useConsoleStore } from '../../console/consoleStore'
import { setLiveCameraController } from '../../live/cameraRegistry'
import { useBuildDragStore } from '../../live/buildDragStore'
import { useChooserStore } from '../../live/hud/chooserStore'
import { submitChosen } from '../../live/liveGestures'
import { useLiveStore } from '../../live/liveStore'
import { setLiveSession } from '../../live/sessionRegistry'
import type { ProjectionIndex } from '../../live/projection/projectView'
import { PLANET_ID_MAPPING } from '../../live/projection/planetIdMap'
import { useGameStore } from '../../state/gameStore'
import { planetId, unitDefId } from '../../engine/types'
import type { BuildingTrack, ResourceCardState } from '../../engine/types'
import { useBuildStagingStore } from '../../state/buildStagingStore'
import { setPlacementGround, usePlacementStore } from '../../state/placementStore'
import { useUiStore } from '../../state/uiStore'
import type { DropTarget } from '../../state/uiStore'
import { useBuildStore } from './buildStore'
import type { PlacedItem } from './buildComposition'
import { setStagingDropElement } from './stagingDropTarget'
import { releasePlacementDrag } from './placementDrag'

const cmd = (o: Record<string, unknown>): Command => o as unknown as Command

const AREA_CARD: ResourceCardId = {
  '@kind': 'AreaResourceCardId',
  planet: 'tarsonis',
  areaIndex: 0,
}

function index(): ProjectionIndex {
  return {
    unitsByGroup: new Map(),
    uiRouteByRouteId: new Map(),
    routeIdByUiRoute: new Map(),
    planetIdMap: PLANET_ID_MAPPING,
    layout: {} as ProjectionIndex['layout'],
    resourceCardIdByUiId: new Map<string, ResourceCardId>([['res-tarsonis-1', AREA_CARD]]),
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

const MARINE_TRACKS: BuildingTrack[] = [
  {
    track: 'FIRST',
    buildingName: 'Barracks',
    units: [
      { unitDefId: unitDefId('marine'), name: 'Marine', cost: { crystal: 2, gas: 0 }, level: 1 },
    ],
  },
]

const CRYSTAL_CARDS: ResourceCardState[] = [
  {
    id: 'res-tarsonis-1',
    planetId: planetId('tarsonis'),
    areaIndex: 0,
    type: 'crystal',
    value: 0,
    art: '',
    workersPlaced: 0,
  },
]

function fakeSession(result: SubmitResult) {
  const submit = vi.fn(async (_cmd: Command | Record<string, unknown>) => result)
  setLiveSession({ submit } as never)
  return submit
}

/** Let the release run up to the point where it waits on the chooser. */
async function settle(): Promise<void> {
  for (let i = 0; i < 5; i++) await Promise.resolve()
}

const REJECTED = {
  ok: false,
  rejection: { '@kind': 'InsufficientWorkers', rule: 'BLD-BG-020' },
} as unknown as SubmitResult

const ORDER = { owner: 'p1', type: 'BUILD', special: false, index: 0 }

// The two representatives the server offered in the reported game: same build, one paid by a
// worker on the permanent resource, one by a mineral token.
const WORKER_PAID = cmd({
  '@type': 'BuildWorkers',
  player: 'p1',
  order: ORDER,
  count: 1,
  payment: paymentOf([
    { key: { '@kind': 'PermanentResourceId', owner: 'p1', index: 0 } as never, value: 1 },
  ]),
  useSpecialDiscount: false,
})
const TOKEN_PAID = cmd({
  '@type': 'BuildWorkers',
  player: 'p1',
  order: ORDER,
  count: 1,
  payment: paymentOf([], [{ key: 'MINERAL', value: 1 }]),
  useSpecialDiscount: false,
})

const parkedWorker: PlacedItem = { id: 'placed-w1', kind: 'worker', x: 0.3, y: 0.7 }

describe('releasePlacementDrag — a worker build whose candidates differ only in payment (#136)', () => {
  beforeEach(() => {
    useConsoleStore.setState({ activeSeat: 'p1', mapLive: true, pendingConfirm: null, notices: [] })
    useLiveStore.getState().clear()
    useChooserStore.setState({ request: null })
    useUiStore.setState({ dropTargets: {} })
    usePlacementStore.setState({ drag: null, pending: [] })
    useBuildStore.setState({ items: [parkedWorker] })
    useBuildStagingStore.setState({ staged: { 'res-tarsonis-1': 3 } })
    useGameStore.setState((s) => ({
      localPlayer: { ...s.localPlayer, resourceCards: CRYSTAL_CARDS },
    }))
    setStagingDropElement({
      getBoundingClientRect: () => ({ left: 0, top: 0, width: 100, height: 100 }),
    } as never)
    useLiveStore.getState().setProjection({} as unknown as WirePlayerView, index())
    useLiveStore.getState().setLegal([WORKER_PAID, TOKEN_PAID], 1, 'p1')
    usePlacementStore.getState().startDrag({
      kind: 'worker',
      placedItemId: parkedWorker.id,
      label: 'Worker',
      origin: { x: parkedWorker.x, y: parkedWorker.y },
      cost: { crystal: 1, gas: 0 },
    })
  })
  afterEach(() => {
    setStagingDropElement(null)
    setLiveSession(null)
  })

  it('an accepted build removes the worker from the staging and consumes the staged payment', async () => {
    const submit = fakeSession({ ok: true, events: [] })

    const release = releasePlacementDrag(500, 500)
    await settle()
    // However the two candidates are resolved, the build goes through: straight away, or after the
    // player picks a row in the chooser.
    const request = useChooserStore.getState().request
    if (request) submitChosen(request.candidates[0]!)
    await release

    expect(submit).toHaveBeenCalledTimes(1)
    const sent = submit.mock.calls[0]![0] as unknown as { payment: unknown }
    expect(sent.payment).toEqual(paymentOf([{ key: AREA_CARD, value: 1 }])) // the STAGED worker pays
    expect(useBuildStore.getState().items).toEqual([])
    expect(useBuildStagingStore.getState().staged).toEqual({ 'res-tarsonis-1': 2 })
  })
})

// ── the chooser fallback itself, on its realistic trigger ───────────────────────────────────────
//
// A tech-required unit can be offered with alternative `destroys` sets (doc 13 §5.4), which no
// payment rule resolves: the player has to pick one. The release now settles on that pick.

const parkedMarine: PlacedItem = {
  id: 'placed-m1',
  kind: 'unit',
  unitDefId: 'marine',
  x: 0.3,
  y: 0.7,
}

const DESTROYS_A = cmd({
  '@type': 'BuildUnit',
  player: 'p1',
  unit: 'marine',
  areaIndex: 1,
  destroys: ['a'],
  payment: EMPTY_PAYMENT,
})
const DESTROYS_B = cmd({
  '@type': 'BuildUnit',
  player: 'p1',
  unit: 'marine',
  areaIndex: 1,
  destroys: ['b'],
  payment: EMPTY_PAYMENT,
})

function areaTarget(): DropTarget {
  return {
    id: 'tarsonis#area1',
    kind: 'planet',
    worldAnchor: { x: 0, y: 0, z: 0 },
    planetId: 'tarsonis',
    areaIndex: 1,
    accepts: () => true,
    onDrop: () => {},
  }
}

describe('releasePlacementDrag — a build that needs the chooser (#136)', () => {
  beforeEach(() => {
    useConsoleStore.setState({ activeSeat: 'p1', mapLive: true, pendingConfirm: null, notices: [] })
    useLiveStore.getState().clear()
    useChooserStore.setState({ request: null })
    useUiStore.setState({ dropTargets: {} })
    usePlacementStore.setState({ drag: null, pending: [] })
    useBuildStore.setState({ items: [parkedMarine] })
    useBuildStagingStore.setState({ staged: { 'res-tarsonis-1': 3 } })
    useGameStore.setState((s) => ({
      catalog: { ...s.catalog, buildTracks: { ...s.catalog.buildTracks, terran: MARINE_TRACKS } },
      localPlayer: { ...s.localPlayer, resourceCards: CRYSTAL_CARDS },
    }))
    useBuildDragStore.getState().setActive('marine')
    setLiveCameraController({ groundHitFromClient: () => ({ x: 0, z: 0 }) })
    setPlacementGround({ x: 0, z: 0 })
    useUiStore.getState().registerDropTarget(areaTarget())
    useLiveStore.getState().setProjection(wireViewWithBuildFrame('tarsonis'), index())
    useLiveStore.getState().setLegal([DESTROYS_A, DESTROYS_B], 1, 'p1')
    usePlacementStore.getState().startDrag({
      kind: 'unit',
      placedItemId: parkedMarine.id,
      unitDefId: 'marine',
      label: 'Marine',
      origin: { x: parkedMarine.x, y: parkedMarine.y },
    })
  })
  afterEach(() => {
    setLiveSession(null)
    setLiveCameraController(null)
  })

  it('offers the candidates already carrying the staged payment, and waits for the pick', async () => {
    const submit = fakeSession({ ok: true, events: [] })

    const release = releasePlacementDrag(10, 20)
    await settle()

    const request = useChooserStore.getState().request
    expect(request?.candidates).toHaveLength(2)
    for (const c of request!.candidates) {
      expect((c as unknown as { payment: unknown }).payment).toEqual(
        paymentOf([{ key: AREA_CARD, value: 2 }]),
      )
    }
    expect(submit).not.toHaveBeenCalled()
    expect(useBuildStore.getState().items).toEqual([]) // in flight, not back in the staging yet

    useChooserStore.getState().close()
    await release
  })

  it('an ACCEPTED pick submits the picked build with the staged payment, keeps the item gone and consumes the staging', async () => {
    const submit = fakeSession({ ok: true, events: [] })

    const release = releasePlacementDrag(10, 20)
    await settle()
    submitChosen(useChooserStore.getState().request!.candidates[1]!)
    await release

    expect(submit).toHaveBeenCalledTimes(1)
    const sent = submit.mock.calls[0]![0] as unknown as { destroys: string[]; payment: unknown }
    expect(sent.destroys).toEqual(['b'])
    expect(sent.payment).toEqual(paymentOf([{ key: AREA_CARD, value: 2 }]))
    expect(useBuildStore.getState().items).toEqual([])
    expect(useBuildStagingStore.getState().staged).toEqual({ 'res-tarsonis-1': 1 })
    expect(useChooserStore.getState().request).toBeNull()
  })

  it('a REJECTED pick puts the item back and leaves the staging untouched', async () => {
    fakeSession(REJECTED)

    const release = releasePlacementDrag(10, 20)
    await settle()
    submitChosen(useChooserStore.getState().request!.candidates[0]!)
    await release

    expect(useBuildStore.getState().items).toEqual([parkedMarine])
    expect(useBuildStagingStore.getState().staged).toEqual({ 'res-tarsonis-1': 3 })
  })

  it('a DISMISSED chooser submits nothing, puts the item back and leaves the staging untouched', async () => {
    const submit = fakeSession({ ok: true, events: [] })

    const release = releasePlacementDrag(10, 20)
    await settle()
    useChooserStore.getState().close() // outside click / Escape
    await release

    expect(submit).not.toHaveBeenCalled()
    expect(useBuildStore.getState().items).toEqual([parkedMarine])
    expect(useBuildStagingStore.getState().staged).toEqual({ 'res-tarsonis-1': 3 })
  })

  it('NOT ENOUGH staged for the cost → no chooser, nothing submitted, item back', async () => {
    useBuildStagingStore.setState({ staged: { 'res-tarsonis-1': 1 } }) // marine costs 2
    const submit = fakeSession({ ok: true, events: [] })

    await releasePlacementDrag(10, 20)

    expect(useChooserStore.getState().request).toBeNull()
    expect(submit).not.toHaveBeenCalled()
    expect(useBuildStore.getState().items).toEqual([parkedMarine])
  })
})

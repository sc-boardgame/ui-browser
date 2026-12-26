/**
 * `placementDrag` × M2 — doc `.../iteration13/05-testing.md` §3.3's per-system row:
 *
 * > `placementDrag` | on `pointercancel`: nothing submitted, `placementStore.drag` cleared, no
 * > `consume()`.
 *
 * `cancelPlacementDrag` is the `pointercancel` body `BuildDragContext`/`EventCardStaging` route to,
 * and it is `releasePlacementDrag`'s preamble WITHOUT the `drag.kind` dispatch. Its whole risk is
 * that someone "simplifies" it into `releasePlacementDrag(x, y)` with the last-known coordinates —
 * which would submit a real `BuildUnit`/`PurchaseTechnology`/`PlayEventCard` for a gesture the
 * browser took away. Every assertion below is therefore about something NOT happening, with the
 * world arranged so that the corresponding release WOULD happen: a live session, an accepting area
 * target under the pointer, a staged payment sufficient for the cost, and a real cart entry.
 *
 * Node environment (no `// @vitest-environment jsdom`), matching `placementDrag.test.ts` — this is
 * the store/submit half of the module, which needs no DOM.
 */
import { NO_PAYMENT } from 'sc-console/core'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { Command, PlayerView as WirePlayerView, SubmitResult } from 'sc-console/core'
import { useConsoleStore } from '../../console/consoleStore'
import { setLiveCameraController } from '../../live/cameraRegistry'
import { useBuildDragStore } from '../../live/buildDragStore'
import { useLiveStore } from '../../live/liveStore'
import { setLiveSession } from '../../live/sessionRegistry'
import { PLANET_ID_MAPPING } from '../../live/projection/planetIdMap'
import type { ProjectionIndex } from '../../live/projection/projectView'
import { useGameStore } from '../../state/gameStore'
import { planetId, unitDefId } from '../../engine/types'
import type { BuildingTrack, ResourceCardState } from '../../engine/types'
import { useBuildStagingStore } from '../../state/buildStagingStore'
import {
  getPlacementGround,
  setPlacementGround,
  usePlacementStore,
} from '../../state/placementStore'
import { useUiStore } from '../../state/uiStore'
import type { DropTarget } from '../../state/uiStore'
import { useBuildStore } from './buildStore'
import type { PlacedItem } from './buildComposition'
import { cancelPlacementDrag, releasePlacementDrag } from './placementDrag'

const cmd = (o: Record<string, unknown>): Command => o as unknown as Command

const parked: PlacedItem = { id: 'item-1', kind: 'unit', unitDefId: 'marine', x: 0.5, y: 0.5 }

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

function index(): ProjectionIndex {
  return {
    unitsByGroup: new Map(),
    uiRouteByRouteId: new Map(),
    routeIdByUiRoute: new Map(),
    planetIdMap: PLANET_ID_MAPPING,
    layout: {} as ProjectionIndex['layout'],
    resourceCardIdByUiId: new Map([['res-tarsonis-1', 'wire-res-1' as never]]),
    baseIdByUiBase: new Map(),
    transportIdByUiMarker: new Map(),
  }
}

function buildFrameView(): WirePlayerView {
  return {
    player: 'p1',
    state: {
      players: [{ key: 'p1', value: { faction: 'RAYNOR' } }],
      flow: { stack: [{ '@kind': 'BuildFrame', planet: 'tarsonis' }] },
    },
  } as unknown as WirePlayerView
}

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

function fakeSession(result: SubmitResult) {
  const submit = vi.fn(async (_cmd: Command | Record<string, unknown>) => result)
  return { session: { submit } as never, submit }
}

/** The world arranged so a RELEASE at (10, 20) would submit: live seat, projected build frame, a
 *  legal `BuildUnit`, an accepting area target, a staged crystal, a cart entry, a camera. */
function armAGenuineRelease(): ReturnType<typeof fakeSession> {
  useConsoleStore.setState({ activeSeat: 'p1', mapLive: true, pendingConfirm: null, notices: [] })
  useLiveStore.getState().clear()
  useUiStore.setState({ dropTargets: {} })
  useUiStore.getState().registerDropTarget(areaTarget())
  useLiveStore.getState().setProjection(buildFrameView(), index())
  useLiveStore.getState().setLegal(
    [
      cmd({
        '@type': 'BuildUnit',
        player: 'p1',
        unit: 'marine',
        areaIndex: 1,
        payment: NO_PAYMENT,
      }),
    ],
    1,
    'p1',
  )
  useGameStore.setState((s) => ({
    catalog: { ...s.catalog, buildTracks: { ...s.catalog.buildTracks, terran: MARINE_TRACKS } },
    localPlayer: { ...s.localPlayer, resourceCards: CRYSTAL_CARDS },
  }))
  useBuildStore.setState({ items: [parked] })
  useBuildStagingStore.setState({ staged: { 'res-tarsonis-1': 2 } })
  useBuildDragStore.getState().setActive('marine')
  setLiveCameraController({ groundHitFromClient: () => ({ x: 0, z: 0 }) })
  setPlacementGround({ x: 0, z: 0 })
  usePlacementStore.setState({ drag: null, pending: [] })
  usePlacementStore.getState().startDrag({
    kind: 'unit',
    placedItemId: parked.id,
    unitDefId: 'marine',
    label: 'Marine',
    origin: { x: parked.x, y: parked.y },
  })
  const made = fakeSession({ ok: true, events: [] })
  setLiveSession(made.session)
  return made
}

beforeEach(() => {
  setLiveSession(null)
})

describe('cancelPlacementDrag — the shared preamble, and NOTHING else', () => {
  it('clears placementStore.drag, the ground ref and the AreaMarkers highlight', () => {
    armAGenuineRelease()
    expect(usePlacementStore.getState().drag).not.toBeNull()

    cancelPlacementDrag()

    expect(usePlacementStore.getState().drag).toBeNull()
    expect(getPlacementGround()).toBeNull()
    expect(useBuildDragStore.getState().activeUnitDefId).toBeNull()
  })

  it('submits NOTHING, even with a legal BuildUnit on offer and the pointer over a valid area', async () => {
    const { submit } = armAGenuineRelease()

    cancelPlacementDrag()
    // Give any accidental promise chain a turn to run before asserting.
    await Promise.resolve()

    expect(submit).not.toHaveBeenCalled()
  })

  it('does not consume the staged payment', () => {
    armAGenuineRelease()
    const stagedBefore = { ...useBuildStagingStore.getState().staged }

    cancelPlacementDrag()

    expect(useBuildStagingStore.getState().staged).toEqual(stagedBefore)
  })

  it('leaves the staged piece exactly where it was — no removeItem, so nothing to restore', () => {
    armAGenuineRelease()

    cancelPlacementDrag()

    expect(useBuildStore.getState().items).toEqual([parked])
  })

  it('adds no provisional pending unit to the map', () => {
    armAGenuineRelease()

    cancelPlacementDrag()

    expect(usePlacementStore.getState().pending).toEqual([])
  })

  it("is safe with no drag in flight, mirroring releasePlacementDrag's own contract", () => {
    usePlacementStore.setState({ drag: null, pending: [] })
    expect(() => cancelPlacementDrag()).not.toThrow()
    expect(usePlacementStore.getState().drag).toBeNull()
  })

  it('is idempotent — a second call changes nothing', () => {
    armAGenuineRelease()
    cancelPlacementDrag()
    const items = useBuildStore.getState().items
    cancelPlacementDrag()
    expect(useBuildStore.getState().items).toEqual(items)
    expect(usePlacementStore.getState().drag).toBeNull()
  })

  // The control. Without it the six assertions above could pass against a world in which nothing
  // would ever have been submitted anyway.
  it('CONTROL — the same world, released instead of cancelled, DOES submit', async () => {
    const { submit } = armAGenuineRelease()

    await releasePlacementDrag(10, 20)

    expect(submit).toHaveBeenCalledTimes(1)
  })
})

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { useUiStore } from '../state/uiStore'
import type { DropTarget } from '../state/uiStore'
import { setLiveCameraController } from './cameraRegistry'
import {
  BUILD_DROP_RADIUS,
  resolveBasePlacementTarget,
  resolveBuildPlacementTarget,
  resolveTransportPlacementTarget,
} from './buildDrop'

function makeTarget(over: Partial<DropTarget> & { id: string }): DropTarget {
  return {
    kind: 'planet',
    worldAnchor: { x: 0, y: 0, z: 0 },
    accepts: () => true,
    onDrop: () => {},
    ...over,
  }
}

// [Iteration 14, M2] The `describe('handleBuildUnitDrop', ...)` block that used to live here is
// deleted along with the function itself (`buildDrop.ts`'s own M2 note) — its one caller,
// `BuildableUnits.tsx`, no longer exists.

// ── Iteration 4, item 5 (doc .../iteration4/04 §5.1) ─────────────────────────────────────────
//
// `resolveBuildPlacementTarget` runs the SAME search as `handleBuildUnitDrop` but returns the
// resolution instead of invoking `onDrop` — one search, two callers. These cases pin both halves
// of that: the shared search behaviour, and the descriptive fields the placement path needs.

describe('resolveBuildPlacementTarget', () => {
  beforeEach(() => {
    useUiStore.setState({ dropTargets: {} })
    setLiveCameraController(null)
  })
  afterEach(() => {
    setLiveCameraController(null)
  })

  const area = (over: Partial<DropTarget> & { id: string }): DropTarget =>
    makeTarget({ planetId: 'tarsonis', areaIndex: 0, ...over })

  it('returns null when no camera controller is registered', () => {
    useUiStore.getState().registerDropTarget(area({ id: 'tarsonis#area0' }))
    expect(resolveBuildPlacementTarget('marine', 10, 20)).toBeNull()
  })

  it('returns null when the ground raycast misses (off-map)', () => {
    setLiveCameraController({ groundHitFromClient: () => null })
    useUiStore.getState().registerDropTarget(area({ id: 'tarsonis#area0' }))
    expect(resolveBuildPlacementTarget('marine', 10, 20)).toBeNull()
  })

  it('reports the nearest accepting target, its planet/area, and the raw ground hit', () => {
    setLiveCameraController({ groundHitFromClient: () => ({ x: 1.5, z: -2.5 }) })
    useUiStore.getState().registerDropTarget(
      area({ id: 'tarsonis#area0', worldAnchor: { x: 1.5, y: 0, z: -3.4 }, areaIndex: 0 }),
    )
    useUiStore.getState().registerDropTarget(
      area({ id: 'tarsonis#area1', worldAnchor: { x: 1.5, y: 0, z: -2.6 }, areaIndex: 1 }),
    )

    expect(resolveBuildPlacementTarget('marine', 10, 20)).toEqual({
      targetId: 'tarsonis#area1',
      uiPlanetId: 'tarsonis',
      areaIndex: 1,
      // the RAW world hit, not the target's anchor — the pending unit renders where the player
      // actually released, not re-centred on the area
      ground: { x: 1.5, z: -2.5 },
    })
  })

  // ── Iteration 4 follow-up bug fix (docs .../iteration4/`08-deviations.md`) ─────────────────
  //
  // A parked unit is now always draggable regardless of legality. `accepts()` for an area target
  // routes through `liveAcceptsBuildDrop` → `matchBuildUnitDrop` — the SAME legality check
  // `submitBuildPlacement` runs afterwards — so filtering candidates through `accepts()` here made
  // an illegal drop resolve to `null` BEFORE `submitBuildPlacement` ever ran, which is exactly why
  // its `candidates.length === 0` toast could never fire. These are the regression guard.

  it('REGRESSION: resolves the nearest area target even when its accepts() rejects the payload — legality is deferred to submitBuildPlacement', () => {
    setLiveCameraController({ groundHitFromClient: () => ({ x: 0, z: 0 }) })
    useUiStore.getState().registerDropTarget(
      area({ id: 'tarsonis#area0', worldAnchor: { x: 0.1, y: 0, z: 0 }, accepts: () => false }),
    )
    expect(resolveBuildPlacementTarget('marine', 10, 20)).toEqual({
      targetId: 'tarsonis#area0',
      uiPlanetId: 'tarsonis',
      areaIndex: 0,
      ground: { x: 0, z: 0 },
    })
  })

  it('REGRESSION: resolves even when EVERY registered target rejects the payload (no active Build order at all)', () => {
    setLiveCameraController({ groundHitFromClient: () => ({ x: 0, z: 0 }) })
    useUiStore.getState().registerDropTarget(
      area({ id: 'tarsonis#area0', worldAnchor: { x: 0.1, y: 0, z: 0 }, accepts: () => false }),
    )
    useUiStore.getState().registerDropTarget(
      area({ id: 'tarsonis#area1', worldAnchor: { x: 0.5, y: 0, z: 0 }, areaIndex: 1, accepts: () => false }),
    )
    expect(resolveBuildPlacementTarget('marine', 10, 20)?.targetId).toBe('tarsonis#area0')
  })

  it('never calls accepts() at all — nearest-by-distance wins regardless of what it would have answered', () => {
    setLiveCameraController({ groundHitFromClient: () => ({ x: 0, z: 0 }) })
    const accepts = vi.fn(() => false)
    useUiStore.getState().registerDropTarget(area({ id: 'tarsonis#area0', accepts }))
    resolveBuildPlacementTarget('siegetank', 10, 20)
    expect(accepts).not.toHaveBeenCalled()
  })

  it('returns null when every target is outside the snap radius (accepting or not — distance still gates)', () => {
    setLiveCameraController({ groundHitFromClient: () => ({ x: 0, z: 0 }) })
    useUiStore.getState().registerDropTarget(
      area({ id: 'tarsonis#area0', worldAnchor: { x: BUILD_DROP_RADIUS * 10, y: 0, z: 0 } }),
    )
    expect(resolveBuildPlacementTarget('marine', 10, 20)).toBeNull()
  })

  it('returns null on genuinely empty space — no drop target registered at all is still a silent snap-back', () => {
    setLiveCameraController({ groundHitFromClient: () => ({ x: 0, z: 0 }) })
    expect(resolveBuildPlacementTarget('marine', 10, 20)).toBeNull()
  })

  it('returns null for an accepting NON-area target (no planetId/areaIndex) rather than guessing', () => {
    setLiveCameraController({ groundHitFromClient: () => ({ x: 0, z: 0 }) })
    useUiStore.getState().registerDropTarget(
      makeTarget({ id: 'route-tarsonis-braken', worldAnchor: { x: 0, y: 0, z: 0 } }),
    )
    expect(resolveBuildPlacementTarget('marine', 10, 20)).toBeNull()
  })

  // [Iteration 14, M2] The 'agrees with handleBuildUnitDrop about WHICH target wins' case that
  // used to close this describe block is deleted with the function it called.
  // `describe('resolveBasePlacementTarget', ...)`'s own "agrees with resolveBuildPlacementTarget"
  // case (below) still pins the "one search, two callers" property for the two callers that remain.
})

// ── Iteration 5, Stream 8 part C (doc 09 §4): parked-base release → planet area ────────────────
//
// `resolveBasePlacementTarget` is a thin, honestly-named wrapper around the SAME shared search
// `resolveBuildPlacementTarget` uses (`findBuildDropTarget(..., false)`) — a base has no
// `unitDefId` to pass, but that parameter is only ever read on the `requireAccepts: true` branch
// neither caller here takes. These pin: it finds the same kind of target (structural, area-only,
// never `accepts()`), and it agrees with `resolveBuildPlacementTarget` about which target wins
// when both would resolve the exact same release.

describe('resolveBasePlacementTarget', () => {
  beforeEach(() => {
    useUiStore.setState({ dropTargets: {} })
    setLiveCameraController(null)
  })
  afterEach(() => {
    setLiveCameraController(null)
  })

  const area = (over: Partial<DropTarget> & { id: string }): DropTarget =>
    makeTarget({ planetId: 'tarsonis', areaIndex: 0, ...over })

  it('returns null when no camera controller is registered', () => {
    useUiStore.getState().registerDropTarget(area({ id: 'tarsonis#area0' }))
    expect(resolveBasePlacementTarget(10, 20)).toBeNull()
  })

  it('returns null when the ground raycast misses (off-map)', () => {
    setLiveCameraController({ groundHitFromClient: () => null })
    useUiStore.getState().registerDropTarget(area({ id: 'tarsonis#area0' }))
    expect(resolveBasePlacementTarget(10, 20)).toBeNull()
  })

  it('reports the nearest area target, its planet/area, and the raw ground hit', () => {
    setLiveCameraController({ groundHitFromClient: () => ({ x: 1.5, z: -2.5 }) })
    useUiStore.getState().registerDropTarget(
      area({ id: 'tarsonis#area0', worldAnchor: { x: 1.5, y: 0, z: -3.4 }, areaIndex: 0 }),
    )
    useUiStore.getState().registerDropTarget(
      area({ id: 'tarsonis#area1', worldAnchor: { x: 1.5, y: 0, z: -2.6 }, areaIndex: 1 }),
    )

    expect(resolveBasePlacementTarget(10, 20)).toEqual({
      targetId: 'tarsonis#area1',
      uiPlanetId: 'tarsonis',
      areaIndex: 1,
      ground: { x: 1.5, z: -2.5 },
    })
  })

  it('resolves even when accepts() would reject the payload — legality is deferred to submitBuildBasePlacement', () => {
    setLiveCameraController({ groundHitFromClient: () => ({ x: 0, z: 0 }) })
    useUiStore.getState().registerDropTarget(
      area({ id: 'tarsonis#area0', worldAnchor: { x: 0.1, y: 0, z: 0 }, accepts: () => false }),
    )
    expect(resolveBasePlacementTarget(10, 20)).toEqual({
      targetId: 'tarsonis#area0',
      uiPlanetId: 'tarsonis',
      areaIndex: 0,
      ground: { x: 0, z: 0 },
    })
  })

  it('never calls accepts() at all', () => {
    setLiveCameraController({ groundHitFromClient: () => ({ x: 0, z: 0 }) })
    const accepts = vi.fn(() => false)
    useUiStore.getState().registerDropTarget(area({ id: 'tarsonis#area0', accepts }))
    resolveBasePlacementTarget(10, 20)
    expect(accepts).not.toHaveBeenCalled()
  })

  it('returns null for a non-area target (a route snappoint) rather than guessing', () => {
    setLiveCameraController({ groundHitFromClient: () => ({ x: 0, z: 0 }) })
    useUiStore.getState().registerDropTarget(
      makeTarget({ id: 'route-tarsonis-braken', worldAnchor: { x: 0, y: 0, z: 0 } }),
    )
    expect(resolveBasePlacementTarget(10, 20)).toBeNull()
  })

  it('returns null on genuinely empty space', () => {
    setLiveCameraController({ groundHitFromClient: () => ({ x: 0, z: 0 }) })
    expect(resolveBasePlacementTarget(10, 20)).toBeNull()
  })

  it('agrees with resolveBuildPlacementTarget about which target wins — the shared search, two callers', () => {
    setLiveCameraController({ groundHitFromClient: () => ({ x: 0, z: 0 }) })
    useUiStore.getState().registerDropTarget(
      area({ id: 'tarsonis#area0', worldAnchor: { x: 1, y: 0, z: 0 } }),
    )
    useUiStore.getState().registerDropTarget(
      area({ id: 'braken#area0', worldAnchor: { x: 2.4, y: 0, z: 0 }, planetId: 'braken' }),
    )

    expect(resolveBasePlacementTarget(10, 20)?.targetId).toBe('tarsonis#area0')
    expect(resolveBuildPlacementTarget('marine', 10, 20)?.targetId).toBe('tarsonis#area0')
  })
})

// ── Iteration 4 follow-up (doc 04 §8): parked-transport release → route/z-axis snappoint ───────
//
// `resolveTransportPlacementTarget` mirrors `resolveBuildPlacementTarget`'s "structural filter,
// never accepts()" property, but keys candidacy on `routeId` (RouteMarkers.tsx's snappoint
// targets) instead of `planetId`/`areaIndex` (AreaMarkers.tsx's area targets).

describe('resolveTransportPlacementTarget', () => {
  beforeEach(() => {
    useUiStore.setState({ dropTargets: {} })
    setLiveCameraController(null)
  })
  afterEach(() => {
    setLiveCameraController(null)
  })

  const route = (over: Partial<DropTarget> & { id: string }): DropTarget =>
    makeTarget({ routeId: over.id, ...over })

  it('returns null when no camera controller is registered', () => {
    useUiStore.getState().registerDropTarget(route({ id: 'route-tarsonis-braken' }))
    expect(resolveTransportPlacementTarget(10, 20)).toBeNull()
  })

  it('returns null when the ground raycast misses (off-map)', () => {
    setLiveCameraController({ groundHitFromClient: () => null })
    useUiStore.getState().registerDropTarget(route({ id: 'route-tarsonis-braken' }))
    expect(resolveTransportPlacementTarget(10, 20)).toBeNull()
  })

  it('reports the nearest route target’s ui route id and the raw ground hit', () => {
    setLiveCameraController({ groundHitFromClient: () => ({ x: 1.5, z: -2.5 }) })
    useUiStore.getState().registerDropTarget(
      route({ id: 'route-tarsonis-braken', worldAnchor: { x: 1.5, y: 0, z: -3.4 } }),
    )
    useUiStore.getState().registerDropTarget(
      route({ id: 'route-tarsonis-halcyon', worldAnchor: { x: 1.5, y: 0, z: -2.6 } }),
    )

    expect(resolveTransportPlacementTarget(10, 20)).toEqual({
      targetId: 'route-tarsonis-halcyon',
      uiRouteId: 'route-tarsonis-halcyon',
      ground: { x: 1.5, z: -2.5 },
    })
  })

  it('resolves a Z-AXIS snappoint identically to a normal route (same routeId contract)', () => {
    setLiveCameraController({ groundHitFromClient: () => ({ x: 0, z: 0 }) })
    useUiStore.getState().registerDropTarget(
      route({ id: 'zaxis-tarsonis-U', worldAnchor: { x: 0.1, y: 0, z: 0 } }),
    )
    expect(resolveTransportPlacementTarget(10, 20)).toEqual({
      targetId: 'zaxis-tarsonis-U',
      uiRouteId: 'zaxis-tarsonis-U',
      ground: { x: 0, z: 0 },
    })
  })

  it('never calls accepts() at all — nearest-by-distance wins regardless of what it would answer', () => {
    setLiveCameraController({ groundHitFromClient: () => ({ x: 0, z: 0 }) })
    const accepts = vi.fn(() => false)
    useUiStore.getState().registerDropTarget(route({ id: 'route-tarsonis-braken', accepts }))
    resolveTransportPlacementTarget(10, 20)
    expect(accepts).not.toHaveBeenCalled()
  })

  it('returns null for a target with no routeId (a planet area) rather than guessing', () => {
    setLiveCameraController({ groundHitFromClient: () => ({ x: 0, z: 0 }) })
    useUiStore.getState().registerDropTarget(
      makeTarget({ id: 'tarsonis#area0', planetId: 'tarsonis', areaIndex: 0 }),
    )
    expect(resolveTransportPlacementTarget(10, 20)).toBeNull()
  })

  it('returns null when every route target is outside the snap radius', () => {
    setLiveCameraController({ groundHitFromClient: () => ({ x: 0, z: 0 }) })
    useUiStore.getState().registerDropTarget(
      route({ id: 'route-tarsonis-braken', worldAnchor: { x: BUILD_DROP_RADIUS * 10, y: 0, z: 0 } }),
    )
    expect(resolveTransportPlacementTarget(10, 20)).toBeNull()
  })

  it('returns null on genuinely empty space — no drop target registered at all', () => {
    setLiveCameraController({ groundHitFromClient: () => ({ x: 0, z: 0 }) })
    expect(resolveTransportPlacementTarget(10, 20)).toBeNull()
  })
})

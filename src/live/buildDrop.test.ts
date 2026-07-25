import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { useUiStore } from '../state/uiStore'
import type { DropTarget } from '../state/uiStore'
import { setLiveCameraController } from './cameraRegistry'
import { BUILD_DROP_RADIUS, handleBuildUnitDrop, resolveBuildPlacementTarget } from './buildDrop'

function makeTarget(over: Partial<DropTarget> & { id: string }): DropTarget {
  return {
    kind: 'planet',
    worldAnchor: { x: 0, y: 0, z: 0 },
    accepts: () => true,
    onDrop: () => {},
    ...over,
  }
}

describe('handleBuildUnitDrop', () => {
  beforeEach(() => {
    useUiStore.setState({ dropTargets: {} })
    setLiveCameraController(null)
  })
  afterEach(() => {
    setLiveCameraController(null)
  })

  it('is a no-op when no camera controller is registered', () => {
    const onDrop = vi.fn()
    useUiStore.getState().registerDropTarget(makeTarget({ id: 'tarsonis#area0', onDrop }))
    handleBuildUnitDrop('marine', 10, 20)
    expect(onDrop).not.toHaveBeenCalled()
  })

  it('is a no-op when the ground raycast misses (off-map)', () => {
    setLiveCameraController({ groundHitFromClient: () => null })
    const onDrop = vi.fn()
    useUiStore.getState().registerDropTarget(makeTarget({ id: 'tarsonis#area0', onDrop }))
    handleBuildUnitDrop('marine', 10, 20)
    expect(onDrop).not.toHaveBeenCalled()
  })

  it('invokes onDrop with a buildUnit payload on the nearest accepting target within radius', () => {
    setLiveCameraController({ groundHitFromClient: () => ({ x: 0, z: 0 }) })
    const near = vi.fn()
    const far = vi.fn()
    useUiStore.getState().registerDropTarget(
      makeTarget({ id: 'tarsonis#area0', worldAnchor: { x: 1, y: 0, z: 0 }, onDrop: near }),
    )
    useUiStore.getState().registerDropTarget(
      makeTarget({ id: 'braken#area0', worldAnchor: { x: BUILD_DROP_RADIUS * 5, y: 0, z: 0 }, onDrop: far }),
    )

    handleBuildUnitDrop('marine', 10, 20)

    expect(near).toHaveBeenCalledWith({ kind: 'buildUnit', id: 'marine' })
    expect(far).not.toHaveBeenCalled()
  })

  it('never drops on a target whose accepts() rejects the payload, even if nearest', () => {
    setLiveCameraController({ groundHitFromClient: () => ({ x: 0, z: 0 }) })
    const rejecting = vi.fn()
    const accepting = vi.fn()
    useUiStore.getState().registerDropTarget(
      makeTarget({
        id: 'tarsonis#area0',
        worldAnchor: { x: 0.1, y: 0, z: 0 },
        accepts: () => false,
        onDrop: rejecting,
      }),
    )
    useUiStore.getState().registerDropTarget(
      makeTarget({ id: 'tarsonis#area1', worldAnchor: { x: 0.5, y: 0, z: 0 }, onDrop: accepting }),
    )

    handleBuildUnitDrop('marine', 10, 20)

    expect(rejecting).not.toHaveBeenCalled()
    expect(accepting).toHaveBeenCalledWith({ kind: 'buildUnit', id: 'marine' })
  })

  it('is a no-op when every target is out of range', () => {
    setLiveCameraController({ groundHitFromClient: () => ({ x: 0, z: 0 }) })
    const onDrop = vi.fn()
    useUiStore.getState().registerDropTarget(
      makeTarget({ id: 'tarsonis#area0', worldAnchor: { x: BUILD_DROP_RADIUS * 10, y: 0, z: 0 }, onDrop }),
    )
    handleBuildUnitDrop('marine', 10, 20)
    expect(onDrop).not.toHaveBeenCalled()
  })
})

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

  it('never resolves to a target whose accepts() rejects the buildUnit payload', () => {
    setLiveCameraController({ groundHitFromClient: () => ({ x: 0, z: 0 }) })
    useUiStore.getState().registerDropTarget(
      area({ id: 'tarsonis#area0', worldAnchor: { x: 0.1, y: 0, z: 0 }, accepts: () => false }),
    )
    useUiStore.getState().registerDropTarget(
      area({ id: 'tarsonis#area1', worldAnchor: { x: 0.5, y: 0, z: 0 }, areaIndex: 1 }),
    )
    expect(resolveBuildPlacementTarget('marine', 10, 20)?.targetId).toBe('tarsonis#area1')
  })

  it('passes the unitDefId to accepts() (per-unit legality, not a blanket accept)', () => {
    setLiveCameraController({ groundHitFromClient: () => ({ x: 0, z: 0 }) })
    const accepts = vi.fn(() => true)
    useUiStore.getState().registerDropTarget(area({ id: 'tarsonis#area0', accepts }))
    resolveBuildPlacementTarget('siegetank', 10, 20)
    expect(accepts).toHaveBeenCalledWith({ kind: 'buildUnit', id: 'siegetank' })
  })

  it('returns null when every accepting target is outside the snap radius', () => {
    setLiveCameraController({ groundHitFromClient: () => ({ x: 0, z: 0 }) })
    useUiStore.getState().registerDropTarget(
      area({ id: 'tarsonis#area0', worldAnchor: { x: BUILD_DROP_RADIUS * 10, y: 0, z: 0 } }),
    )
    expect(resolveBuildPlacementTarget('marine', 10, 20)).toBeNull()
  })

  it('returns null for an accepting NON-area target (no planetId/areaIndex) rather than guessing', () => {
    setLiveCameraController({ groundHitFromClient: () => ({ x: 0, z: 0 }) })
    useUiStore.getState().registerDropTarget(
      makeTarget({ id: 'route-tarsonis-braken', worldAnchor: { x: 0, y: 0, z: 0 } }),
    )
    expect(resolveBuildPlacementTarget('marine', 10, 20)).toBeNull()
  })

  it('agrees with handleBuildUnitDrop about WHICH target wins (one search, two callers)', () => {
    setLiveCameraController({ groundHitFromClient: () => ({ x: 0, z: 0 }) })
    const near = vi.fn()
    useUiStore.getState().registerDropTarget(
      area({ id: 'tarsonis#area0', worldAnchor: { x: 1, y: 0, z: 0 }, onDrop: near }),
    )
    useUiStore.getState().registerDropTarget(
      area({ id: 'braken#area0', worldAnchor: { x: 2.4, y: 0, z: 0 }, planetId: 'braken' }),
    )

    expect(resolveBuildPlacementTarget('marine', 10, 20)?.targetId).toBe('tarsonis#area0')
    handleBuildUnitDrop('marine', 10, 20)
    expect(near).toHaveBeenCalledWith({ kind: 'buildUnit', id: 'marine' })
  })
})

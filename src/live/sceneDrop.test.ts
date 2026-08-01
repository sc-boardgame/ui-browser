import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { useUiStore } from '../state/uiStore'
import type { DropTarget } from '../state/uiStore'
import { setLiveCameraController } from './cameraRegistry'
import { SCENE_DROP_RADIUS, resolveSceneDropTarget } from './sceneDrop'

function makeTarget(over: Partial<DropTarget> & { id: string }): DropTarget {
  return {
    kind: 'planet',
    worldAnchor: { x: 0, y: 0, z: 0 },
    accepts: () => true,
    onDrop: () => {},
    ...over,
  }
}

// [Iteration 7, Stream 0, doc 03 §2] `resolveSceneDropTarget` is `buildDrop.ts`'s
// `findBuildDropTarget`'s `requireAccepts: true` branch, extracted and generalized over its
// payload. These cases pin the search itself; `buildDrop.test.ts`'s `handleBuildUnitDrop` suite
// (unmodified) is the proof the extraction didn't change `handleBuildUnitDrop`'s own behaviour.
describe('resolveSceneDropTarget', () => {
  beforeEach(() => {
    useUiStore.setState({ dropTargets: {} })
    setLiveCameraController(null)
  })
  afterEach(() => {
    setLiveCameraController(null)
  })

  const payload = { kind: 'buildUnit' as const, id: 'marine' }

  it('returns null when no camera controller is registered', () => {
    useUiStore.getState().registerDropTarget(makeTarget({ id: 'tarsonis#area0' }))
    expect(resolveSceneDropTarget(payload, 10, 20)).toBeNull()
  })

  it('returns null when the ground raycast misses (off-map)', () => {
    setLiveCameraController({ groundHitFromClient: () => null })
    useUiStore.getState().registerDropTarget(makeTarget({ id: 'tarsonis#area0' }))
    expect(resolveSceneDropTarget(payload, 10, 20)).toBeNull()
  })

  it('resolves the nearest ACCEPTING target within radius, with its planet/area and the raw ground hit', () => {
    setLiveCameraController({ groundHitFromClient: () => ({ x: 1.5, z: -2.5 }) })
    useUiStore.getState().registerDropTarget(
      makeTarget({
        id: 'tarsonis#area0',
        planetId: 'tarsonis',
        areaIndex: 0,
        worldAnchor: { x: 1.5, y: 0, z: -3.4 },
      }),
    )
    useUiStore.getState().registerDropTarget(
      makeTarget({
        id: 'tarsonis#area1',
        planetId: 'tarsonis',
        areaIndex: 1,
        worldAnchor: { x: 1.5, y: 0, z: -2.6 },
      }),
    )

    const hit = resolveSceneDropTarget(payload, 10, 20)
    expect(hit?.target.id).toBe('tarsonis#area1')
    expect(hit).toMatchObject({
      uiPlanetId: 'tarsonis',
      areaIndex: 1,
      // the RAW world hit, not the target's own anchor
      ground: { x: 1.5, z: -2.5 },
    })
  })

  it('never resolves a target whose accepts() rejects the payload, even if nearest', () => {
    setLiveCameraController({ groundHitFromClient: () => ({ x: 0, z: 0 }) })
    useUiStore.getState().registerDropTarget(
      makeTarget({ id: 'tarsonis#area0', worldAnchor: { x: 0.1, y: 0, z: 0 }, accepts: () => false }),
    )
    useUiStore.getState().registerDropTarget(
      makeTarget({ id: 'tarsonis#area1', worldAnchor: { x: 0.5, y: 0, z: 0 } }),
    )
    expect(resolveSceneDropTarget(payload, 10, 20)?.target.id).toBe('tarsonis#area1')
  })

  it('returns null when every target is out of range', () => {
    setLiveCameraController({ groundHitFromClient: () => ({ x: 0, z: 0 }) })
    useUiStore.getState().registerDropTarget(
      makeTarget({ id: 'tarsonis#area0', worldAnchor: { x: SCENE_DROP_RADIUS * 10, y: 0, z: 0 } }),
    )
    expect(resolveSceneDropTarget(payload, 10, 20)).toBeNull()
  })

  it('returns null on genuinely empty space — no drop target registered at all', () => {
    setLiveCameraController({ groundHitFromClient: () => ({ x: 0, z: 0 }) })
    expect(resolveSceneDropTarget(payload, 10, 20)).toBeNull()
  })

  it('passes the CALLER-supplied payload through to accepts(), not a hard-coded buildUnit one', () => {
    // The whole point of the extraction (doc 03 §2): `findBuildDropTarget` used to build its OWN
    // `{kind: 'buildUnit', id: unitDefId}` payload internally; this function takes whatever
    // payload the caller's own drag carries — proven here with a DIFFERENT existing `DragKind`
    // ('routeMarker'), not the one every other case in this file happens to use.
    setLiveCameraController({ groundHitFromClient: () => ({ x: 0, z: 0 }) })
    const accepts = vi.fn((p: { kind: string; id: string }) => p.kind === 'routeMarker')
    useUiStore.getState().registerDropTarget(
      makeTarget({ id: 'route-tarsonis-braken', worldAnchor: { x: 0, y: 0, z: 0 }, accepts }),
    )
    const routePayload = { kind: 'routeMarker' as const, id: 'tr-raynor-0' }
    expect(resolveSceneDropTarget(routePayload, 10, 20)?.target.id).toBe('route-tarsonis-braken')
    expect(accepts).toHaveBeenCalledWith(routePayload)
  })

  it('resolves a non-area (route/z-axis) target too, leaving uiPlanetId/areaIndex undefined', () => {
    setLiveCameraController({ groundHitFromClient: () => ({ x: 0, z: 0 }) })
    useUiStore.getState().registerDropTarget(
      makeTarget({ id: 'route-tarsonis-braken', routeId: 'route-tarsonis-braken', worldAnchor: { x: 0, y: 0, z: 0 } }),
    )
    const hit = resolveSceneDropTarget(payload, 10, 20)
    expect(hit?.target.id).toBe('route-tarsonis-braken')
    expect(hit?.uiPlanetId).toBeUndefined()
    expect(hit?.areaIndex).toBeUndefined()
  })
})

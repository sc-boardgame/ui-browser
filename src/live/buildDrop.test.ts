import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { useUiStore } from '../state/uiStore'
import type { DropTarget } from '../state/uiStore'
import { setLiveCameraController } from './cameraRegistry'
import { BUILD_DROP_RADIUS, handleBuildUnitDrop } from './buildDrop'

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

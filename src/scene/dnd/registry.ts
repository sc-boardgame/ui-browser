/**
 * Register a Scene-side DropTarget (with a THREE.Vector3 anchor) into the frozen
 * three-independent registry in uiStore. Adapting here keeps the store free of a three
 * dependency while the scene works in Vector3s (doc 04 §5.3).
 */
import { useEffect } from 'react'
import { useUiStore } from '../../state/uiStore'
import type { DropTarget } from './types'

/**
 * Register `target` for the lifetime of the calling component. Unregisters on unmount.
 * Pass a STABLE `target` (memoize it) so it isn't re-registered every render.
 */
export function useRegisterDropTarget(target: DropTarget): void {
  const register = useUiStore((s) => s.registerDropTarget)
  const unregister = useUiStore((s) => s.unregisterDropTarget)
  useEffect(() => {
    register({
      id: target.id,
      kind: target.kind,
      worldAnchor: { x: target.worldAnchor.x, y: target.worldAnchor.y, z: target.worldAnchor.z },
      // [Iteration 4, item 5 + follow-up] Carried straight through — the three optional
      // descriptive fields need no adaptation (all already three-independent primitives).
      planetId: target.planetId,
      areaIndex: target.areaIndex,
      routeId: target.routeId,
      accepts: target.accepts,
      onDrop: target.onDrop,
    })
    return () => unregister(target.id)
  }, [register, unregister, target])
}

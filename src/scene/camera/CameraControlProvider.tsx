/**
 * Provides the imperative CameraController to the scene subtree. Created once per Canvas mount;
 * pan bounds are refreshed imperatively when planet positions arrive/change.
 *
 * Also registers the controller into `live/cameraRegistry` on mount/unmount: `BuildableUnits` (a
 * DOM HUD component, outside this Canvas/R3F subtree) needs a ground raycast for its build-tile
 * release hit-test but can't `useContext(CameraControlContext)` from outside the tree it's
 * provided in — see `cameraRegistry.ts`'s header for the full reasoning.
 */
import { useEffect, useRef, type ReactNode } from 'react'
import { CameraControlContext } from './cameraControlContext'
import { createCameraController } from './cameraController'
import { computeMapBounds, boundsCenter } from '../lib/mapBounds'
import { MAP_BOUNDS_MARGIN } from '../sceneConstants'
import type { Ground } from '../lib/ground'
import { useReplayMode } from '../../state/replayMode'
import { setLiveCameraController } from '../../live/cameraRegistry'

export function CameraControlProvider({
  planetPositions,
  children,
}: {
  planetPositions: Ground[]
  children: ReactNode
}) {
  const ref = useRef<ReturnType<typeof createCameraController> | null>(null)
  const seeded = useRef(false)
  if (!ref.current) {
    const bounds = computeMapBounds(planetPositions, MAP_BOUNDS_MARGIN)
    ref.current = createCameraController(boundsCenter(bounds), bounds)
    if (planetPositions.length > 0) seeded.current = true
  }

  // Register/unregister with the live-side registry for the lifetime of this provider.
  useEffect(() => {
    setLiveCameraController(ref.current)
    return () => setLiveCameraController(null)
  }, [])

  // Refresh bounds if planet positions arrive/change after the controller was created.
  // Re-center only the first time real data lands (so a later data tweak won't yank the view).
  // A replay starts on an empty map, so there every planet that is placed re-centers it.
  const key = planetPositions.map((p) => `${p.x},${p.z}`).join('|')
  useEffect(() => {
    const ctrl = ref.current!
    const bounds = computeMapBounds(planetPositions, MAP_BOUNDS_MARGIN)
    ctrl.setBounds(bounds)
    if ((!seeded.current || useReplayMode.getState().on) && planetPositions.length > 0) {
      const c = boundsCenter(bounds)
      ctrl.target.set(c.x, 0, c.z)
      seeded.current = true
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key])

  return (
    <CameraControlContext.Provider value={ref.current}>{children}</CameraControlContext.Provider>
  )
}

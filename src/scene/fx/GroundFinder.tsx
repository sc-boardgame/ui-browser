/** Lets `live/fx` ask which spot on the map lies under a point of the screen. */
import { useEffect } from 'react'
import { mapGround } from '../../live/fx/fxStore'
import { useCameraControl } from '../camera/cameraControlContext'

export function GroundFinder() {
  const camera = useCameraControl()
  useEffect(() => {
    const at = (x: number, y: number) => camera.groundHitFromClient(x, y)
    mapGround.at = at
    return () => {
      if (mapGround.at === at) mapGround.at = null
    }
  }, [camera])
  return null
}

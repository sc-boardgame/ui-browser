/**
 * The CameraController React context + its accessor hook (no components here, so
 * fast-refresh stays happy). The <CameraControlProvider> lives in its own file.
 */
import { createContext, useContext } from 'react'
import type { CameraController } from './cameraController'

export const CameraControlContext = createContext<CameraController | null>(null)

export function useCameraControl(): CameraController {
  const ctrl = useContext(CameraControlContext)
  if (!ctrl) throw new Error('useCameraControl must be used within <CameraControlProvider>')
  return ctrl
}

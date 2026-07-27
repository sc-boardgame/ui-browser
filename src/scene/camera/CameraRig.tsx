/**
 * Fixed-TILT perspective camera (no OrbitControls). The tilt (`CAMERA_TILT_DEG`) and dolly
 * distance behavior never change; azimuth (compass direction) IS user-controllable via the
 * controller's `rotateBy`/`resetView` (right-drag, `usePanZoom`, doc 08) — see
 * `cameraController.ts`'s header for the full contract. The controller
 * (createCameraController) owns the look-at target, dolly distance, and azimuth in refs;
 * this component just wires the live camera into the controller and drives it once per
 * frame in useFrame — no setState per frame (doc 02 §2).
 *
 * A pending planet-click focus (uiStore.focusTarget) is handed to the controller here
 * and eased on the ground plane; we clear it from the store once consumed so a repeat
 * click on the same planet re-triggers.
 */
import { useEffect } from 'react'
import type * as THREE from 'three'
import { useFrame, useThree } from '@react-three/fiber'
import { PerspectiveCamera } from '@react-three/drei'
import { CAMERA_FOV_DEG } from '../constants'
import { useCameraControl } from './cameraControlContext'
import { useUiStore } from '../../state/uiStore'

export function CameraRig() {
  const ctrl = useCameraControl()
  const gl = useThree((s) => s.gl)
  const camera = useThree((s) => s.camera)

  // Register the live camera + canvas DOM element with the controller.
  useEffect(() => {
    ctrl.camera = camera as THREE.PerspectiveCamera
    ctrl.dom = gl.domElement
    ctrl.update()
    return () => {
      ctrl.camera = null
      ctrl.dom = null
    }
  }, [ctrl, camera, gl])

  // Consume a pending focus target from the UI store (discrete, low-frequency).
  const focusTarget = useUiStore((s) => s.focusTarget)
  const setFocusTarget = useUiStore((s) => s.setFocusTarget)
  useEffect(() => {
    if (focusTarget) {
      ctrl.focusOn(focusTarget)
      setFocusTarget(null)
    }
  }, [ctrl, focusTarget, setFocusTarget])

  useFrame(() => {
    ctrl.update()
  })

  return (
    <PerspectiveCamera
      makeDefault
      fov={CAMERA_FOV_DEG}
      near={0.1}
      far={200}
      position={[
        ctrl.target.x + ctrl.offsetDir.x * ctrl.distance,
        ctrl.offsetDir.y * ctrl.distance,
        ctrl.target.z + ctrl.offsetDir.z * ctrl.distance,
      ]}
    />
  )
}

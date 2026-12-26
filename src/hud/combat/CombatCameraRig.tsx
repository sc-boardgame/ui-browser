/**
 * CombatCameraRig — the imperative combat camera (doc 03 §2, §5.2).
 *
 * Milestone **B.3**. Owns this file.
 *
 * Reads `getCombatPanX()` in `useFrame` and writes `camera.position`/`camera.lookAt` imperatively —
 * the same shape `scene/camera/CameraRig.tsx` uses for the map (`ctrl.update()` inside its own
 * `useFrame`, no `setState` per frame). Position and target both come from `combatSceneLayout.ts`
 * (`combatCameraPosition`/`combatCameraTarget`) and are never hand-written here — that module owns
 * the camera constants AND the screen↔world mapping precisely so the two can never disagree.
 *
 * **No `setState` in `useFrame`.** `panX` is a continuous value written on every pointer move
 * (`combatPan.ts`), so per the repo's standing rule (hookup guide §1.8, `placementStore.ts`'s
 * header) this component never calls a React or zustand setter in its frame loop — only
 * `THREE.Object3D` mutation (`camera.position.set`, `camera.lookAt`), which triggers no React
 * render. `CombatCameraRig.test.tsx` proves this directly: it drives the captured frame callback
 * across several distinct `panX` values and asserts the wrapping component's own render count never
 * moves, while `camera.position` does.
 *
 * The camera is applied once synchronously on mount/whenever `distance` changes (a new battle's
 * fixed distance, doc 03 §2.3) in addition to every frame, so there is no one-frame pop at a stale
 * default position before the first `useFrame` tick runs.
 */
import { useEffect } from 'react'
import * as THREE from 'three'
import { useFrame, useThree } from '@react-three/fiber'
import { combatCameraPosition, combatCameraTarget } from './combatSceneLayout'
import { getCombatPanX } from './combatPan'
import type { CombatFocusView } from './combatTypes'

const NO_SHIFT = [0, 0] as const

export interface CombatCameraRigProps {
  /** `table.distance`. */
  distance: number
  focus?: CombatFocusView
}

export function CombatCameraRig({ distance, focus }: CombatCameraRigProps) {
  const camera = useThree((s) => s.camera)
  const size = useThree((s) => s.size)

  useEffect(() => {
    applyCombatCamera(camera, distance, focus?.aimZ)
  }, [camera, distance, focus?.aimZ])

  const [dx, dy] = focus?.shift ?? NO_SHIFT
  useEffect(() => {
    if (!(camera instanceof THREE.PerspectiveCamera)) return
    if (dx === 0 && dy === 0) camera.clearViewOffset()
    else camera.setViewOffset(size.width, size.height, -dx, -dy, size.width, size.height)
  }, [camera, size, dx, dy])

  useFrame(() => {
    applyCombatCamera(camera, distance, focus?.aimZ)
  })

  return null
}

/** The one place `combatCameraPosition`/`combatCameraTarget` are applied to a live THREE camera —
 *  a plain function (not a hook) so both the mount effect and the frame loop share exactly one
 *  code path, and so `CombatCameraRig.test.tsx` can exercise it without re-implementing the write. */
function applyCombatCamera(camera: THREE.Camera, distance: number, aimZ?: number): void {
  const panX = getCombatPanX()
  const position = combatCameraPosition(panX, distance, aimZ)
  const target = combatCameraTarget(panX, aimZ)
  camera.position.set(...position)
  camera.lookAt(...target)
}

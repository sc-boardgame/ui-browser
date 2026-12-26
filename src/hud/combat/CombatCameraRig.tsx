/**
 * CombatCameraRig — the imperative combat camera.
 *
 * Position and target both come from `combatSceneLayout.ts`
 * (`combatCameraPosition`/`combatCameraTarget`) and are never hand-written here — that module
 * owns the camera constants AND the screen↔world mapping precisely so the two can never
 * disagree.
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

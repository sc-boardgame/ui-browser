/**
 * Wraps one piece on the map. The outer group stands at the piece's real place; only the inner one
 * moves while `live/fx/motions.ts` has a motion for it.
 */
import { Suspense, useCallback, useLayoutEffect, useRef, type ReactNode } from 'react'
import { Vector3, type Group } from 'three'
import { useFrame, type ThreeElements } from '@react-three/fiber'
import {
  endMotion,
  forgetSpot,
  motionOf,
  now,
  poseAt,
  recordSpot,
  type Spot,
} from '../../live/fx/motions'

const world = new Vector3()

type TokenMotionProps = Omit<ThreeElements['group'], 'id'> & {
  id: string
  /** How large the piece is drawn. */
  drawnScale?: number
  children: ReactNode
}

export function TokenMotion({ id, drawnScale = 1, children, ...group }: TokenMotionProps) {
  const outer = useRef<Group>(null)
  const inner = useRef<Group>(null)
  const spot = useRef<Spot | null>(null)
  const displaced = useRef(false)

  const applyMotion = useCallback(() => {
    const place = outer.current
    const piece = inner.current
    if (!place || !piece || !spot.current) return
    const motion = motionOf(id)
    if (!motion) {
      if (!displaced.current) return
      displaced.current = false
      piece.position.set(0, 0, 0)
      piece.scale.setScalar(1)
      piece.visible = true
      return
    }
    const pose = poseAt(motion, spot.current, now())
    if (pose.done) endMotion(id)
    displaced.current = true
    if (pose.x === null || pose.z === null) piece.position.set(0, pose.y, 0)
    else {
      world.set(pose.x, 0, pose.z)
      place.worldToLocal(world)
      piece.position.set(world.x, pose.y, world.z)
    }
    piece.scale.setScalar(Math.max(0.001, pose.scale))
    piece.visible = pose.scale > 0
  }, [id])

  useLayoutEffect(() => {
    const place = outer.current
    // A test renderer without three has no matrices to read.
    if (!place?.getWorldPosition) return
    place.updateWorldMatrix(true, false)
    place.getWorldPosition(world)
    const { elements } = place.matrixWorld
    const yaw = Math.atan2(elements[8]!, elements[0]!)
    spot.current = { x: world.x, z: world.z, yaw, scale: drawnScale }
    recordSpot(id, spot.current)
    applyMotion()
  })
  useLayoutEffect(
    () => () => {
      if (spot.current) forgetSpot(id, spot.current)
    },
    [id],
  )

  useFrame(applyMotion)

  return (
    <group ref={outer} {...group}>
      <group ref={inner}>
        <Suspense fallback={null}>{children}</Suspense>
      </group>
    </group>
  )
}

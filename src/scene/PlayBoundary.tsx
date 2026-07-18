/**
 * OPTIONAL in-scene play-boundary frame (doc 04 §6.6). The mockup's green frame is
 * SCREEN-FIXED, so the HUD/Integration agent owns the canonical (overlay) version; this
 * world-anchored variant is gated behind SHOW_IN_SCENE_PLAY_BOUNDARY (default off) and
 * exposed so the frame can track the board if wanted. Bounds come from the same
 * computeMapBounds the Integration agent can reuse.
 */
import { useMemo } from 'react'
import * as THREE from 'three'
import { useGameStore } from '../state/gameStore'
import { gridToWorld, PLAY_BOUNDARY_COLOR } from './constants'
import { computeMapBounds } from './lib/mapBounds'
import { MAP_BOUNDS_MARGIN } from './sceneConstants'

export function PlayBoundary() {
  const planets = useGameStore((s) => s.planets)
  const object = useMemo(() => {
    const positions = planets.map((p) => gridToWorld(p.pos.x, p.pos.z))
    // A tighter margin than the pan clamp so the frame sits just outside the cluster.
    const b = computeMapBounds(positions, MAP_BOUNDS_MARGIN * 0.5)
    const y = 0.05
    const pts = [
      new THREE.Vector3(b.minX, y, b.minZ),
      new THREE.Vector3(b.maxX, y, b.minZ),
      new THREE.Vector3(b.maxX, y, b.maxZ),
      new THREE.Vector3(b.minX, y, b.maxZ),
    ]
    const geometry = new THREE.BufferGeometry().setFromPoints(pts)
    const material = new THREE.LineBasicMaterial({ color: PLAY_BOUNDARY_COLOR })
    return new THREE.LineLoop(geometry, material)
  }, [planets])

  return <primitive object={object} />
}

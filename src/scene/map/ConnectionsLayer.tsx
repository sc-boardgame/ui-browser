/**
 * DEBUG-ONLY route lines (doc 04 §6.3). Real routes come from the World*.obj stubs; this
 * just draws a thin line per logical connection to verify neighbor stubs actually meet on
 * the grid while tuning. Gated behind DEBUG_CONNECTIONS (default off).
 */
import { useMemo } from 'react'
import * as THREE from 'three'
import { useGameStore } from '../../state/gameStore'
import { gridToWorld } from '../constants'

export function ConnectionsLayer() {
  const planets = useGameStore((s) => s.planets)
  const connections = useGameStore((s) => s.connections)

  const geometry = useMemo(() => {
    const posById = new Map(planets.map((p) => [p.id as string, gridToWorld(p.pos.x, p.pos.z)]))
    const pts: number[] = []
    for (const [a, b] of connections) {
      const pa = posById.get(a as string)
      const pb = posById.get(b as string)
      if (!pa || !pb) continue
      pts.push(pa.x, 0.3, pa.z, pb.x, 0.3, pb.z)
    }
    const g = new THREE.BufferGeometry()
    g.setAttribute('position', new THREE.Float32BufferAttribute(pts, 3))
    return g
  }, [planets, connections])

  return (
    <lineSegments geometry={geometry}>
      <lineBasicMaterial color="#ff00aa" />
    </lineSegments>
  )
}

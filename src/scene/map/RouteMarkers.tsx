/**
 * World-space route-marker layer (02 §3.3): a small marker anchor at the midpoint of every
 * real connection, where the two planets' route stubs meet. A route spans two planets, so
 * this is a sibling of <PlanetsLayer> (not a planet child) and computes world positions via
 * gridToWorld. Prototype: a flat hex anchor; the real route markers come later. The data
 * (which routes can hold markers) will come from the rules engine — for now every real
 * connection gets one.
 */
import { useMemo } from 'react'
import { useGameStore } from '../../state/gameStore'
import { gridToWorld } from '../constants'
import { TOKEN_Y, ROUTE_MARKER_RADIUS, SNAP_ANCHOR_COLOR } from '../sceneConstants'
import { routeSnappoints } from './routes'

export function RouteMarkers() {
  const planets = useGameStore((s) => s.planets)
  const connections = useGameStore((s) => s.connections)

  const snaps = useMemo(() => {
    const worlds = planets.map((p) => ({ id: p.id as string, world: gridToWorld(p.pos.x, p.pos.z) }))
    const conns = connections.map(([a, b]) => [a as string, b as string] as [string, string])
    return routeSnappoints(worlds, conns)
  }, [planets, connections])

  return (
    <group>
      {snaps.map((s) => (
        <mesh
          key={s.id}
          position={[s.world.x, TOKEN_Y, s.world.z]}
          rotation={[-Math.PI / 2, 0, 0]}
        >
          <ringGeometry args={[ROUTE_MARKER_RADIUS * 0.55, ROUTE_MARKER_RADIUS, 6]} />
          <meshBasicMaterial color={SNAP_ANCHOR_COLOR} transparent opacity={0.65} />
        </mesh>
      ))}
    </group>
  )
}

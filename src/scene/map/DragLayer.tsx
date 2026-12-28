/**
 * Renders the active dragged token and a highlight ring on the nearest valid drop target. The
 * floating token's position is updated in useFrame from a ref.
 */
import { useMemo, useRef } from 'react'
import type { ReactNode } from 'react'
import type { Group } from 'three'
import { useFrame } from '@react-three/fiber'
import { useGameStore } from '../../state/gameStore'
import { useUiStore } from '../../state/uiStore'
import { PLANET_DISC_RADIUS } from '../constants'
import { AREA_HIGHLIGHT_COLOR, DRAG_LIFT_Y, DROP_HIGHLIGHT_COLOR } from '../sceneConstants'
import { useDragToken } from '../controls/useDragToken'
import { leaderSlugFromHeroArt } from '../../state/factions'
import { makeOwnerVisuals } from './ownerColor'
import { UnitModel } from './tokens/UnitModel'
import { unitModelScale, unitModelUrl } from './tokens/unitModels'
import { RouteMarkerToken } from './tokens/RouteMarkerToken'
import { BaseMarker } from './tokens/BaseMarker'
import { resolveBaseMarkerLeaderSlug } from './tokens/baseMarkerOwner'

export function DragLayer() {
  const { active, groundRef, highlightId, scrollAtEdge } = useDragToken()
  const drag = useUiStore((s) => s.drag)
  const dropTargets = useUiStore((s) => s.dropTargets)
  const planets = useGameStore((s) => s.planets)
  const players = useGameStore((s) => s.players)
  const routeMarkers = useGameStore((s) => s.routeMarkers)
  const ownerVisuals = useMemo(() => makeOwnerVisuals(players), [players])
  const floatRef = useRef<Group>(null)

  useFrame((_, delta) => {
    scrollAtEdge(delta)
    const g = groundRef.current
    if (floatRef.current && g) floatRef.current.position.set(g.x, DRAG_LIFT_Y, g.z)
  })

  if (!active || !drag) return null

  const highlight = highlightId ? dropTargets[highlightId] : undefined
  const emissiveIntensity = highlight ? 0.35 : 0

  let floatingToken: ReactNode
  switch (drag.kind) {
    case 'unitGroup': {
      const group = planets.flatMap((p) => p.unitGroups).find((u) => u.id === drag.entityId)
      if (!group) return null
      const visuals = ownerVisuals(group.ownerId)
      const modelUrl = unitModelUrl(group.unitDefId, visuals.race)
      // No count label either way.
      floatingToken = (
        <UnitModel
          ref={floatRef}
          modelUrl={modelUrl}
          color={visuals.color}
          emissive={DROP_HIGHLIGHT_COLOR}
          emissiveIntensity={emissiveIntensity}
          scale={unitModelScale(group.unitDefId)}
          heroTokenArt={group.hero ? visuals.heroTokenArt : undefined}
          mindControlArt={
            group.mindControlledBy ? ownerVisuals(group.mindControlledBy).mindControlArt : undefined
          }
          item={group.item}
        />
      )
      break
    }
    case 'routeMarker': {
      const marker = routeMarkers.find((m) => m.id === drag.entityId)
      if (!marker) return null
      floatingToken = (
        <RouteMarkerToken
          ref={floatRef}
          leaderSlug={leaderSlugFromHeroArt(marker.heroArt)}
          emissive={DROP_HIGHLIGHT_COLOR}
          emissiveIntensity={emissiveIntensity}
        />
      )
      break
    }
    case 'base': {
      // [sc-boardgame/ui-browser#32] `drag.entityId` is the BASE's own ui id now, not its
      // planet's — a planet can hold one base per area, so a planet id could not say which one is
      // in flight. Scan every planet's bases for it.
      const base = planets.flatMap((p) => p.bases).find((b) => b.id === drag.entityId)
      if (!base) return null
      const leaderSlug = resolveBaseMarkerLeaderSlug(players, base.ownerId)
      floatingToken = (
        <group ref={floatRef}>
          <BaseMarker leaderSlug={leaderSlug} position={{ x: 0, z: 0 }} />
        </group>
      )
      break
    }
    default:
      return null
  }

  return (
    <group>
      {floatingToken}
      {highlight && (
        <mesh
          position={[highlight.worldAnchor.x, 0.26, highlight.worldAnchor.z]}
          rotation={[-Math.PI / 2, 0, 0]}
        >
          <ringGeometry args={[PLANET_DISC_RADIUS * 0.36, PLANET_DISC_RADIUS * 0.4, 48]} />
          <meshBasicMaterial color={AREA_HIGHLIGHT_COLOR} toneMapped={false} />
        </mesh>
      )}
    </group>
  )
}

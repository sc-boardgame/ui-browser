/**
 * Renders the active dragged token (floating above the board) and a highlight ring on the
 * nearest valid drop target (doc 04 §5). The floating token's position is updated in
 * useFrame from a ref (no setState per frame — doc 02 §2). When no drag is active it
 * renders nothing, so a committed/aborted drag makes the on-planet chip re-appear at its
 * (possibly new) anchor — the "snap" is just normal declarative re-render.
 *
 * [Iteration 3, A5] `drag.kind` now selects WHICH floating token to render: 'unitGroup'
 * looks up the group and renders a `UnitModel` (the real per-race model, [B2]); 'routeMarker'
 * looks up the placeholder route marker and renders a `RouteMarkerToken` look-alike instead —
 * see RouteMarkerToken.tsx's header comment for the full shared A5/B3 contract.
 *
 * [Iter. 6, Stream C, doc 04 §3.3] 'base' looks up the dragged base by its own ui id (`drag.entityId` — a base
 * has no id of its own, see `BaseMarker.tsx`'s header) and renders a look-alike `<BaseMarker>`
 * with no `planetId` prop (the floating copy is never itself draggable), wrapped in the plain
 * `<group ref={floatRef}>` `useFrame` above already updates — `BaseMarker` doesn't accept a ref or
 * an emissive prop the way `UnitModel`/`RouteMarkerToken` do, so this case doesn't route through
 * the `emissiveIntensity` highlight the other two cases share (a scope call, not an oversight).
 */
import { useMemo, useRef } from 'react'
import type { ReactNode } from 'react'
import type { Group } from 'three'
import { useFrame } from '@react-three/fiber'
import { useGameStore } from '../../state/gameStore'
import { useUiStore } from '../../state/uiStore'
import { PLANET_DISC_RADIUS } from '../constants'
import { DRAG_LIFT_Y, DROP_HIGHLIGHT_COLOR } from '../sceneConstants'
import { useDragToken } from '../controls/useDragToken'
import { leaderSlugFromHeroArt } from '../../state/factions'
import { makeOwnerVisuals } from './ownerColor'
import { UnitModel } from './tokens/UnitModel'
import { unitModelScale, unitModelUrl } from './tokens/unitModels'
import { RouteMarkerToken } from './tokens/RouteMarkerToken'
import { BaseMarker } from './tokens/BaseMarker'
import { resolveBaseMarkerLeaderSlug } from './tokens/baseMarkerOwner'

export function DragLayer() {
  const { active, groundRef, highlightId } = useDragToken()
  const drag = useUiStore((s) => s.drag)
  const dropTargets = useUiStore((s) => s.dropTargets)
  const planets = useGameStore((s) => s.planets)
  const players = useGameStore((s) => s.players)
  const routeMarkers = useGameStore((s) => s.routeMarkers)
  const ownerVisuals = useMemo(() => makeOwnerVisuals(players), [players])
  const floatRef = useRef<Group>(null)

  useFrame(() => {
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
      // [D1] Render a single representative model for the dragged group rather than
      // clustering all `group.count` instances under the cursor — the on-planet view
      // (UnitGroupTokens) is what shows every unit individually; the floating drag copy
      // only needs to convey "this group" while it's in flight. No count label either way.
      floatingToken = (
        <UnitModel
          ref={floatRef}
          modelUrl={modelUrl}
          color={visuals.color}
          emissive={DROP_HIGHLIGHT_COLOR}
          emissiveIntensity={emissiveIntensity}
          scale={unitModelScale(group.unitDefId)}
          heroTokenArt={group.hero ? visuals.heroTokenArt : undefined}
          mindControlArt={group.mindControlledBy ? ownerVisuals(group.mindControlledBy).mindControlArt : undefined}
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
          <ringGeometry args={[PLANET_DISC_RADIUS * 0.92, PLANET_DISC_RADIUS * 1.08, 48]} />
          <meshBasicMaterial color={DROP_HIGHLIGHT_COLOR} transparent opacity={0.8} />
        </mesh>
      )}
    </group>
  )
}

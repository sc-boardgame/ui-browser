/**
 * BattleAreaMarker — MK.5. The composition that makes the battle marker actually appear on the
 * map: iterates a planet's areas, asks `useBattleAreaMarker` (MK.3) per area whether a battle
 * sits there, and renders `<BattleMarkerToken>` (MK.4) for the one that does.
 */
import { useState } from 'react'
import type { ThreeEvent } from '@react-three/fiber'
import type { PlanetId } from '../../engine/types'
import { useBattleAreaMarker } from '../../live/liveReact'
import { useCombatStore } from '../../state/combatStore'
import type { AreaSnap } from './areas'
import { battleMarkerPosition, BATTLE_MARKER_Y } from './tokens/battleMarkerGeometry'
import { BattleMarkerToken } from './tokens/BattleMarkerToken'

/** One area's marker, or nothing. A separate component (not an inline map body) so
 *  `useBattleAreaMarker`'s hook call has a stable per-area component instance — the same reason
 *  `AreaMarkers.tsx` factors its own per-area body into `AreaDropTarget`. */
function BattleAreaMarkerItem({ planetId, area }: { planetId: PlanetId; area: AreaSnap }) {
  const active = useBattleAreaMarker(planetId, area.index)
  const [hovered, setHovered] = useState(false)

  // See file header, "why a Fragment, not a wrapping <group>": no battle here -> no DOM at all.
  if (!active) return null

  // H-N1 (unconditional — see file header). Stops Planet.tsx's own ancestor pointerdown/pointerup
  // click-to-focus travel-distance logic from ever arming off a press on this marker.
  const onPointerDown = (e: ThreeEvent<PointerEvent>) => {
    e.stopPropagation()
  }

  // MK.6: unconditional in both modes now.
  const onClick = (e: ThreeEvent<PointerEvent>) => {
    e.stopPropagation() // H-N1 — first statement, never let this reach the area ring's onClick beneath it.
    useCombatStore.setState({ open: true })
  }

  return (
    <group
      position={battleMarkerPosition(area.local, BATTLE_MARKER_Y)}
      onPointerDown={onPointerDown}
      onClick={onClick}
      onPointerOver={() => setHovered(true)}
      onPointerOut={() => setHovered(false)}
    >
      <BattleMarkerToken active={active} hovered={hovered} />
    </group>
  )
}

export function BattleAreaMarker({ planetId, areas }: { planetId: PlanetId; areas: AreaSnap[] }) {
  return (
    <>
      {areas.map((area) => (
        <BattleAreaMarkerItem key={area.index} planetId={planetId} area={area} />
      ))}
    </>
  )
}

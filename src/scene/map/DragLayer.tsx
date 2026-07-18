/**
 * Renders the active dragged token (floating above the board) and a highlight ring on the
 * nearest valid drop target (doc 04 §5). The floating token's position is updated in
 * useFrame from a ref (no setState per frame — doc 02 §2). When no drag is active it
 * renders nothing, so a committed/aborted drag makes the on-planet chip re-appear at its
 * (possibly new) anchor — the "snap" is just normal declarative re-render.
 */
import { useMemo, useRef } from 'react'
import type { Group } from 'three'
import { useFrame } from '@react-three/fiber'
import { useGameStore } from '../../state/gameStore'
import { useUiStore } from '../../state/uiStore'
import { PLANET_DISC_RADIUS } from '../constants'
import { DRAG_LIFT_Y, DROP_HIGHLIGHT_COLOR } from '../sceneConstants'
import { useDragToken } from '../controls/useDragToken'
import { makeColorOf } from './ownerColor'
import { UnitChip } from './tokens/UnitChip'

export function DragLayer() {
  const { active, groundRef, highlightId } = useDragToken()
  const drag = useUiStore((s) => s.drag)
  const dropTargets = useUiStore((s) => s.dropTargets)
  const planets = useGameStore((s) => s.planets)
  const players = useGameStore((s) => s.players)
  const colorOf = useMemo(() => makeColorOf(players), [players])
  const floatRef = useRef<Group>(null)

  useFrame(() => {
    const g = groundRef.current
    if (floatRef.current && g) floatRef.current.position.set(g.x, DRAG_LIFT_Y, g.z)
  })

  if (!active || !drag) return null
  const group = planets.flatMap((p) => p.unitGroups).find((u) => u.id === drag.entityId)
  if (!group) return null

  const highlight = highlightId ? dropTargets[highlightId] : undefined

  return (
    <group>
      <UnitChip
        ref={floatRef}
        color={colorOf(group.ownerId)}
        count={group.count}
        emissive={DROP_HIGHLIGHT_COLOR}
        emissiveIntensity={highlight ? 0.35 : 0}
      />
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

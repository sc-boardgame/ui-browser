/**
 * CombatSlotHighlights — candidate outlines, hover ring and drop preview. One of the children of
 * `<CombatSkirmishRows>`.
 */
import { useEffect, useMemo } from 'react'
import * as THREE from 'three'
import { UnitModel } from '../../scene/map/tokens/UnitModel'
import { unitModelFor } from '../../scene/map/tokens/unitModelFor'
import { useCombatStore } from '../../state/combatStore'
import { canDropUnitOn } from '../../state/combatModel'
import { useGameStore } from '../../state/gameStore'
import { playerColor } from '../../state/palette'
import { DROP_HIGHLIGHT_COLOR } from '../../scene/sceneConstants'
import { useCombatDragStore } from './combatDragStore'
import { candidateSlotsFor } from './combatDrop'
import type { CombatDropGate } from './combatDrop'
import { combatAcceptsUnitDrop, liveModeActive } from '../../live/liveGestures'
import { COMBAT_UNIT_SCALE } from './combatSceneLayout'
import type { CombatSlot, CombatSlotTable } from './combatTypes'

export interface CombatSlotHighlightsProps {
  table: CombatSlotTable
}

const NO_CANDIDATES: CombatSlot[] = []

/** Defensive fallback — see `CombatDragGhost.tsx`'s identical constant for why this is unreachable
 *  in practice but still needs SOME value rather than a throw. */
const FALLBACK_RACE = 'terran'

// ---------------------------------------------------------------------------------------------
// Candidate outline — copied from `CombatCardSlots.tsx`'s `EmptyCardOutline` pattern (this file's
// header explains why it can't be a ref-based `computeLineDistances()` call).
// ---------------------------------------------------------------------------------------------

const CANDIDATE_OUTLINE_COLOR = '#f4f1ea' // same cream as CombatCardSlots' EmptyCardOutline
const CANDIDATE_OUTLINE_OPACITY = 0.55
const CANDIDATE_OUTLINE_DASH = 0.08
const CANDIDATE_OUTLINE_GAP = 0.06
/** Lift above `y = 0` so the outline never z-fights with the ground plane — same technique and
 *  same reasoning as `CombatCardSlots.tsx`'s `EMPTY_CARD_OUTLINE_LIFT`/`CARD_PLANE_LIFT`. */
const CANDIDATE_OUTLINE_LIFT = 0.01

function CandidateOutline({
  position,
  half,
}: {
  position: [number, number, number]
  half: [number, number]
}) {
  const [hx, hz] = half

  const geometry = useMemo(() => {
    const corners: [number, number][] = [
      [-hx, -hz],
      [hx, -hz],
      [hx, hz],
      [-hx, hz],
    ]
    const points: number[] = []
    for (let i = 0; i < corners.length; i++) {
      const [x0, z0] = corners[i]
      const [x1, z1] = corners[(i + 1) % corners.length]
      points.push(x0, 0, z0, x1, 0, z1)
    }
    const geo = new THREE.BufferGeometry()
    geo.setAttribute('position', new THREE.Float32BufferAttribute(points, 3))

    const vertexCount = points.length / 3
    const distances: number[] = [0]
    for (let i = 1; i < vertexCount; i++) {
      const dx = points[i * 3] - points[(i - 1) * 3]
      const dy = points[i * 3 + 1] - points[(i - 1) * 3 + 1]
      const dz = points[i * 3 + 2] - points[(i - 1) * 3 + 2]
      distances.push(distances[i - 1] + Math.hypot(dx, dy, dz))
    }
    geo.setAttribute('lineDistance', new THREE.Float32BufferAttribute(distances, 1))
    return geo
  }, [hx, hz])

  const material = useMemo(
    () =>
      new THREE.LineDashedMaterial({
        color: CANDIDATE_OUTLINE_COLOR,
        dashSize: CANDIDATE_OUTLINE_DASH,
        gapSize: CANDIDATE_OUTLINE_GAP,
        transparent: true,
        opacity: CANDIDATE_OUTLINE_OPACITY,
      }),
    [],
  )

  useEffect(
    () => () => {
      geometry.dispose()
      material.dispose()
    },
    [geometry, material],
  )

  return (
    <lineSegments
      geometry={geometry}
      material={material}
      position={[position[0], position[1] + CANDIDATE_OUTLINE_LIFT, position[2]]}
    />
  )
}

// Hover ring — a flat ring on the ground, same `ringGeometry` + `meshBasicMaterial` shape
// `scene/map/DragLayer.tsx`'s own highlight ring uses.

const HOVER_RING_OPACITY = 0.85
/** Multiples of the slot's own `half[0]` (never a hand-picked absolute size), so a retune of
 *  `UNIT_SLOT_HALF`/`CARD_W` in `combatSceneLayout.ts` resizes this ring automatically. */
const HOVER_RING_INNER_FACTOR = 1.3
const HOVER_RING_OUTER_FACTOR = 1.7
const HOVER_RING_LIFT = 0.012 // fractionally above the candidate outline, so the two never z-fight

function HoverRing({
  position,
  half,
  color,
}: {
  position: [number, number, number]
  half: [number, number]
  color: string
}) {
  const inner = half[0] * HOVER_RING_INNER_FACTOR
  const outer = half[0] * HOVER_RING_OUTER_FACTOR
  return (
    <mesh
      position={[position[0], position[1] + HOVER_RING_LIFT, position[2]]}
      rotation={[-Math.PI / 2, 0, 0]}
    >
      <ringGeometry args={[inner, outer, 32]} />
      <meshBasicMaterial color={color} transparent opacity={HOVER_RING_OPACITY} />
    </mesh>
  )
}

// ---------------------------------------------------------------------------------------------

export function CombatSlotHighlights({ table }: CombatSlotHighlightsProps) {
  const payload = useCombatDragStore((s) => (s.dragging ? s.payload : s.picked))
  const hoveredSlotId = useCombatDragStore((s) => s.hoveredSlotId)
  const combat = useCombatStore()
  const players = useGameStore((s) => s.players)

  const colorIndexByPlayerId = useMemo(
    () => new Map(players.map((p) => [p.id as string, p.colorIndex])),
    [players],
  )

  // Gated on `dragging && payload` alone — NOT on `hoveredSlotId` — which is what makes
  // candidate outlines appear the instant a drag begins.
  const candidates = useMemo(() => {
    if (!payload) return NO_CANDIDATES
    const gate: CombatDropGate = liveModeActive()
      ? combatAcceptsUnitDrop
      : (u, s) => canDropUnitOn(combat, u, s)
    return candidateSlotsFor(payload, table, combat, gate)
  }, [payload, table, combat])

  if (!payload) return null

  const hoveredSlot = hoveredSlotId
    ? (candidates.find((s) => s.id === hoveredSlotId) ?? null)
    : null

  const viewerColorIndex = colorIndexByPlayerId.get(combat.viewer)
  const accentColor =
    viewerColorIndex !== undefined ? playerColor(viewerColorIndex) : DROP_HIGHLIGHT_COLOR

  // The ghost PREVIEW — UNIT payload only. Position read straight off the slot table (never
  // re-derived), at the established 0.55 provisional opacity.
  const unitPreview =
    hoveredSlot && payload.kind === 'combatUnit'
      ? (() => {
          const race = combat.units[payload.unitId]?.race ?? FALLBACK_RACE
          const { url, scale, ring } = unitModelFor(payload.unitDefId, race)
          return (
            <UnitModel
              modelUrl={url}
              ring={ring}
              color={payload.color}
              scale={scale * COMBAT_UNIT_SCALE}
              position={hoveredSlot.position}
              opacity={0.55}
            />
          )
        })()
      : null

  return (
    <>
      {candidates.map((slot) => (
        <CandidateOutline key={slot.id} position={slot.position} half={slot.half} />
      ))}
      {hoveredSlot && (
        <>
          <HoverRing position={hoveredSlot.position} half={hoveredSlot.half} color={accentColor} />
          {unitPreview}
        </>
      )}
    </>
  )
}

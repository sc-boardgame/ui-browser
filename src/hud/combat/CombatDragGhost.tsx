/** CombatDragGhost — the in-flight dragged unit OR card, as a real 3D model in the scene. */
import { useRef } from 'react'
import { Group } from 'three'
import { useFrame, useThree } from '@react-three/fiber'
import { UnitModel } from '../../scene/map/tokens/UnitModel'
import { unitModelFor } from '../../scene/map/tokens/unitModelFor'
import { CardMarker } from '../common/CardMarker'
import { useCombatStore } from '../../state/combatStore'
import { useGameStore } from '../../state/gameStore'
import { makeHeroTokenArtOf } from '../../state/factions'
import { actingSide, canDropUnitOn } from '../../state/combatModel'
import { useCombatDragStore } from './combatDragStore'
import { getCombatPointer } from './combatDragPointer'
import { combatGroundAt, combatSnapRadius } from './combatFocus'
import { CARD_W, COMBAT_UNIT_SCALE, nearestSlot } from './combatSceneLayout'
import { CARD_PLANE_LIFT, cardSpin } from './combatCardGeometry'
import { candidateSlotsFor } from './combatDrop'
import type { CombatDropGate } from './combatDrop'
import type { CombatSlotTable } from './combatTypes'
import { combatAcceptsUnitDrop, liveModeActive } from '../../live/liveGestures'

export interface CombatDragGhostProps {
  table: CombatSlotTable
}

/**
 * Defensive fallback for `unitModelFor`'s required `race` parameter, exercised only if the
 * dragged unit's id has gone dangling mid-drag — the store never deletes a `units` entry over a
 * reassignment, so this should be unreachable in practice, but `unitModelFor` needs SOME race
 * and a guessed literal beats a thrown error.
 */
const FALLBACK_RACE = 'terran'

export function CombatDragGhost({ table }: CombatDragGhostProps) {
  const dragging = useCombatDragStore((s) => s.dragging)
  const payload = useCombatDragStore((s) => s.payload)
  const setHoveredSlotId = useCombatDragStore((s) => s.setHoveredSlotId)
  // Whole-store subscription, exactly like `CombatUnitSlots`/`CombatViewport`: this component
  // must react to any battle change (a row's supporter count moving `candidateSlotsFor`'s
  // targets) and there is no narrower snapshot to select that wouldn't just be this same
  // allocation one level up.
  const combat = useCombatStore()
  const players = useGameStore((s) => s.players)
  const gl = useThree((s) => s.gl)

  const groupRef = useRef<Group | null>(null)
  if (groupRef.current === null) groupRef.current = new Group()
  const ghostGroup = groupRef.current

  useFrame(() => {
    if (!payload) return
    const rect = gl.domElement.getBoundingClientRect()
    const pointer = getCombatPointer()
    const ground = combatGroundAt(
      table,
      pointer.clientX - rect.left,
      pointer.clientY - rect.top,
      rect.width,
      rect.height,
    )
    // A card ghost is a flat, ground-lying quad — lift it off y=0 the same way a PLACED card
    // already is (item 6), so it never z-fights `CombatBackdrop`'s ground mesh. A unit ghost is
    // a standing model and stays at y=0, unchanged from part one.
    const groundY = payload.kind === 'combatCard' ? CARD_PLANE_LIFT : 0
    ghostGroup.position.set(ground[0], groundY, ground[2])

    // The per-frame hit test — this file's job, not the controller's. `setHoveredSlotId` is a
    // no-op when unchanged (`combatDragStore.ts`), so calling it every frame is safe and never
    // becomes a per-frame `setState`.
    const state = useCombatStore.getState()
    const gate: CombatDropGate = liveModeActive()
      ? combatAcceptsUnitDrop
      : (u, s) => canDropUnitOn(state, u, s)
    const candidates = candidateSlotsFor(payload, table, state, gate)
    const hit = nearestSlot({ x: ground[0], z: ground[2] }, candidates, combatSnapRadius(table))
    setHoveredSlotId(hit ? hit.id : null)
  })

  if (!dragging || !payload) return null

  if (payload.kind === 'combatCard') {
    // Only the acting side may ever start a card drag (`CombatHands.tsx`'s own gate, `canAct`), so
    // `actingSide` is what decides which way the card spins — never re-derived, never a second
    // formula. Falls back to 'viewer' for the same total-on-bad-input reason `FALLBACK_RACE` exists
    // below: unreachable in practice, but a guessed default beats a thrown error mid-drag.
    const side = actingSide(combat) ?? 'viewer'
    return (
      <primitive object={ghostGroup}>
        <group rotation={[0, cardSpin(side), 0]}>
          <CardMarker textureUrl={payload.art} fallbackColor={payload.color} width={CARD_W} />
        </group>
      </primitive>
    )
  }

  // payload.kind === 'combatUnit'
  const draggedUnit = combat.units[payload.unitId]
  const race = draggedUnit?.race ?? FALLBACK_RACE
  const { url, scale, ring } = unitModelFor(payload.unitDefId, race)
  // A hero keeps its token under it while in flight (ui-browser#101).
  const heroTokenArt = draggedUnit?.hero
    ? makeHeroTokenArtOf(players)(draggedUnit.owner)
    : undefined

  return (
    <primitive object={ghostGroup}>
      {/*
       * Presentational fields (`unitDefId`, `color`) come straight off the payload — captured
       * at drag start so this frame loop never re-resolves them.
       */}
      <UnitModel
        modelUrl={url}
        ring={ring}
        color={payload.color}
        scale={scale * COMBAT_UNIT_SCALE}
        heroTokenArt={heroTokenArt}
      />
    </primitive>
  )
}

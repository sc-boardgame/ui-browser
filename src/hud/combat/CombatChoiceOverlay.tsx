/**
 * CombatChoiceOverlay — the step-7/8 **unit** choosers, in the scene. The fifth child of
 * `<CombatSkirmishRows>`; that file never edits this one and this one never edits it.
 */
import { useMemo, useState } from 'react'
import type { ThreeEvent } from '@react-three/fiber'
import { useCombatStore } from '../../state/combatStore'
import { isSpectator, sideOfUnit, supportersBySide } from '../../state/combatModel'
import { useGameStore } from '../../state/gameStore'
import { playerColor } from '../../state/palette'
import { DROP_HIGHLIGHT_COLOR } from '../../scene/sceneConstants'
// `hud/** -> live/**` is the allowed import edge (`live/importBoundary.test.ts`). `useIsLiveMode`
// is a reactive subscription; `useLiveLegalSeq` is the re-render trigger for the `getState()`-based
// candidate read below — exactly `CombatSkirmishClickTargets.tsx`'s own pairing.
import { useIsLiveMode, useLiveLegalSeq } from '../../live/liveReact'
import { combatChoiceCandidates, submitCombatChoice } from '../../live/liveGestures'
import type { CombatSide, CombatSlot, CombatSlotTable, CombatState } from './combatTypes'

export interface CombatChoiceOverlayProps {
  table: CombatSlotTable
}

/** The provisional-cue band this feature already agrees on. */
const CANDIDATE_RING_OPACITY = 0.55
/** `CombatSlotHighlights.tsx`'s `HOVER_RING_OPACITY`, matched exactly. */
const HOVER_RING_OPACITY = 0.85
/** Same cream as `CombatSlotHighlights.tsx`'s `CANDIDATE_OUTLINE_COLOR` / `CombatCardSlots.tsx`'s
 *  `EmptyCardOutline` — the scene's established "here is a candidate" colour. */
const CANDIDATE_RING_COLOR = '#f4f1ea'
/** Multiples of the slot's own `half[0]`, never an absolute size, so a `combatSceneLayout.ts`
 *  retune resizes these automatically — `CombatSlotHighlights.tsx`'s `HOVER_RING_*_FACTOR` shape. */
const RING_INNER_FACTOR = 1.3
const RING_OUTER_FACTOR = 1.7
/** Lifts, in the same sub-millimetre band the rest of the scene uses to avoid z-fighting
 *  (`CANDIDATE_OUTLINE_LIFT` 0.01, `HOVER_RING_LIFT` 0.012). The click plane sits above both so the
 *  nearest-hit ordering against `CombatSkirmishClickTargets`' `y = 0` plane is explicit, not luck. */
const CANDIDATE_RING_LIFT = 0.014
const HOVER_RING_LIFT = 0.016
const CLICK_TARGET_LIFT = 0.02

const SIDES: readonly CombatSide[] = ['viewer', 'opponent']

function slotKey(row: number, side: CombatSide, kind: string, index: number): string {
  return `${row}|${side}|${kind}|${index}`
}

/**
 * Every placed unit's `CombatSlot`, by `CombatUnit.id` — the same `(row, side, kind, index)`
 * addressing `CombatUnitSlots.tsx` renders at, sharing the same two `state/combatModel.ts`
 * primitives so the two can never disagree.
 *
 * Allocates and calls the allocating/throwing `supportersBySide`/`sideOfUnit`; call from a
 * `useMemo`, never from a zustand selector.
 */
function unitSlotByUnitId(state: CombatState, table: CombatSlotTable): Map<string, CombatSlot> {
  const slotsByKey = new Map<string, CombatSlot>()
  for (const slot of table.slots) {
    slotsByKey.set(slotKey(slot.row, slot.side, slot.kind, slot.index), slot)
  }

  const byUnit = new Map<string, CombatSlot>()
  for (let row = 0; row < table.rowCount; row++) {
    const skirmish = state.skirmishes[row]
    if (!skirmish) continue
    for (const unitId of [skirmish.attackerUnit, skirmish.defenderUnit]) {
      if (unitId === null) continue // not yet paired on this side
      if (!state.units[unitId]) continue // dangling id — skip this one unit, never crash the scene
      let side: CombatSide
      try {
        side = sideOfUnit(state, unitId)
      } catch {
        continue // owner is neither attacker nor defender — malformed store data
      }
      const slot = slotsByKey.get(slotKey(row, side, 'frontline', 0))
      if (slot) byUnit.set(unitId, slot)
    }
    let bySide: Record<CombatSide, { id: string }[]>
    try {
      bySide = supportersBySide(state, row)
    } catch {
      // `supportersBySide` THROWS on a dangling supporter id or an owner who is neither battle
      // side. Caught per ROW so one malformed row costs that row's support highlights rather
      // than blanking the whole overlay — the same degrade-don't-crash philosophy
      // `CombatUnitSlots.tsx`'s per-unit `sideOfUnit` catch applies.
      continue
    }
    for (const side of SIDES) {
      bySide[side].forEach((unit, index) => {
        const slot = slotsByKey.get(slotKey(row, side, 'support', index))
        if (slot) byUnit.set(unit.id, slot)
      })
    }
  }
  return byUnit
}

/** A flat ring on the ground at a slot — the one shared primitive for both cues, differing only in
 *  colour, opacity and lift. Sized off the slot's own `half`, never a literal. */
function ChoiceRing({
  slot,
  color,
  opacity,
  lift,
}: {
  slot: CombatSlot
  color: string
  opacity: number
  lift: number
}) {
  return (
    <mesh
      position={[slot.position[0], slot.position[1] + lift, slot.position[2]]}
      rotation={[-Math.PI / 2, 0, 0]}
    >
      <ringGeometry
        args={[slot.half[0] * RING_INNER_FACTOR, slot.half[0] * RING_OUTER_FACTOR, 32]}
      />
      <meshBasicMaterial color={color} transparent opacity={opacity} depthWrite={false} />
    </mesh>
  )
}

export function CombatChoiceOverlay({ table }: CombatChoiceOverlayProps) {
  // The one allocation, `unitSlotByUnitId`, sits inside a `useMemo`.
  const combat = useCombatStore()
  const players = useGameStore((s) => s.players)
  const live = useIsLiveMode()
  // Subscribed, not memoised away: `setLegal` runs on its own refetch, independent of the reseed
  // `combat` reacts to, and it is what changes the answer below.
  useLiveLegalSeq()
  const [hoveredUnitId, setHoveredUnitId] = useState<string | null>(null)

  const slotByUnitId = useMemo(() => unitSlotByUnitId(combat, table), [combat, table])

  const colorIndexByPlayerId = useMemo(
    () => new Map(players.map((p) => [p.id as string, p.colorIndex])),
    [players],
  )

  // Mock mode renders nothing at all (this file's header: a branch, never a replacement), and a
  // spectator may watch but never act — `isSpectator` is `state/combatModel.ts`'s single predicate
  // for that, NOT `canAct`, which would hide the chooser from the very seat that owes it. Read
  // plainly per render, exactly as `CombatSkirmishClickTargets` reads its own gate.
  const candidateIds = live && !isSpectator(combat) ? combatChoiceCandidates() : null

  // Only the candidates this overlay can actually place. A candidate with no slot — a
  // battle-scoped `ChooseSplashCasualty` naming a STAGED unit — draws nothing here rather than
  // at a guessed position; the stall banner is that case's way out.
  const targets: { unitId: string; slot: CombatSlot }[] = []
  if (candidateIds) {
    for (const unitId of candidateIds) {
      const slot = slotByUnitId.get(unitId)
      if (slot) targets.push({ unitId, slot })
    }
  }

  if (targets.length === 0) return null

  const viewerColorIndex = colorIndexByPlayerId.get(combat.viewer)
  const accentColor =
    viewerColorIndex !== undefined ? playerColor(viewerColorIndex) : DROP_HIGHLIGHT_COLOR

  return (
    <>
      {targets.map(({ unitId, slot }) => (
        <group key={unitId}>
          <ChoiceRing
            slot={slot}
            color={CANDIDATE_RING_COLOR}
            opacity={CANDIDATE_RING_OPACITY}
            lift={CANDIDATE_RING_LIFT}
          />
          {hoveredUnitId === unitId && (
            <ChoiceRing
              slot={slot}
              color={accentColor}
              opacity={HOVER_RING_OPACITY}
              lift={HOVER_RING_LIFT}
            />
          )}
          <mesh
            position={[slot.position[0], slot.position[1] + CLICK_TARGET_LIFT, slot.position[2]]}
            rotation={[-Math.PI / 2, 0, 0]}
            onPointerOver={(e: ThreeEvent<PointerEvent>) => {
              e.stopPropagation()
              setHoveredUnitId(unitId)
            }}
            onPointerOut={() =>
              setHoveredUnitId((current) => (current === unitId ? null : current))
            }
            // H-N1: stop BOTH, so one click can never also resolve the row underneath.
            onPointerDown={(e: ThreeEvent<PointerEvent>) => e.stopPropagation()}
            onClick={(e: ThreeEvent<MouseEvent>) => {
              e.stopPropagation()
              // Submit only. No `combatStore` action runs, nothing is written optimistically, there
              // is nothing to roll back — the reseed is the only writer (README E2).
              submitCombatChoice(unitId)
            }}
          >
            <planeGeometry args={[slot.half[0] * 2, slot.half[1] * 2]} />
            {/* Invisible but pickable — `transparent`, `opacity: 0`, and NO `alphaTest`. */}
            <meshBasicMaterial transparent opacity={0} depthWrite={false} />
          </mesh>
        </group>
      ))}
    </>
  )
}

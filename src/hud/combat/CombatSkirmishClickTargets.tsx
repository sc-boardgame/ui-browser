/**
 * CombatSkirmishClickTargets — the resolve gesture (doc 09 §3.5, doc 10 §2.1's F.5). The fourth
 * child of `<CombatSkirmishRows>` (W2.0's composition point; this file never edits that one).
 *
 * IMPLEMENTED — milestone **F.5**. One invisible ground-plane hit mesh per row, spanning the row's
 * OWN footprint — the bounding box of every slot `table.slots` reports for that row (front line,
 * every support column, both card columns, both sides), never a literal — rendered **only** when
 * `step === 'RESOLVE_SKIRMISHES' && canAct(state, actingSide(state))` and the row is not yet in
 * `resolvedRows`. Clicking a target calls `resolveSkirmish(row)` (F.2) and nothing else.
 *
 * ## The §3.5 boundary — read doc 09 §3.5 before touching this file
 *
 * "Resolve" here means exactly one thing: the attacker clicks an unresolved row and
 * `resolveSkirmish(row)` marks it resolved (appends to `resolvedRows`, flips `faceUp` on both card
 * placements — F.2's own action, not this file's business). **This file does NOT**, and must never
 * grow to: roll dice, compare card values, decide a winner, destroy a unit, animate a reveal, show a
 * splash/outcome banner, trigger a retreat, or submit any `ResolveSkirmish` command. There is no
 * server this iteration (README D6) and no such command exists in this prototype's action set. If a
 * future change to this file adds any of the above, it has left F.5's scope — doc 09 §3.5 and doc 10
 * §2.1 both say so, twice, on purpose.
 *
 * ## Whose turn — never read `awaiting` directly
 *
 * `actingSide`/`canAct` (`state/combatModel.ts`, F.1) are the ONLY gate this file consults.
 * `actingBattleSide` returns `'ATTACKER'` unconditionally for `RESOLVE_SKIRMISHES`
 * (`BattleDecider.java:1186` — the engine's own `decideResolveSkirmish` compares against
 * `frame.attacker()` directly, never `frame.awaiting()`), which is exactly why this file must not
 * take a shortcut and read `state.awaiting` itself: doc 09 §1.2's measurement is that `awaiting` is
 * STALE throughout this step (left over from step 6's last confirm) and names the wrong player more
 * often than not. `CombatSkirmishClickTargets.test.tsx`'s "stale awaiting" case sets `awaiting` to the
 * side that is NOT acting and asserts the target still renders for the attacker — the milestone's own
 * live negative control for this trap.
 *
 * ## Materials, opacity, and doc 08 §5.3's check
 *
 * One `meshBasicMaterial` per target: `transparent: true`, `opacity: 0`, **no `alphaTest`**. Doc 08
 * §5.3's measured trap is `transparent` combined with a HARD `alphaTest` — that combination discards
 * every fragment once the (opacity-multiplied) alpha drops below the threshold, which is what made a
 * marker fully invisible in Iteration 7 rather than merely faint. This file avoids the trap by never
 * setting `alphaTest` at all: `Mesh.raycast()` (the method R3F's own event system calls) does not
 * consult `opacity`/`transparent`/`alphaTest` in the first place — it hit-tests the GEOMETRY against
 * the ray, gated only by `object.visible` (left at its default `true` here) and `material.side`. So
 * an `opacity: 0` plane is exactly as pickable as an opaque one; nothing here is a placeholder for a
 * missing hover affordance — the row deliberately renders NO visible cue for its own click target
 * (doc 10 §2.1 never asks for one, and doc 09 §3.5's "the row dims" cue belongs to the CARD placements
 * `resolveSkirmish` already flips `faceUp` on, not to a highlight this file would own). Had a visible
 * affordance been wanted, this feature's established provisional-cue band is `0.55`
 * (`PENDING_OPACITY`/`CARRIED_PLANET_OPACITY`/`EMPTY_CARD_OUTLINE_OPACITY`/`CANDIDATE_OUTLINE_OPACITY`
 * all agree) — noted here so a future visual pass reaches for that number rather than inventing one.
 *
 * ## No `@react-three/fiber` hook of its own
 *
 * Like `CombatCardSlots.tsx`/`CombatSlotHighlights.tsx`/`CombatBackdrop.tsx`, this file calls only
 * `useMemo` — no R3F hook — so it mounts identically under a real `<Canvas>` or under plain
 * `react-dom` (`CombatSkirmishClickTargets.test.tsx` uses the latter, the same
 * `createRoot`/`dispatchEvent` idiom `CombatCardSlots.test.tsx` already established for `onClick`).
 */
import { useMemo } from 'react'
import type { ThreeEvent } from '@react-three/fiber'
import { useCombatStore } from '../../state/combatStore'
import { actingSide, canAct } from '../../state/combatModel'
import type { CombatSlotTable } from './combatTypes'

export interface CombatSkirmishClickTargetsProps {
  table: CombatSlotTable
}

/** One row's clickable footprint — the bounding box of every slot `table.slots` reports for that
 *  row, on the ground plane. */
interface RowTarget {
  row: number
  position: [number, number, number]
  half: [number, number]
}

/**
 * The bounding box of every slot in `table.slots` whose `row === row` — front line, every support
 * column, both card columns, both sides — expanded by each slot's own `half`. `null` for a row with
 * no slots (never reachable for `row < table.rowCount`, `combatSlots()`'s own contract, but this
 * stays total rather than assuming it).
 *
 * Never a literal: the footprint is exactly what the real slot table reports, so a geometry retune
 * anywhere in `combatSceneLayout.ts` (frozen this wave, H7, but read freely) resizes the row's click
 * target automatically and a click target can never sit where a row isn't.
 */
function rowFootprint(table: CombatSlotTable, row: number): RowTarget | null {
  let minX = Infinity
  let maxX = -Infinity
  let minZ = Infinity
  let maxZ = -Infinity
  let found = false
  for (const slot of table.slots) {
    if (slot.row !== row) continue
    found = true
    const [x, , z] = slot.position
    const [hx, hz] = slot.half
    minX = Math.min(minX, x - hx)
    maxX = Math.max(maxX, x + hx)
    minZ = Math.min(minZ, z - hz)
    maxZ = Math.max(maxZ, z + hz)
  }
  if (!found) return null
  return {
    row,
    position: [(minX + maxX) / 2, 0, (minZ + maxZ) / 2],
    half: [(maxX - minX) / 2, (maxZ - minZ) / 2],
  }
}

export function CombatSkirmishClickTargets({ table }: CombatSkirmishClickTargetsProps) {
  // Whole-store subscription — same H3 reasoning `CombatUnitSlots`/`CombatCardSlots` already state:
  // this component reacts to ANY battle change (a resolve, a phase confirm) and `resolvedRows`/`step`
  // are plain field reads, never a per-`getSnapshot` allocation.
  const combat = useCombatStore()
  const resolveSkirmish = useCombatStore((s) => s.resolveSkirmish)

  // The ONE gate this file consults — never `state.awaiting` directly (see this file's header).
  const acting = actingSide(combat)
  const showTargets =
    combat.step === 'RESOLVE_SKIRMISHES' && acting !== null && canAct(combat, acting)

  const targets = useMemo(() => {
    if (!showTargets) return []
    const rows: RowTarget[] = []
    for (let row = 0; row < table.rowCount; row++) {
      if (combat.resolvedRows.includes(row)) continue // already resolved: no target (F.5's own gate)
      const fp = rowFootprint(table, row)
      if (fp) rows.push(fp)
    }
    return rows
  }, [showTargets, table, combat.resolvedRows])

  if (!showTargets) return null

  return (
    <>
      {targets.map(({ row, position, half }) => (
        <mesh
          key={row}
          position={position}
          rotation={[-Math.PI / 2, 0, 0]}
          onClick={(e: ThreeEvent<MouseEvent>) => {
            e.stopPropagation()
            resolveSkirmish(row)
          }}
        >
          <planeGeometry args={[half[0] * 2, half[1] * 2]} />
          {/* Invisible but pickable — see this file's header for why `opacity: 0` with no
              `alphaTest` stays raycast-hittable (doc 08 §5.3's check). */}
          <meshBasicMaterial transparent opacity={0} depthWrite={false} />
        </mesh>
      ))}
    </>
  )
}

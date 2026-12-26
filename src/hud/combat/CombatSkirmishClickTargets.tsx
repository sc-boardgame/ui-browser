/**
 * CombatSkirmishClickTargets — the resolve gesture. The fourth child of `<CombatSkirmishRows>`
 * (W2.0's composition point; this file never edits that one).
 *
 * One invisible ground-plane hit mesh per row, spanning the row's OWN footprint — the bounding
 * box of every slot `table.slots` reports for that row (front line, every support column, both
 * card columns, both sides), never a literal — rendered **only** when `step ===
 * 'RESOLVE_SKIRMISHES' && canAct(state, actingSide(state))`.
 */
import type { ThreeEvent } from '@react-three/fiber'
import { useCombatStore } from '../../state/combatStore'
import { actingSide, canAct } from '../../state/combatModel'
// `hud/** -> live/**` is the allowed import edge (`live/importBoundary.test.ts`).
import { useIsLiveMode, useLiveLegalSeq } from '../../live/liveReact'
import { combatAcceptsResolveSkirmish, submitCombatResolveSkirmish } from '../../live/liveGestures'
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
 * The bounding box of every slot in `table.slots` whose `row === row` — front line, every
 * support column, both card columns, both sides — expanded by each slot's own `half`. `null` for
 * a row with no slots (never reachable for `row < table.rowCount`, `combatSlots`'s own contract,
 * but this stays total rather than assuming it).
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
  const combat = useCombatStore()
  const resolveSkirmish = useCombatStore((s) => s.resolveSkirmish)

  // `live` picks the branch.
  const live = useIsLiveMode()
  useLiveLegalSeq()

  // The ONE gate this file consults — never `state.awaiting` directly.
  const acting = actingSide(combat)
  const showTargets =
    combat.step === 'RESOLVE_SKIRMISHES' && acting !== null && canAct(combat, acting)

  const targets: RowTarget[] = []
  if (showTargets) {
    for (let row = 0; row < table.rowCount; row++) {
      // `combat.resolvedRows` is deliberately NOT consulted here even though it exists on the
      // projected state; asking `legal` is the whole point.
      const clickable = live
        ? combatAcceptsResolveSkirmish(row)
        : !combat.resolvedRows.includes(row)
      if (!clickable) continue
      const fp = rowFootprint(table, row)
      if (fp) targets.push(fp)
    }
  }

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
            // Live: submit only — no `combatStore` action runs, no optimistic write, nothing to
            // roll back. The reseed marks the row resolved, if the server agrees.
            if (live) {
              submitCombatResolveSkirmish(row)
            } else {
              resolveSkirmish(row)
            }
          }}
        >
          <planeGeometry args={[half[0] * 2, half[1] * 2]} />
          <meshBasicMaterial transparent opacity={0} depthWrite={false} />
        </mesh>
      ))}
    </>
  )
}

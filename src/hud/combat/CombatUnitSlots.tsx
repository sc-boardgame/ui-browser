/**
 * CombatUnitSlots — front-line and support unit models at their slot positions (doc 03 §6.2).
 *
 * Milestone **B.5**. One of the three children `<CombatSkirmishRows>` composes (doc 03 §7) — never
 * mounted or positioned by anything else.
 *
 * ## Where a unit comes from, and where it goes on the ground
 *
 * The slot TABLE (`combatSceneLayout.ts`'s `combatSlots`) knows nothing about unit identity — it is
 * pure geometry keyed by `(row, side, kind, index)`. This file is the one place that resolves WHICH
 * `CombatUnit` occupies each geometric slot: `state.skirmishes[row].attackerUnit`/`defenderUnit` for
 * the two front lines (through `sideOfUnit`, so the screen side is derived the same way everywhere —
 * README D3), and `supportersBySide(state, row)` for the support columns, in that array's own order
 * (index 0 = first in `supportingUnits` on that side). Matching a resolved unit back to its
 * `CombatSlot` is a plain `(row, side, kind, index)` lookup into the table — never a re-derivation of
 * a position, so a highlight (D.3) and a rendered unit can never disagree (doc 03 §3).
 *
 * `supportersBySide`/`sideOfUnit` ALLOCATE and can THROW on a dangling unit id or an owner that is
 * neither attacker nor defender (`state/combatModel.ts`'s own header). Both are called from inside a
 * `useMemo`, never a zustand selector (H3, doc 08 §5.1), and a thrown `sideOfUnit` for one malformed
 * front-line entry is caught per-unit so one bad id degrades that one slot rather than blanking the
 * whole battlefield (doc 03 §3.4's TOTAL philosophy, applied to store data instead of layout input).
 *
 * ## H4 — real 3D, not a placeholder
 *
 * Every unit renders through `scene/map/tokens/UnitModel.tsx` (the SAME component the map paints its
 * own tokens with) via `unitModelFor(unit.unitDefId, unit.race)` — the documented helper for a WIRE
 * unit id, and this is its fourth named call site (its own header lists three; `CombatStagingArea`,
 * B.6, is the true fourth — this is the fifth, and the header there is amended accordingly by not
 * needing to be, since `unitModelFor`'s own file already generalizes past a fixed count). Colour is
 * `state/palette.ts`'s `ownerColor()`, resolved `owner -> gameStore.players -> colorIndex ->
 * playerColor(colorIndex)` exactly as `CombatStagingArea.tsx` (B.6) already does — degrading to
 * `raceColor(unit.race)` when the owner has no seeded `PlayerSummary` (EXAMPLE_BATTLE's opponent is
 * deliberately that case, doc 06 §3.1); `ownerColor` consolidates what used to be a verbatim-copied
 * local `unitColor` in both files. `CombatUnit` has **no colour field of its own** — do not read a
 * `unit.colorIndex` that does not exist.
 *
 * **Model scale.** `unitModelFor`'s own per-type `scale`, multiplied by the one combat-wide
 * `COMBAT_UNIT_SCALE`. Doc 03 §6.2 describes this as a wrapping `<group scale>` around an untouched
 * `<UnitModel>`; this file instead pre-multiplies the single number and hands it to `UnitModel`'s own
 * `scale` prop. The two are mathematically identical (an `Object3D`'s own `position` is never affected
 * by ITS OWN `scale` — only its children's geometry is — so composing two nested scales or multiplying
 * them into one number before a single `UnitModel` produces the same matrix) and this file's choice
 * keeps `UnitModel` no less untouched (no new prop, same public contract) while keeping the value
 * directly assertable on the one mocked component a test can see (see the colocated test's header).
 *
 * ## The drag source half a support unit needs (doc 04 §3's `from: { kind: 'support', row }`)
 *
 * `CombatDragPayload.from` is explicitly bidirectional — a placed supporter can be re-dragged into a
 * different row or back to staging (`CBT-BG-090`, doc 04 §6's release table, doc 07 §7 step 6). Only
 * this file ever renders a placed supporter, and doc 08 §3's one-owner-per-file map gives this file to
 * B.5 alone forever after — nobody downstream can add the trigger later. So it is wired here: a
 * **viewer-side support** unit's model is wrapped in a `<group onPointerDown>` that calls
 * `useCombatDrag().startDrag(...)`, mirroring `CombatStagingArea`'s `onPress` exactly (same payload
 * shape, same `e.stopPropagation()`, same `clientX`/`clientY` source —
 * `scene/map/RouteMarkers.tsx`/`Planet.tsx`'s own `e.nativeEvent.clientX/Y` idiom). `useCombatDrag()`
 * is the Wave-0 no-op-safe default until D.1 lands a real provider (its own header states exactly
 * this is safe four waves early — `CombatStagingArea` already relies on it). Front-line units are
 * never a drag source (`CBT-BG-040` pairs them before step 5 begins); opponent units of any kind are
 * never a drag source (only the right side is controllable, README D3) — both get a bare `<UnitModel>`
 * with no wrapping group and no attached handler at all, the same "no handler, not a disabled one"
 * contract `StagingTile`'s own header states.
 *
 * ⚠ **The unit being dragged disappears from the scene for the duration and reappears on a miss** —
 * `StagingCanvas.ParkedItem`'s `if (draggedId === item.id) return null` pattern (doc 04 §6), read here
 * off `combatDragStore`'s `dragging`/`payload` fields (real from Wave 0; only the store's ACTIONS
 * throw before D.1). The in-flight model itself is `CombatDragGhost`'s job (D.3), not this file's.
 *
 * A front-line slot is never empty (`CBT-BG-040`). A support slot list is exactly as long as that
 * side's supporter count in that row — no reserved empty support slots (doc 03 §6.2/§6.3).
 */
import { useMemo } from 'react'
import type { ThreeEvent } from '@react-three/fiber'
import { UnitModel } from '../../scene/map/tokens/UnitModel'
import { unitModelFor } from '../../scene/map/tokens/unitModelFor'
import { ownerColor } from '../../state/palette'
import { useCombatStore } from '../../state/combatStore'
import { sideOfUnit, supportersBySide } from '../../state/combatModel'
import { useGameStore } from '../../state/gameStore'
import { useCombatDrag } from './combatDragApi'
import { useCombatDragStore } from './combatDragStore'
import { COMBAT_UNIT_SCALE } from './combatSceneLayout'
import type {
  CombatDragPayload,
  CombatSlot,
  CombatSlotKind,
  CombatSlotTable,
  CombatSide,
  CombatState,
  CombatUnit,
} from './combatTypes'

export interface CombatUnitSlotsProps {
  table: CombatSlotTable
}

/** One resolved (unit, geometric-slot-address) pairing. `kind` is narrowed to the two kinds this
 *  file ever places — `combatSlots` also emits `standardCard`/`reinforcementCard`, C.2's business. */
interface PlacedUnit {
  unit: CombatUnit
  row: number
  side: CombatSide
  kind: Extract<CombatSlotKind, 'frontline' | 'support'>
  index: number
}

const SIDES: readonly CombatSide[] = ['viewer', 'opponent']

function slotKey(row: number, side: CombatSide, kind: CombatSlotKind, index: number): string {
  return `${row}|${side}|${kind}|${index}`
}

/**
 * Every front-line and support unit currently on the board, across the RENDERED rows only
 * (`table.rowCount`, which already reflects `MAX_RENDERED_ROWS` — doc 03 §3.4). Allocates (builds an
 * array and calls the allocating `supportersBySide`); call from a `useMemo`, never a selector (H3).
 */
function placedUnits(state: CombatState, rowCount: number): PlacedUnit[] {
  const entries: PlacedUnit[] = []
  for (let row = 0; row < rowCount; row++) {
    const skirmish = state.skirmishes[row]
    if (!skirmish) continue
    for (const unitId of [skirmish.attackerUnit, skirmish.defenderUnit]) {
      // [Wave 2, W2.0 skeleton] `attackerUnit`/`defenderUnit` are now `string | null` — a row that
      // is not yet paired on this side (doc 09 §3.2). Skipping one side's slot is exactly the
      // per-unit skip the dangling-id guard below already performs, so one empty row never blanks
      // the board. **G.1 owns this file** and item 1's real handling; this guard is the minimum
      // that keeps the skeleton's green bar (doc 10 §1's CORRECTION).
      if (unitId === null) continue
      const unit = state.units[unitId]
      if (!unit) continue // dangling id in store data — skip this one slot, never crash the scene
      try {
        entries.push({ unit, row, side: sideOfUnit(state, unitId), kind: 'frontline', index: 0 })
      } catch {
        // owner is neither attacker nor defender — malformed store data; skip, don't blank the board
      }
    }
    const bySide = supportersBySide(state, row)
    for (const side of SIDES) {
      bySide[side].forEach((unit, index) => {
        entries.push({ unit, row, side, kind: 'support', index })
      })
    }
  }
  return entries
}

export function CombatUnitSlots({ table }: CombatUnitSlotsProps) {
  // Whole-store subscription, exactly like `CombatViewport.tsx`'s own: this component must react to
  // ANY battle change (a drag reassigning a supporter) and there is no narrower snapshot to select
  // that wouldn't just be this same allocation one level up (H3 is about a SELECTOR allocating per
  // `getSnapshot`, not about reading the whole store — `placedUnits` itself runs in the `useMemo`
  // below, never inside this hook call).
  const combat = useCombatStore()
  const players = useGameStore((s) => s.players)
  const { startDrag } = useCombatDrag()
  // A primitive read (a string id or null), not an object/array — safe straight off the selector.
  // [Wave 2, W2.0 skeleton] `CombatDragPayload` is now a discriminated union, so the `unitId` read
  // narrows on `kind` first — a `'combatCard'` drag has no unit to hide. **G.1 owns this file.**
  const draggedUnitId = useCombatDragStore((s) =>
    s.dragging && s.payload?.kind === 'combatUnit' ? s.payload.unitId : null,
  )

  const colorIndexById = useMemo(
    () => new Map(players.map((p) => [p.id as string, p.colorIndex])),
    [players],
  )

  const slotsByKey = useMemo(() => {
    const map = new Map<string, CombatSlot>()
    for (const slot of table.slots) map.set(slotKey(slot.row, slot.side, slot.kind, slot.index), slot)
    return map
  }, [table])

  const placed = useMemo(() => placedUnits(combat, table.rowCount), [combat, table.rowCount])

  return (
    <>
      {placed.map(({ unit, row, side, kind, index }) => {
        // Mid-drag: the real model in the scene IS the ghost (`CombatDragGhost`, D.3) — this one
        // disappears for the duration, `StagingCanvas.ParkedItem`'s pattern (doc 04 §6).
        if (unit.id === draggedUnitId) return null

        const slot = slotsByKey.get(slotKey(row, side, kind, index))
        if (!slot) return null // table/store disagreement — never render at a guessed position

        const color = ownerColor(colorIndexById, unit.owner, unit.race)
        const { url, scale } = unitModelFor(unit.unitDefId, unit.race)
        const model = (
          <UnitModel
            modelUrl={url}
            color={color}
            scale={scale * COMBAT_UNIT_SCALE}
            position={slot.position}
          />
        )

        // Only a viewer-side SUPPORT unit is a drag source (front line is fixed by `CBT-BG-040`;
        // the opponent's units are never draggable, README D3). No handler at all otherwise — the
        // same "no handler, not a disabled one" contract `StagingTile.tsx` states for its own tiles.
        if (kind !== 'support' || side !== 'viewer') return <group key={unit.id}>{model}</group>

        const handlePointerDown = (e: ThreeEvent<PointerEvent>) => {
          e.stopPropagation()
          const payload: CombatDragPayload = {
            kind: 'combatUnit',
            unitId: unit.id,
            from: { kind: 'support', row },
            unitDefId: unit.unitDefId,
            color,
          }
          startDrag(payload, e.nativeEvent.clientX, e.nativeEvent.clientY)
        }
        return (
          <group key={unit.id} onPointerDown={handlePointerDown}>
            {model}
          </group>
        )
      })}
    </>
  )
}

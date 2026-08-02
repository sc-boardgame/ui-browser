/**
 * CombatDragProvider — the combat viewport's one drag controller (doc 04 §3).
 *
 * ⚠ **Wave-0 SKELETON — a pass-through.** It renders `{children}` and provides nothing, so the
 * subtree it wraps still mounts. (It deliberately does **not** `return null`: `<CombatViewport>`
 * wraps *both* `<CombatScene/>` and `<CombatChrome/>` in this provider, and a null-rendering
 * provider would blank the entire viewport for the two waves between B.1 and D.1 — exactly the
 * "component that never appears" crash class doc 08 §8 warns about.) Milestone **D.1** owns this
 * file.
 *
 * ## The gesture, end to end (doc 04 §2)
 *
 * ```
 * pointerdown on a staging tile (DOM, band 2 right)
 *   └─ startDrag({ kind: 'combatUnit', unitId, from, unitDefId, color }, clientX, clientY)
 *        └─ combatDragStore.begin(payload)        ← discrete: one React state flip
 *        └─ window pointermove listeners attached
 *
 * pointermove (every event, NO React state)
 *   └─ setCombatPointer(clientX, clientY)         ← module-level ref
 *   └─ <CombatDragGhost> reads it in useFrame → combatGroundPoint() → moves the 3D model
 *   └─ nearestSlot(...) → setHoveredSlotId(id)    ← no-op-when-unchanged setter
 *
 * pointerup
 *   └─ nearestSlot(ground, candidateSlotsFor(payload, table), COMBAT_SNAP_RADIUS)
 *        ├─ hit  → combatStore.assignSupport(unitId, row)
 *        └─ miss → snap back to staging (silent — no toast)
 * ```
 *
 * **There is no floating DOM ghost.** This repo's convention for a drag heading into a 3D scene is
 * that *the real model in the scene is the ghost* — stated in `buildDragApi.ts`'s `target: 'toMap'`
 * branch and reaffirmed by Iteration 7's `SetupCarriedPiece.tsx`, which deleted a hand-copied DOM
 * chip for exactly this reason. `<CombatDragGhost>` is that layer here.
 *
 * ## Continuous vs. discrete state (hookup guide §1.8)
 *
 * | Value | Frequency | Where it lives |
 * |---|---|---|
 * | pointer client x/y | every `pointermove` | module ref — `combatDragPointer.ts` |
 * | the ghost's world position | every frame | derived in `useFrame`, never stored |
 * | `dragging`, active payload | once per gesture | `combatDragStore` (zustand) |
 * | `hoveredSlotId` | only when the slot changes | `combatDragStore`, **no-op-when-unchanged** setter |
 *
 * That last row is the one that bites: a naïve `setHoveredSlotId` on every `pointermove` re-renders
 * the whole row tree at pointer frequency.
 *
 * Listener teardown uses the same `onUp`-shaped closure `BuildDragContext` does, so there is no path
 * that leaves listeners attached; `pointercancel` and pointer-leaves-window are treated as a miss.
 */
import type { ReactNode } from 'react'

export interface CombatDragProviderProps {
  children: ReactNode
}

export function CombatDragProvider({ children }: CombatDragProviderProps) {
  return <>{children}</>
}

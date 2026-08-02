/**
 * combatDragPointer — the drag pointer's module-level ref (doc 04 §3).
 *
 * ⚠ **Wave-0 SKELETON.** Both bodies are `throw new Error('not implemented: D.1')`. Milestone
 * **D.1** owns this file.
 *
 * The pointer's client x/y is written on **every** `pointermove`, which per the repo's standing rule
 * (hookup guide §1.8, `placementStore.ts`'s header) makes it a continuous value: a module-level ref,
 * never React state and never zustand. `<CombatDragGhost>` reads it in `useFrame` and feeds it
 * through `combatGroundPoint()`; nothing re-renders.
 *
 * Sibling of `combatPan.ts`, which holds the other continuous value in this feature.
 */

/** Record the latest pointer position, in CLIENT coordinates (the ghost normalizes against the
 *  canvas rect itself, because `combatGroundPoint` takes 0..1 canvas-relative inputs). */
export function setCombatPointer(_clientX: number, _clientY: number): void {
  throw new Error('not implemented: D.1')
}

/** The latest pointer position. */
export function getCombatPointer(): { clientX: number; clientY: number } {
  throw new Error('not implemented: D.1')
}

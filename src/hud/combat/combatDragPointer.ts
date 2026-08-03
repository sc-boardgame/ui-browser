/**
 * combatDragPointer — the drag pointer's module-level ref (doc 04 §3).
 *
 * Milestone **D.1**. Owns this file and `combatDragPointer.test.ts` beside it.
 *
 * The pointer's client x/y is written on **every** `pointermove`, which per the repo's standing rule
 * (hookup guide §1.8, `placementStore.ts`'s header) makes it a continuous value: a module-level ref,
 * never React state and never zustand. `<CombatDragGhost>` (D.3) reads it in `useFrame` and feeds it
 * through `combatGroundPoint()`; nothing here ever triggers a React re-render.
 *
 * Sibling of `combatPan.ts`, which holds the other continuous value in this feature — same
 * `finite()`-style defensive discipline: a non-finite write (a synthetic/malformed `PointerEvent`,
 * or a test dispatching a partial one) is ignored per-axis rather than corrupting the ref with `NaN`,
 * which would otherwise propagate into `combatGroundPoint`'s ray maths and produce a `NaN` position
 * on a THREE object — an unrecoverable matrix state (`combatSceneLayout.ts`'s own `finite()` header
 * comment names the exact same hazard).
 *
 * `getCombatPointer()` returns the SAME object reference until the next `setCombatPointer` call —
 * allocates on write, not on read — so a caller polling it every frame (`useFrame`, not a zustand
 * `getSnapshot`) never forces a fresh object out of a function that runs at pointer/frame frequency.
 */

let clientX = 0
let clientY = 0
let snapshot: { clientX: number; clientY: number } = { clientX, clientY }

/** Record the latest pointer position, in CLIENT coordinates (the ghost normalizes against the
 *  canvas rect itself, because `combatGroundPoint` takes 0..1 canvas-relative inputs). A non-finite
 *  value on either axis is ignored, keeping the last good value on that axis rather than corrupting
 *  the ref. */
export function setCombatPointer(nextClientX: number, nextClientY: number): void {
  if (Number.isFinite(nextClientX)) clientX = nextClientX
  if (Number.isFinite(nextClientY)) clientY = nextClientY
  snapshot = { clientX, clientY }
}

/** The latest pointer position. Referentially stable across repeated reads until the next write. */
export function getCombatPointer(): { clientX: number; clientY: number } {
  return snapshot
}

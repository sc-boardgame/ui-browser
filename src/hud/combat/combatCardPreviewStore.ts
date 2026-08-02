/**
 * combatCardPreviewStore — the prominent card display's DISCRETE state (doc 09 / doc 10 §2.4, item
 * 4). `CombatCardPreviewState`'s own header comment in `combatTypes.ts` records the design in full;
 * this file is the store that implements it.
 *
 * ⚠ **W2.0 SKELETON.** The state fields are real (so the shape is importable from the first commit);
 * every action body is `throw new Error('not implemented: G.5')`. Milestone **G.5** owns this file
 * and `combatCardPreviewStore.test.ts` beside it.
 *
 * Lives in `hud/combat/` rather than on `state/combatStore.ts` — the deliberate contrast that
 * store's own header draws: *transient interaction state with exactly one consumer subtree stays in
 * `hud/combat/`*, and `combatDragStore.ts` is the precedent (a hover is not a battle fact).
 *
 * ⚠ Both setters must be a no-op when the value is unchanged — return the same state object so
 * zustand's `Object.is` skips the notification, the same discipline `combatDragStore.setHoveredSlotId`
 * already has and has a `toBe` test for. Nothing in this feature may read the pointer in `useFrame`.
 */
import { create } from 'zustand'
import type { CardId } from '../../engine/types'
import type { CombatCardPreviewState, CombatSide } from './combatTypes'

export const useCombatCardPreviewStore = create<CombatCardPreviewState>(() => ({
  hovered: { viewer: null, opponent: null },
  locked: { viewer: null, opponent: null },

  setHovered: () => {
    throw new Error('not implemented: G.5')
  },
  toggleLocked: () => {
    throw new Error('not implemented: G.5')
  },
}))

/** `locked` wins over `hovered`, per side (`CombatCardPreviewState`'s own header comment). */
export function selectPreview(_s: CombatCardPreviewState, _side: CombatSide): CardId | null {
  throw new Error('not implemented: G.5')
}

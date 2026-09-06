/**
 * combatCardPreviewStore — the prominent card display's DISCRETE state (doc 09 / doc 10 §2.4, item
 * 4). `CombatCardPreviewState`'s own header comment in `combatTypes.ts` records the design in full;
 * this file is the store that implements it. Milestone **G.5** — filled in from the Wave-0 skeleton.
 * Owns this file and `combatCardPreviewStore.test.ts` beside it.
 *
 * Lives in `hud/combat/` rather than on `state/combatStore.ts` — the deliberate contrast that
 * store's own header draws: *transient interaction state with exactly one consumer subtree stays in
 * `hud/combat/`*, and `combatDragStore.ts` is the precedent (a hover is not a battle fact).
 *
 * ## The lock/unlock state machine, precisely
 *
 * - `setHovered(side, id)` — R3F's `onPointerOver`/`onPointerOut` calls this directly. It never
 *   reads or touches `locked`: hovering a card while that side is locked updates `hovered` exactly
 *   as it would unlocked, but `selectPreview` still shows the LOCKED card (locked wins — see below),
 *   so **a hover while locked has no visible effect** until the lock is released. This is the
 *   simplest rule that satisfies "hovering elsewhere does not disturb a locked side": nothing about
 *   hovering needs to know whether the side is locked, because the read side (`selectPreview`)
 *   already prioritises `locked`.
 * - `toggleLocked(side, id)` — click semantics, verbatim from the ask: clicking the card already
 *   LOCKED on this side clears it (`locked[side] = null`, which makes `selectPreview` fall back to
 *   `hovered[side]`, not to a forced `null`); clicking any OTHER card of this side (including when
 *   nothing is locked yet) replaces `locked[side]` with it. **The other side's `locked`/`hovered`
 *   are never read or written** — both setters update exactly one side's slot in one `set()`.
 * - `dismiss(side)` — the prominent display's OWN close, wired to a click on the big card itself
 *   (`CombatCardPreview.tsx`). It clears `locked[side]` AND `hovered[side]`, which is the whole
 *   difference from `toggleLocked`: the fall-back-to-`hovered` rule is right for un-locking a card
 *   in the row (the pointer is still on it, so the hover preview should return) and wrong for
 *   closing the display (the player asked for it to go). On touch it is the difference between
 *   working and not working at all — the tap that opens the display sets `hovered` on the way in
 *   and no `pointerout` ever follows, so a `locked`-only clear would leave the same card on screen.
 *
 * ⚠ Every action here is a no-op when nothing would change — it returns the same state object so
 * zustand's `Object.is` skips the notification, the same discipline `combatDragStore.setHoveredSlotId`
 * already has and has a `toBe` test for. `setHovered` needs this for real: R3F's pointer-over/out can
 * repeat the same id across renders. `toggleLocked`'s two branches always produce a value distinct
 * from the current one by construction (clearing what's already set, or setting something that
 * wasn't already it) — the guard is kept anyway, both for defence and so all three read as the same
 * discipline; `dismiss` on an already-closed side is the one case that genuinely repeats.
 * Nothing in this feature may read the pointer in `useFrame`.
 */
import { create } from 'zustand'
import type { CardId } from '../../engine/types'
import type { CombatCardPreviewState, CombatSide } from './combatTypes'

export const useCombatCardPreviewStore = create<CombatCardPreviewState>((set, get) => ({
  hovered: { viewer: null, opponent: null },
  locked: { viewer: null, opponent: null },

  setHovered: (side, id) => {
    if (get().hovered[side] === id) return
    set((state) => ({ hovered: { ...state.hovered, [side]: id } }))
  },

  toggleLocked: (side, id) => {
    const current = get().locked[side]
    const next = current === id ? null : id
    if (next === current) return
    set((state) => ({ locked: { ...state.locked, [side]: next } }))
  },

  dismiss: (side) => {
    const state = get()
    // Same no-op-when-unchanged discipline as the two setters above, over both slots at once:
    // dismissing a side that is already closed must not notify.
    if (state.locked[side] === null && state.hovered[side] === null) return
    set((s) => ({
      locked: { ...s.locked, [side]: null },
      hovered: { ...s.hovered, [side]: null },
    }))
  },
}))

/** `locked` wins over `hovered`, per side (`CombatCardPreviewState`'s own header comment). Clearing
 *  the lock falls back to `hovered`, never straight to `null`. */
export function selectPreview(s: CombatCardPreviewState, side: CombatSide): CardId | null {
  return s.locked[side] ?? s.hovered[side]
}

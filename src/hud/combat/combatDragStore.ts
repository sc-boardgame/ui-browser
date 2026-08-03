/**
 * combatDragStore — the combat drag's DISCRETE state (doc 04 §3).
 *
 * Milestone **D.1** — filled in from the Wave-0 skeleton. Owns this file and
 * `combatDragStore.test.ts` beside it.
 *
 * Lives in `hud/combat/` rather than `state/`, unlike `state/combatStore.ts`, and the split is
 * deliberate (doc 06 §1.2): this is **transient gesture state with exactly one consumer subtree**,
 * whereas the battle store must be openable from `live/**` without an import edge into `hud/**`.
 *
 * ## The H3 contract (doc 08 §5.1) — and why this file has NOTHING to memoize
 *
 * `state/combatStore.ts`'s `selectStaging` needed a `WeakMap` memo because it resolves an id array
 * to a FRESH `CombatUnit[]` on every call — the exact shape of Iteration 7's blank-page defect. This
 * store has no such derived collection: `dragging`/`payload`/`hoveredSlotId` are all plain fields, so
 * a selector like `useCombatDragStore((s) => s.hoveredSlotId)` reads a primitive/reference straight
 * off the state object with no per-call allocation, and `useCombatDragStore()` with no selector reads
 * the state object itself, which zustand only replaces on a real `set()` — never a fresh object per
 * `getSnapshot`. If a future consumer ever needs a DERIVED value off this store (e.g. "the candidate
 * slot ids for the in-flight payload"), that derivation belongs in a `useMemo` at the call site —
 * exactly as `CombatViewport.tsx` derives its `CombatLayoutInput` from `combatStore` — never inline
 * inside a selector callback here.
 *
 * ## `setHoveredSlotId` — no-op when unchanged
 *
 * Called on every `pointermove` (by whichever consumer computes the hover — `CombatDragGhost`'s
 * `useFrame`, D.3), so a naive `set()` on every call would re-render the whole row tree at pointer
 * frequency. Guarded by comparing against the CURRENT value via `get()` before calling `set()` at
 * all: when unchanged, `set()` is never invoked, so zustand's snapshot is the exact same object
 * (`Object.is`-equal) and no subscriber is notified — the identical guard `SetupStaging.tsx`'s header
 * describes (*"written to module refs / a no-op-when-unchanged store setter rather than to React
 * state"*). Proven by `combatDragStore.test.ts`'s referential-equality + zero-subscriber-call tests.
 */
import { create } from 'zustand'
import type { CombatDragPayload } from './combatTypes'

export interface CombatDragState {
  /** One flip per gesture. */
  dragging: boolean
  /** The in-flight payload, or `null`. */
  payload: CombatDragPayload | null
  /** `CombatSlot.id` of the slot the pointer is currently over, or `null`. */
  hoveredSlotId: string | null

  /** Start a gesture: flips `dragging`, stores `payload`, and clears any stale `hoveredSlotId` left
   *  over from a previous gesture (there is no candidate highlighted until the pointer has actually
   *  moved over one). */
  begin: (payload: CombatDragPayload) => void
  /** No-op when `id` equals the current value — see this file's header. */
  setHoveredSlotId: (id: string | null) => void
  /** Clear everything. Called on release, on `pointercancel`, and on unmount
   *  (`CombatDragContext.tsx`). */
  end: () => void
}

export const useCombatDragStore = create<CombatDragState>((set, get) => ({
  dragging: false,
  payload: null,
  hoveredSlotId: null,

  begin: (payload) => set({ dragging: true, payload, hoveredSlotId: null }),

  setHoveredSlotId: (id) => {
    if (get().hoveredSlotId === id) return
    set({ hoveredSlotId: id })
  },

  end: () => set({ dragging: false, payload: null, hoveredSlotId: null }),
}))

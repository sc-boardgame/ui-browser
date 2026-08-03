/**
 * combatDragApi — the combat drag's shared API and React context (doc 04 §3).
 *
 * Milestone **D.1** owns this file, `CombatDragContext.tsx`, `combatDragStore.ts` and
 * `combatDragPointer.ts`.
 *
 * The context object and the hook below were already real from the Wave-0 skeleton (a
 * `createContext` call has no body to throw from, and a `useCombatDrag` that threw would have broken
 * `<CombatStagingArea>` (B.6, wave 2) at **render** time, four waves before D.1 landed) — they mirror
 * `hud/build/buildDragApi.ts` verbatim, including its no-op-safe default, and D.1 changed nothing
 * here: no second payload `kind` was needed. `CombatDragContext.tsx` now provides a REAL
 * `startDrag`, so the no-op default below is exercised only outside `<CombatDragProvider>` (there is
 * none in this prototype — every source renders under it) or in a test that mounts a drag source in
 * isolation, exactly as `useBuildDrag`'s own default is.
 *
 * Split from the provider component the same way `buildDragApi.ts`/`BuildDragContext.tsx` are, for
 * the same two reasons: the `.tsx` then exports only a component (keeps fast-refresh happy), and a
 * drag SOURCE can import the hook without pulling in the provider.
 *
 * ## Why combat runs its own controller at all (README D2, doc 04 §1)
 *
 * Not pride — it is strictly LESS machinery. The map's path needs `live/cameraRegistry.ts` (one
 * module-level `LiveCameraController`; a second canvas registering itself would silently redirect
 * every build/setup drop's ground raycast to the combat camera) and `uiStore.dropTargets` (one flat
 * map; combat slots would enter `resolveSceneDropTarget`'s search for map drags and vice versa —
 * both silent wrong-answer failures, not crashes). Combat needs neither: its camera is **fixed**, so
 * `combatGroundPoint` is a closed-form inverse, and its slots are **deterministic**, so the hit test
 * searches a computed table that needs no registration.
 *
 * Net new machinery: one drag controller plus a 12-line `nearestSlot`. Everything else is a pure
 * function that had to exist for the scene to render at all.
 */
import { createContext, useContext } from 'react'
import type { CombatDragPayload } from './combatTypes'

export interface CombatDragApi {
  /** Begin a combat drag from a pointer-down at the given client coordinates. */
  startDrag: (payload: CombatDragPayload, clientX: number, clientY: number) => void
}

export const CombatDragContext = createContext<CombatDragApi | null>(null)

/** Access the drag controller. Returns a no-op-safe API outside a provider — defensive, and it is
 *  what lets a drag SOURCE land in an earlier wave than the controller (see this file's header). */
export function useCombatDrag(): CombatDragApi {
  return useContext(CombatDragContext) ?? { startDrag: () => {} }
}

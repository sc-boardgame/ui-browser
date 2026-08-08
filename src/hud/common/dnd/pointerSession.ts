/**
 * `pointerSession` — the shared pointer listener bookkeeping for every DOM drag in `hud/**`
 * (Iteration 13, **M2**; doc `.../iteration13/02-platform-foundations.md` §4).
 *
 * **This is a re-export.** The implementation lives in
 * [`scene/dnd/pointerSession.ts`](../../../scene/dnd/pointerSession.ts) — see that module's header
 * for the whole contract (the four bound events, `onCancel` vs `onUp`, the `pointerId` filter, the
 * best-effort capture, the idempotent disposer) and for why it had to live there.
 *
 * The short version: doc 02 §4.2 names *this* path for the new helper, but two of the eight drag
 * systems it must serve are in `scene/**`, and `hud/**` may import `scene/**` and never the
 * reverse. So the module moved down one layer and this file re-exports it, which is exactly what
 * `hud/build/placementDrag.ts` already does for `scene/dnd/clickVsDrag.ts` — the same shared-
 * predicate problem between the same two files, solved the same way (Iteration 6, Stream F, doc
 * `.../iteration6/08-destroy-targeting.md` §4.1).
 *
 * Every `hud/**` caller imports from here, so the plan's named path is the one in the source.
 */
export { ADOPT_FIRST_POINTER_ID, beginPointerSession, pointerIdOf } from '../../../scene/dnd/pointerSession'
export type { PointerSessionHandlers } from '../../../scene/dnd/pointerSession'

/**
 * `useLongPressHover` — the shared `hud/**` entry point for the long-press-as-hover gate
 * (Iteration 13, **M5**; doc `.../iteration13/02-platform-foundations.md` §5.2, hazard H5).
 *
 * **This is a re-export.** The implementation lives in
 * [`scene/dnd/longPressHover.ts`](../../scene/dnd/longPressHover.ts) — see that module's header
 * for the whole contract (mouse is a no-op, the H5 drag-cancels-the-timer rule, the per-pointer
 * ownership discipline, unconditional retraction) and for why it had to live there: one of this
 * milestone's five call sites, `scene/map/tokens/UnitModel.tsx`, is in `scene/**`, and `hud/**` may
 * import `scene/**` but never the reverse — the same forbidden-edge problem
 * `scene/dnd/pointerSession.ts`'s own header documents for `beginPointerSession` (M2), solved the
 * same way `hud/common/dnd/pointerSession.ts` already solves it for that hook.
 *
 * Every `hud/**` caller (`Card.tsx`, `CardHand.tsx`, `StagingModal.tsx`, `CombatCardSlots.tsx`)
 * imports from here, so the plan's named path is the one every one of THOSE four call sites uses.
 * `UnitModel.tsx` imports directly from `scene/dnd/longPressHover.ts` instead, for the same reason
 * it can't import this file.
 *
 * [Iteration 14, M9] `SELECT_PRESS_MS` (the "hold a card to OPEN it" duration — 05 §4.2) is
 * re-exported alongside `LONG_PRESS_MS` for the same reason every other name here is: its three
 * consumers (`CardHand`, `EventCardsInPlay`, `TechnologiesInPlay`) are all `hud/**`.
 */
export { LONG_PRESS_MS, SELECT_PRESS_MS, useLongPressHover } from '../../scene/dnd/longPressHover'
export type {
  LongPressHoverHandlers,
  LongPressPointerLike,
  UseLongPressHoverOptions,
} from '../../scene/dnd/longPressHover'

/**
 * `useLongPressHover` — the shared `hud/` entry point for the long-press-as-hover gate.
 *
 * `UnitModel.tsx` imports directly from `scene/dnd/longPressHover.ts` instead, for the same
 * reason it can't import this file.
 */
export { LONG_PRESS_MS, SELECT_PRESS_MS, useLongPressHover } from '../../scene/dnd/longPressHover'
export type {
  LongPressHoverHandlers,
  LongPressPointerLike,
  UseLongPressHoverOptions,
} from '../../scene/dnd/longPressHover'

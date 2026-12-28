import { inPlayEnlargedRect } from '../common/cardEnlargeAnchor'
import type { ModalPlacement } from '../common/Modal'
import { isPhoneSizedViewport } from '../common/phoneViewport'

const EDGE = 16
const MAX_WIDTH = 880

/** A card in the discard pile viewer: large enough to tell cards apart, with at least a row and a
 *  half of them showing on a phone. */
export function discardCardWidthPx(vw: number, vh: number): number {
  return Math.round(Math.min(150, Math.max(84, Math.min(0.12 * vw, 0.26 * vh))))
}

/** Beside the place where a card enlarges, so that it covers neither the pile nor the close button.
 *  A phone has no room for both: the pile takes the whole screen, and a tap puts the card away. */
export function discardViewerPlacement(vw: number, vh: number, scale: number): ModalPlacement {
  if (isPhoneSizedViewport(vw, vh)) {
    return {
      top: 'calc(var(--safe-top) + 8px)',
      left: 'calc(var(--safe-left) + 8px)',
      right: 'calc(var(--safe-right) + 8px)',
      width: 'auto',
      height: 'auto',
    }
  }
  const room = inPlayEnlargedRect(vw, vh, scale).left
  const width = Math.min(MAX_WIDTH, room - 2 * EDGE)
  return { top: '72px', left: `${(room - width) / 2}px`, width: `${width}px`, height: 'auto' }
}

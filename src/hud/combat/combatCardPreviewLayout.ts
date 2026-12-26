/**
 * Where a card on the battlefield is shown large when it is hovered, held or tapped: under the
 * units still to be placed, against its own side's screen edge. The two sides never overlap.
 */
import { COMBAT_HEADER_PX, COMBAT_STAGING_VH } from './combatLayout'
import { CARD_ASPECT } from '../common/cardGeometry'
import type { EnlargedRect } from '../common/cardEnlargeAnchor'
import type { CombatSide } from './combatTypes'

/** Clearance from the staging band's own bottom edge, and from the side's outer screen edge, px. */
const PREVIEW_MARGIN_PX = 12

/** Never shrink below this — under it the card stops being "prominent" at all. Same floor
 *  `cardEnlargeAnchor.ts`'s `stagingBelowEnlargedRect` uses for the same reason. */
const PREVIEW_MIN_WIDTH_PX = 200

/** Nor grow past this — the preview is a supplement to the battlefield, not a full-screen takeover. */
const PREVIEW_MAX_WIDTH_PX = 420

function clamp(value: number, min: number, max: number): number {
  return Math.min(Math.max(value, min), max)
}

/** Where the open field begins. */
export function combatPreviewBandBottomPx(viewportHeightPx: number): number {
  return COMBAT_HEADER_PX + (COMBAT_STAGING_VH / 100) * viewportHeightPx
}

/** The preview's rect for one side. On a phone the readable minimum is taller than the open field,
 *  so there the card moves up over the unit tray rather than off the bottom of the screen. */
export function combatCardPreviewRect(
  side: CombatSide,
  viewportWidth: number,
  viewportHeight: number,
): EnlargedRect {
  const fieldTop = combatPreviewBandBottomPx(viewportHeight) + PREVIEW_MARGIN_PX
  const availableHeight = Math.max(0, viewportHeight - fieldTop - PREVIEW_MARGIN_PX)
  const availableWidth = Math.max(0, viewportWidth / 2 - 2 * PREVIEW_MARGIN_PX)
  const widthFromHeight = availableHeight / CARD_ASPECT
  const width = clamp(
    Math.min(widthFromHeight, availableWidth),
    PREVIEW_MIN_WIDTH_PX,
    PREVIEW_MAX_WIDTH_PX,
  )
  const height = width * CARD_ASPECT
  const top = Math.max(0, Math.min(fieldTop, viewportHeight - PREVIEW_MARGIN_PX - height))
  const left =
    side === 'viewer' ? Math.max(0, viewportWidth - PREVIEW_MARGIN_PX - width) : PREVIEW_MARGIN_PX

  return { left, top, width, height }
}

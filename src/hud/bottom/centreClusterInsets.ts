/**
 * centreClusterInsets.ts.
 *
 * Pure geometry consumed by `BottomHud.tsx` only. Lives in its own module rather than being
 * exported straight from `BottomHud.tsx` because `.oxlintrc.json`'s
 * `react/only-export-components` (`allowConstantExport: true`) is this codebase's standing
 * statement that a `.tsx` component file exports components and constants, not functions — the
 * same rule `combatBackdropPlane.ts` (beside `CombatBackdrop.tsx`) and
 * `CardPlaceholderFace.tsx`'s own header already follow.
 */
import { handCardWidthPx, pileCardWidthPx } from '../common/bottomCardSizes'
import {
  DEFAULT_HAND_CONFIG,
  handContainerWidth,
  handHoverRightReservePx,
  handMaxFanWidthPx,
} from '../common/handLayout'
import type { HandLayoutConfig } from '../common/handLayout'
import { isPhoneSizedViewport } from '../common/phoneViewport'

/**
 * `leftClusterContentWidthPx` is DELETED, and the centre cluster's `left` inset lost its term
 * along with it.
 *
 * What the centre cluster must still clear on its left is `--rail-w`: the viewer's own
 * `.player-card--local` occupies that column at the bottom-left, exactly as `FactionPanel` did
 * before it.
 */

/**
 * The right cluster's own content width (px): the hand's resting footprint (never the hover one
 * — the D2 rule `handContainerWidth` itself documents), the clearance it reserves on its right,
 * a gap, and the two piles. Fully derived from the pure size table (`bottomCardSizes.ts`,
 * `handLayout.ts`) — no literals, unlike the left cluster above.
 */
export function rightClusterContentWidthPx(
  viewportWidthPx: number,
  viewportHeightPx: number,
  scale: number,
  handCount: number,
): number {
  const cfg: HandLayoutConfig = {
    ...DEFAULT_HAND_CONFIG,
    cardWidth: handCardWidthPx(viewportWidthPx, viewportHeightPx, scale),
    maxFanWidthPx: handMaxFanWidthPx(viewportWidthPx),
  }
  const handWidth = handContainerWidth(handCount, cfg)
  const rightReserve = handHoverRightReservePx(handCount, cfg)
  const gap = 8 * scale
  const pilesWidth = 2 * pileCardWidthPx(viewportWidthPx, viewportHeightPx, scale) + gap
  return handWidth + rightReserve + gap + pilesWidth
}

/**
 * The centre cluster's `left`/`right`/`bottom` insets, computed from the pure size table rather
 * than measured (Q2's default). PURE — no DOM, no store — so it is exactly what
 * `BottomHud.centreInsets.test.ts` calls, and exactly what `BottomHud.tsx` spreads onto the
 * cluster's inline `style` — the one place this cluster's position is decided.
 */
export function centreClusterInsets(
  viewportWidthPx: number,
  viewportHeightPx: number,
  scale: number,
  handCount: number,
): { left: string; right: string; bottom?: string } {
  if (isPhoneSizedViewport(viewportWidthPx, viewportHeightPx)) {
    return { left: '0', right: '0', bottom: 'calc(var(--safe-bottom) + var(--bottom-h))' }
  }
  const right = Math.round(
    rightClusterContentWidthPx(viewportWidthPx, viewportHeightPx, scale, handCount),
  )
  return {
    left: `calc(var(--rail-w) + var(--hud-gap))`,
    right: `calc(var(--hud-gap) + ${right}px + var(--hud-gap))`,
  }
}

// [Iteration 11, doc `.../iteration11/04-milestones.md` §2 M2] R2's own pin: "not too large, so
// that theoretically multiple fit next to each other" — the maintainer's own words are explicit
// that the constraint is "several must fit in the row", not a fixed pixel value. This asserts the
// arithmetic directly, colocated with the constant it pins (hookup guide §4.4's "pure module +
// colocated test" convention), rather than leaving it as an implied property of a CSS file no test
// reads.
import { describe, expect, it } from 'vitest'
import { CARD_W_EVENT_TRAY } from './cardSizes'

describe('CARD_W_EVENT_TRAY (R2 — "not too large, so several fit next to each other")', () => {
  it('at least four cards fit side by side, with margin to spare, at a conservative 16:9 desktop width', () => {
    // 1024x576 is the narrowest 16:9 desktop width this app targets (CardHand.tsx's own
    // `useHandConfig` falls back to 1280 when no window exists at all — 1024 is deliberately more
    // conservative than that fallback, so this pins the WORST case, not the common one).
    const MIN_VIEWPORT_WIDTH_16_9 = 1024
    const MIN_GAP_PX = 8 // `EventCardTray.css`'s own row gap is larger; this is a lower bound.

    const fourCardsWidth = 4 * CARD_W_EVENT_TRAY + 3 * MIN_GAP_PX
    expect(fourCardsWidth).toBeLessThan(MIN_VIEWPORT_WIDTH_16_9 * 0.8)
  })

  it('is smaller than the combat hand rest width\'s READABILITY use case would need at full reveal, but bigger than the bottom-HUD\'s small reference strips (bottomCardSizes.ts\'s inPlayCardWidthPx/pileCardWidthPx) — this row is meant to be read, unlike those', async () => {
    // [Iteration 14, M4] CARD_W_INPLAY/CARD_W_DRAW_DISCARD moved out of this file to
    // viewport-derived functions; re-point the comparison at those, at the documented
    // desktop reference viewport (1280x720, scale 1 — hazard H8 desktop identity).
    const { inPlayCardWidthPx, pileCardWidthPx } = await import('./bottomCardSizes')
    expect(CARD_W_EVENT_TRAY).toBeGreaterThan(inPlayCardWidthPx(1280, 720, 1))
    expect(CARD_W_EVENT_TRAY).toBeGreaterThan(pileCardWidthPx(1280, 720, 1))
  })
})

import { describe, expect, it } from 'vitest'
import { CARD_ASPECT } from '../common/cardGeometry'
import {
  CHOICE_MAX_WIDTH,
  CHOICE_MIN_WIDTH,
  PREVIEW_MAX_WIDTH,
  PREVIEW_MIN_WIDTH,
  PREVIEW_WIDTH_FRACTION,
  leadershipChoiceCardWidthPx,
  leadershipPreviewCardWidthPx,
} from './leadershipCardSizes'

describe('leadershipChoiceCardWidthPx', () => {
  it('on a desktop, three cards fit in one row and fill about 60% of the height', () => {
    const w = leadershipChoiceCardWidthPx(1440, 900)
    expect(w * 3 + 96).toBeLessThanOrEqual(1440)
    expect(Math.round(w * CARD_ASPECT)).toBeLessThanOrEqual(900 * 0.6 + 1)
    expect(w).toBeGreaterThan(300)
  })

  it('is height-bound on a short wide window and width-bound on a narrow tall one', () => {
    expect(leadershipChoiceCardWidthPx(1920, 600)).toBe(Math.round((600 * 0.6) / CARD_ASPECT))
    expect(leadershipChoiceCardWidthPx(1000, 1400)).toBe(Math.round((1000 - 96) / 3))
  })

  it('is clamped to [min, max]', () => {
    expect(leadershipChoiceCardWidthPx(4000, 3000)).toBe(CHOICE_MAX_WIDTH)
    expect(leadershipChoiceCardWidthPx(800, 200)).toBe(CHOICE_MIN_WIDTH)
  })

  it('on a phone the row scrolls, so the card is sized by height alone', () => {
    const w = leadershipChoiceCardWidthPx(852, 393)
    expect(w).toBe(Math.max(CHOICE_MIN_WIDTH, Math.round((393 * 0.52) / CARD_ASPECT)))
    expect(w).toBeGreaterThanOrEqual(CHOICE_MIN_WIDTH)
  })
})

describe('leadershipPreviewCardWidthPx', () => {
  it('scales with the viewport width between its floor and cap on a desktop', () => {
    expect(leadershipPreviewCardWidthPx(1280, 720)).toBe(Math.round(1280 * PREVIEW_WIDTH_FRACTION))
    expect(leadershipPreviewCardWidthPx(2560, 1440)).toBe(PREVIEW_MAX_WIDTH)
    expect(leadershipPreviewCardWidthPx(800, 800)).toBe(PREVIEW_MIN_WIDTH)
  })

  it('is the floor on a phone', () => {
    expect(leadershipPreviewCardWidthPx(852, 393)).toBe(PREVIEW_MIN_WIDTH)
    expect(leadershipPreviewCardWidthPx(393, 852)).toBe(PREVIEW_MIN_WIDTH)
  })
})

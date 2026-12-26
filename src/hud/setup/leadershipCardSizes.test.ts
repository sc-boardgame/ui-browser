import { describe, expect, it } from 'vitest'
import { CARD_ASPECT } from '../common/cardGeometry'
import {
  CHOICE_MAX_WIDTH,
  CHOICE_MIN_WIDTH_DESKTOP,
  CHOICE_MIN_WIDTH_PHONE,
  PREVIEW_MAX_WIDTH,
  PREVIEW_MIN_WIDTH,
  PREVIEW_WIDTH_FRACTION,
  leadershipChoiceCardWidthPx,
  leadershipPreviewCardWidthPx,
} from './leadershipCardSizes'

describe('leadershipChoiceCardWidthPx', () => {
  it.each([
    [1024, 768],
    [1280, 720],
    [1440, 900],
    [1920, 1080],
  ])('fits three cards in one row at half the height at %i×%i', (vw, vh) => {
    const width = leadershipChoiceCardWidthPx(vw, vh)
    expect(3 * width + 128).toBeLessThanOrEqual(vw)
    expect(width * CARD_ASPECT).toBeLessThanOrEqual(vh / 2 + 1)
    expect(width).toBeGreaterThanOrEqual(CHOICE_MIN_WIDTH_DESKTOP)
  })

  it.each([
    [667, 375],
    [844, 390],
    [932, 430],
  ])('leaves room for the card’s text beside it on a phone at %i×%i', (vw, vh) => {
    const width = leadershipChoiceCardWidthPx(vw, vh)
    expect(width).toBeGreaterThanOrEqual(CHOICE_MIN_WIDTH_PHONE)
    expect(6 * width).toBeLessThanOrEqual(vw)
    expect(width * CARD_ASPECT).toBeLessThanOrEqual(vh * 0.55)
  })

  it('stays between its limits', () => {
    expect(leadershipChoiceCardWidthPx(4000, 3000)).toBe(CHOICE_MAX_WIDTH)
    expect(leadershipChoiceCardWidthPx(800, 200)).toBe(CHOICE_MIN_WIDTH_PHONE)
    expect(leadershipChoiceCardWidthPx(800, 490)).toBeGreaterThanOrEqual(CHOICE_MIN_WIDTH_DESKTOP)
  })
})

describe('leadershipPreviewCardWidthPx', () => {
  it('scales with the viewport width between its floor and cap on a desktop', () => {
    expect(leadershipPreviewCardWidthPx(1280, 720)).toBe(Math.round(1280 * PREVIEW_WIDTH_FRACTION))
    expect(leadershipPreviewCardWidthPx(2560, 1440)).toBe(PREVIEW_MAX_WIDTH)
    expect(leadershipPreviewCardWidthPx(768, 1024)).toBeGreaterThanOrEqual(PREVIEW_MIN_WIDTH)
  })

  it('is the floor on a phone', () => {
    expect(leadershipPreviewCardWidthPx(852, 393)).toBe(PREVIEW_MIN_WIDTH)
    expect(leadershipPreviewCardWidthPx(393, 852)).toBe(PREVIEW_MIN_WIDTH)
  })
})

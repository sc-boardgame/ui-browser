import { describe, expect, it } from 'vitest'
import { inPlayCardWidthPx, pileCardWidthPx } from './bottomCardSizes'
import { eventTrayCardWidthPx } from './cardSizes'

const ASPECT = 2089 / 1354

describe('eventTrayCardWidthPx', () => {
  it.each([
    [1024, 768],
    [1280, 720],
    [1440, 900],
    [1920, 1080],
  ])('fits four cards side by side at %i×%i', (vw, vh) => {
    expect(4 * eventTrayCardWidthPx(vw, vh) + 3 * 16).toBeLessThan(vw * 0.9)
  })

  it.each([
    [667, 375],
    [844, 390],
    [932, 430],
  ])('shows a whole card and part of the next row’s space on a phone at %i×%i', (vw, vh) => {
    const width = eventTrayCardWidthPx(vw, vh)
    expect(width).toBeGreaterThanOrEqual(100)
    expect(width * ASPECT).toBeLessThan(vh * 0.6)
  })

  it('is larger than the small cards at the bottom, because these are read', () => {
    expect(eventTrayCardWidthPx(1280, 720)).toBeGreaterThan(inPlayCardWidthPx(1280, 720, 1))
    expect(eventTrayCardWidthPx(1280, 720)).toBeGreaterThan(pileCardWidthPx(1280, 720, 1))
  })
})

import { describe, expect, it } from 'vitest'
import { stagingBelowEnlargedRect } from './cardEnlargeAnchor'
import { inventoryLeftEdgePx, stagingRectPx } from '../build/buildLayout'
import { CARD_ASPECT } from './cardGeometry'

/**
 * The `'stagingBelow'` anchor (reported live: hovering a technology tile threw the enlarged card
 * up over the Inventory panel it was hovered in). The claims worth pinning are RELATIONAL — it sits
 * left of the Inventory panel, below Staging, above the bottom bar — not any particular pixel, so
 * re-tuning `buildLayout.ts`'s panel geometry can't quietly reintroduce the overlap.
 */
describe('stagingBelowEnlargedRect', () => {
  const VIEWPORTS: [number, number][] = [
    [1920, 1080],
    [1440, 900],
    [2560, 1440],
    [1280, 720],
  ]

  it('sits BELOW the Staging panel, never over it', () => {
    for (const [w, h] of VIEWPORTS) {
      const rect = stagingBelowEnlargedRect(w, h)
      expect(rect.top, `${w}x${h}`).toBeGreaterThanOrEqual(stagingRectPx(w, h).bottom)
    }
  })

  it('sits LEFT of the Inventory panel — the one it used to cover', () => {
    for (const [w, h] of VIEWPORTS) {
      const rect = stagingBelowEnlargedRect(w, h)
      expect(rect.left + rect.width, `${w}x${h}`).toBeLessThanOrEqual(inventoryLeftEdgePx(w))
    }
  })

  it('starts at the Staging column`s own left edge — "further to the left", as asked', () => {
    for (const [w, h] of VIEWPORTS) {
      const rect = stagingBelowEnlargedRect(w, h)
      const staging = stagingRectPx(w, h)
      expect(rect.left, `${w}x${h}`).toBeGreaterThanOrEqual(staging.left)
      // Hugs that edge rather than floating mid-band.
      expect(rect.left - staging.left, `${w}x${h}`).toBeLessThan(20)
    }
  })

  it('stays inside the free band vertically — clear of the bottom bar', () => {
    for (const [w, h] of VIEWPORTS) {
      const rect = stagingBelowEnlargedRect(w, h)
      // `mapDropBandPx`'s bottom IS the bottom bar's top edge; the card must not cross it.
      expect(rect.top + rect.height, `${w}x${h}`).toBeLessThanOrEqual(h)
    }
  })

  it('keeps the card`s printed aspect ratio', () => {
    for (const [w, h] of VIEWPORTS) {
      const rect = stagingBelowEnlargedRect(w, h)
      expect(rect.height / rect.width, `${w}x${h}`).toBeCloseTo(CARD_ASPECT, 6)
    }
  })

  it('is PROMINENT — comfortably bigger than the preview-anchored 340px cap', () => {
    for (const [w, h] of VIEWPORTS) {
      expect(stagingBelowEnlargedRect(w, h).width, `${w}x${h}`).toBeGreaterThan(200)
    }
    // On a normal desktop the band gives it more than the old cap could ever offer.
    expect(stagingBelowEnlargedRect(1920, 1080).width).toBeGreaterThan(340)
  })

  it('never degenerates on an absurdly short window — clamps rather than collapsing', () => {
    const rect = stagingBelowEnlargedRect(1280, 300)
    expect(rect.width).toBeGreaterThanOrEqual(200)
    expect(Number.isFinite(rect.top)).toBe(true)
  })
})

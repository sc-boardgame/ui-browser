import { describe, expect, it } from 'vitest'
import { computeEnlargedPosition } from './cardPosition'

const viewport = { width: 1280, height: 720 }

describe('computeEnlargedPosition', () => {
  it('centers the enlarged card over the preview when there is room', () => {
    const previewRect = { left: 600, top: 400, width: 64, height: 96 }
    const enlargedSize = { width: 300, height: 450 }
    const pos = computeEnlargedPosition(previewRect, viewport, enlargedSize, 12)
    // preview center: (632, 448); ideal top-left = center - size/2
    expect(pos.left).toBeCloseTo(632 - 150)
    expect(pos.top).toBeCloseTo(448 - 225)
  })

  it('clamps to the left margin when the preview sits near the left edge', () => {
    const previewRect = { left: 4, top: 400, width: 64, height: 96 }
    const enlargedSize = { width: 300, height: 450 }
    const pos = computeEnlargedPosition(previewRect, viewport, enlargedSize, 12)
    expect(pos.left).toBe(12)
    expect(pos.left).toBeGreaterThanOrEqual(12)
  })

  it('clamps to the right margin when the preview sits near the right edge', () => {
    const previewRect = { left: 1250, top: 400, width: 64, height: 96 }
    const enlargedSize = { width: 300, height: 450 }
    const pos = computeEnlargedPosition(previewRect, viewport, enlargedSize, 12)
    expect(pos.left).toBe(viewport.width - enlargedSize.width - 12)
    expect(pos.left + enlargedSize.width).toBeLessThanOrEqual(viewport.width - 12)
  })

  it('clamps to the top margin when the preview sits near the top edge', () => {
    const previewRect = { left: 600, top: 0, width: 64, height: 96 }
    const enlargedSize = { width: 300, height: 450 }
    const pos = computeEnlargedPosition(previewRect, viewport, enlargedSize, 12)
    expect(pos.top).toBe(12)
  })

  it('clamps to the bottom margin when the preview sits near the bottom edge (e.g. the hand)', () => {
    const previewRect = { left: 600, top: 700, width: 64, height: 96 }
    const enlargedSize = { width: 300, height: 450 }
    const pos = computeEnlargedPosition(previewRect, viewport, enlargedSize, 12)
    expect(pos.top).toBe(viewport.height - enlargedSize.height - 12)
    expect(pos.top + enlargedSize.height).toBeLessThanOrEqual(viewport.height - 12)
  })

  it('never produces a rect that overflows the viewport, across a grid of preview positions', () => {
    const enlargedSize = { width: 320, height: 480 }
    for (let x = -50; x <= viewport.width + 50; x += 47) {
      for (let y = -50; y <= viewport.height + 50; y += 53) {
        const pos = computeEnlargedPosition(
          { left: x, top: y, width: 64, height: 96 },
          viewport,
          enlargedSize,
          12,
        )
        expect(pos.left).toBeGreaterThanOrEqual(12)
        expect(pos.left + enlargedSize.width).toBeLessThanOrEqual(viewport.width - 12 + 1e-6)
        expect(pos.top).toBeGreaterThanOrEqual(12)
        expect(pos.top + enlargedSize.height).toBeLessThanOrEqual(viewport.height - 12 + 1e-6)
      }
    }
  })

  it('falls back to the near-edge margin (rather than inverting) when content is bigger than the viewport', () => {
    const enlargedSize = { width: 2000, height: 450 } // wider than the 1280 viewport
    const pos = computeEnlargedPosition(
      { left: 600, top: 400, width: 64, height: 96 },
      viewport,
      enlargedSize,
      12,
    )
    expect(pos.left).toBe(12)
  })

  describe('liftPx (D1 — bias the enlarged card upward)', () => {
    it('defaults to 0, leaving existing callers (no liftPx arg) unchanged', () => {
      const previewRect = { left: 600, top: 400, width: 64, height: 96 }
      const enlargedSize = { width: 300, height: 450 }
      const withoutArg = computeEnlargedPosition(previewRect, viewport, enlargedSize, 12)
      const withExplicitZero = computeEnlargedPosition(previewRect, viewport, enlargedSize, 12, 0)
      expect(withExplicitZero).toEqual(withoutArg)
    })

    it('moves top up by exactly liftPx when unclamped, without affecting left', () => {
      const previewRect = { left: 600, top: 400, width: 64, height: 96 }
      const enlargedSize = { width: 300, height: 450 }
      const noLift = computeEnlargedPosition(previewRect, viewport, enlargedSize, 12, 0)
      const lifted = computeEnlargedPosition(previewRect, viewport, enlargedSize, 12, 40)
      expect(lifted.top).toBeCloseTo(noLift.top - 40)
      expect(lifted.left).toBeCloseTo(noLift.left)
    })

    it('still clamps to the top margin — a large lift on a top-of-screen card is never pushed off-screen', () => {
      const previewRect = { left: 600, top: 10, width: 64, height: 96 }
      const enlargedSize = { width: 300, height: 450 }
      const pos = computeEnlargedPosition(previewRect, viewport, enlargedSize, 12, 500)
      expect(pos.top).toBe(12)
      expect(pos.top).toBeGreaterThanOrEqual(12)
    })

    it('a large-enough lift on a bottom-of-screen card (e.g. the hand) raises it off the bottom clamp', () => {
      const previewRect = { left: 600, top: 700, width: 64, height: 96 }
      const enlargedSize = { width: 300, height: 450 }
      const noLift = computeEnlargedPosition(previewRect, viewport, enlargedSize, 12, 0)
      // Without lift this preview clamps to the bottom margin (its ideal top is well
      // past the max clamp). A lift big enough to bring the ideal top back under the
      // max clamp should pull the box strictly higher, still on-screen.
      expect(noLift.top).toBe(viewport.height - enlargedSize.height - 12)
      const lifted = computeEnlargedPosition(previewRect, viewport, enlargedSize, 12, 300)
      expect(lifted.top).toBeLessThan(noLift.top)
      expect(lifted.top).toBeGreaterThanOrEqual(12)
    })
  })

  describe('viewport-height-scaled liftPx (Iteration 3.1 D2 -- top-anchor fix)', () => {
    // Card.tsx's real caller passes `window.innerHeight * ENLARGED_TOP_ANCHOR_FRACTION`
    // (fraction 1, i.e. the full viewport height) as `liftPx`. These tests exercise that
    // exact magnitude directly against the pure function, proving it reliably pins the
    // enlarged card to the top margin -- the fix for defect 5 (D1's smaller, card-height-
    // relative lift was visibly ineffective; see cards.png).
    const fullViewportLift = viewport.height

    it('pins a bottom-of-screen preview (e.g. the hand/event cards) to the top margin', () => {
      const previewRect = { left: 600, top: 700, width: 64, height: 96 }
      const enlargedSize = { width: 300, height: 450 }
      const pos = computeEnlargedPosition(previewRect, viewport, enlargedSize, 12, fullViewportLift)
      expect(pos.top).toBe(12)
      // Clearly in the upper portion of the viewport, well clear of the bottom bar.
      expect(pos.top).toBeLessThan(viewport.height * 0.3)
      // Still fully on-screen.
      expect(pos.top + enlargedSize.height).toBeLessThanOrEqual(viewport.height - 12)
    })

    it('pins a mid-screen preview to the top margin too (not just bottom-of-screen ones)', () => {
      const previewRect = { left: 600, top: 360, width: 64, height: 96 }
      const enlargedSize = { width: 300, height: 450 }
      const pos = computeEnlargedPosition(previewRect, viewport, enlargedSize, 12, fullViewportLift)
      expect(pos.top).toBe(12)
    })

    it('a preview already near the top still clamps to the same top margin (no regression)', () => {
      const previewRect = { left: 600, top: 0, width: 64, height: 96 }
      const enlargedSize = { width: 300, height: 450 }
      const noLift = computeEnlargedPosition(previewRect, viewport, enlargedSize, 12, 0)
      const pos = computeEnlargedPosition(previewRect, viewport, enlargedSize, 12, fullViewportLift)
      expect(pos.top).toBe(noLift.top)
      expect(pos.top).toBe(12)
    })

    it('still never overflows the viewport across a grid of preview positions', () => {
      const enlargedSize = { width: 320, height: 480 }
      for (let x = -50; x <= viewport.width + 50; x += 61) {
        for (let y = -50; y <= viewport.height + 50; y += 67) {
          const pos = computeEnlargedPosition(
            { left: x, top: y, width: 64, height: 96 },
            viewport,
            enlargedSize,
            12,
            fullViewportLift,
          )
          expect(pos.top).toBeGreaterThanOrEqual(12)
          expect(pos.top + enlargedSize.height).toBeLessThanOrEqual(viewport.height - 12 + 1e-6)
          expect(pos.left).toBeGreaterThanOrEqual(12)
          expect(pos.left + enlargedSize.width).toBeLessThanOrEqual(viewport.width - 12 + 1e-6)
        }
      }
    })
  })
})

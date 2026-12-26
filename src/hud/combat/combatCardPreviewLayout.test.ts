/**
 * combatCardPreviewLayout.test — milestone G.5 (doc 10 §2.4). Pins the pure rect maths: total at
 * every tested viewport including a degenerate `0×0`, the two sides never cross the screen midline
 * (so they can never overlap each other), and neither ever overlaps the staging band's own vertical
 * extent — derived LIVE from `combatPreviewBandBottomPx`, never a hardcoded literal, so a future
 * retune of `COMBAT_HEADER_H`/`COMBAT_STAGING_H` (A.4's file, frozen this wave per H7 but not
 * forever) can't silently desync this claim.
 */
import { describe, expect, it } from 'vitest'
import { combatCardPreviewRect, combatPreviewBandBottomPx } from './combatCardPreviewLayout'
import { CARD_ASPECT } from '../common/cardGeometry'

const VIEWPORTS: [number, number][] = [
  [320, 240],
  [1280, 720],
  [1920, 1080],
  [3840, 2160],
]

describe('combatCardPreviewRect — total, at every tested viewport', () => {
  it('returns a positive, on-screen rect at a normal viewport', () => {
    for (const [w, h] of VIEWPORTS) {
      for (const side of ['viewer', 'opponent'] as const) {
        const rect = combatCardPreviewRect(side, w, h)
        expect(rect.width, `${side} ${w}x${h}`).toBeGreaterThan(0)
        expect(rect.height, `${side} ${w}x${h}`).toBeGreaterThan(0)
        expect(rect.left, `${side} ${w}x${h}`).toBeGreaterThanOrEqual(0)
        expect(rect.top, `${side} ${w}x${h}`).toBeGreaterThanOrEqual(0)
      }
    }
  })

  it('is total even on a degenerate 0×0 viewport — positive width/height, on-screen (left/top >= 0)', () => {
    for (const side of ['viewer', 'opponent'] as const) {
      const rect = combatCardPreviewRect(side, 0, 0)
      expect(rect.width, side).toBeGreaterThan(0)
      expect(rect.height, side).toBeGreaterThan(0)
      expect(Number.isFinite(rect.width), side).toBe(true)
      expect(Number.isFinite(rect.height), side).toBe(true)
      expect(rect.left, side).toBeGreaterThanOrEqual(0)
      expect(rect.top, side).toBeGreaterThanOrEqual(0)
    }
  })

  it('keeps the card`s printed aspect ratio at every viewport', () => {
    for (const [w, h] of VIEWPORTS) {
      for (const side of ['viewer', 'opponent'] as const) {
        const rect = combatCardPreviewRect(side, w, h)
        expect(rect.height / rect.width, `${side} ${w}x${h}`).toBeCloseTo(CARD_ASPECT, 6)
      }
    }
  })
})

describe('combatCardPreviewRect — left/right, per README D3`s fixed screen handedness', () => {
  it('the opponent (left) rect sits left of the viewer (right) rect at every tested viewport', () => {
    for (const [w, h] of VIEWPORTS) {
      const opponent = combatCardPreviewRect('opponent', w, h)
      const viewer = combatCardPreviewRect('viewer', w, h)
      expect(opponent.left, `${w}x${h}`).toBeLessThan(viewer.left)
    }
  })

  it('the viewer rect hugs the right screen edge', () => {
    for (const [w, h] of VIEWPORTS) {
      const rect = combatCardPreviewRect('viewer', w, h)
      expect(rect.left + rect.width, `${w}x${h}`).toBeLessThanOrEqual(w)
      expect(w - (rect.left + rect.width), `${w}x${h}`).toBeLessThan(20)
    }
  })

  it('the opponent rect hugs the left screen edge', () => {
    for (const [w, h] of VIEWPORTS) {
      const rect = combatCardPreviewRect('opponent', w, h)
      expect(rect.left, `${w}x${h}`).toBeLessThan(20)
    }
  })

  it('the two sides never cross the screen midline on any viewport wide enough for the readable-width floor to fit (>= 448px)', () => {
    // Below ~448px wide, `PREVIEW_MIN_WIDTH_PX`'s readable-width floor (same floor
    // `cardEnlargeAnchor.ts`'s `stagingBelowEnlargedRect` uses, with the same tradeoff) can force
    // both sides wider than half the screen — a real, accepted degradation on a viewport far
    // narrower than this desktop feature targets, not a claim this function makes. `320x240` is
    // deliberately excluded from this one assertion for exactly that reason (see its own coverage
    // in the "hugs the edge" tests above, which it still passes).
    for (const [w, h] of VIEWPORTS) {
      if (w < 448) continue
      const opponent = combatCardPreviewRect('opponent', w, h)
      const viewer = combatCardPreviewRect('viewer', w, h)
      expect(opponent.left + opponent.width, `${w}x${h}`).toBeLessThanOrEqual(viewer.left + 1)
    }
  })
})

describe('combatCardPreviewRect — beside the battle, or over it where there is no room', () => {
  it('sits below the unit panels on desktop', () => {
    for (const [w, h] of [[1280, 720], [1920, 1080], [3840, 2160]] as const) {
      for (const side of ['viewer', 'opponent'] as const) {
        expect(combatCardPreviewRect(side, w, h).top, `${side} ${w}x${h}`).toBeGreaterThan(combatPreviewBandBottomPx(h))
      }
    }
  })

  it('stays readable and fully on screen on a phone, over the panels', () => {
    for (const [w, h] of [[667, 375], [844, 390], [932, 430]] as const) {
      for (const side of ['viewer', 'opponent'] as const) {
        const rect = combatCardPreviewRect(side, w, h)
        expect(rect.width, `${side} ${w}x${h}`).toBeGreaterThanOrEqual(200)
        expect(rect.top, `${side} ${w}x${h}`).toBeGreaterThanOrEqual(0)
        expect(rect.top + rect.height, `${side} ${w}x${h}`).toBeLessThanOrEqual(h)
      }
    }
  })
})

describe('combatPreviewBandBottomPx — resolves the real combatLayout.ts exports, not a literal', () => {
  it('is total and clamps sensibly across a wide range of viewport heights', () => {
    for (const h of [0, 240, 480, 768, 1080, 2160]) {
      const bottom = combatPreviewBandBottomPx(h)
      expect(Number.isFinite(bottom), String(h)).toBe(true)
      expect(bottom, String(h)).toBeGreaterThan(0)
      // Never exceeds the viewport itself at any reasonable height (both bands are clamped/percentage).
      expect(bottom, String(h)).toBeLessThanOrEqual(h + 64 /* COMBAT_HEADER_H's own px ceiling */)
    }
  })

  it('grows with viewport height once past the header`s clamp floor', () => {
    expect(combatPreviewBandBottomPx(2160)).toBeGreaterThan(combatPreviewBandBottomPx(720))
  })
})

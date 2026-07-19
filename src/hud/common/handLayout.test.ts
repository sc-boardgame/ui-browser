import { describe, expect, it } from 'vitest'
import {
  DEFAULT_HAND_CONFIG,
  HAND_MAX_WIDTH_VW_FRACTION,
  computeHandLayout,
  handCardHeight,
  handContainerWidth,
  handHoverStep,
  handMaxFanWidthPx,
  handRestStep,
} from './handLayout'
import type { HandLayoutConfig } from './handLayout'
import { CARD_ASPECT } from './cardGeometry'

describe('handMaxFanWidthPx (the ~8vw budget)', () => {
  it('derives the pixel budget as a fixed fraction of viewport width', () => {
    expect(handMaxFanWidthPx(1000)).toBeCloseTo(1000 * HAND_MAX_WIDTH_VW_FRACTION)
    expect(handMaxFanWidthPx(1920)).toBeCloseTo(1920 * HAND_MAX_WIDTH_VW_FRACTION)
  })

  it('is ~8% of viewport width', () => {
    expect(HAND_MAX_WIDTH_VW_FRACTION).toBeCloseTo(0.08)
  })
})

describe('handRestStep — heavy overlap, budget-capped', () => {
  it('keeps the rest fan width within the maxFanWidthPx budget for many counts', () => {
    for (const count of [2, 3, 7, 12, 20, 40]) {
      const step = handRestStep(count, DEFAULT_HAND_CONFIG)
      const fanWidth = step * (count - 1)
      expect(fanWidth).toBeLessThanOrEqual(DEFAULT_HAND_CONFIG.maxFanWidthPx + 1e-9)
    }
  })

  it('produces heavy overlap — the rest step is much smaller than the card width', () => {
    for (const count of [2, 3, 7, 12]) {
      const step = handRestStep(count, DEFAULT_HAND_CONFIG)
      expect(step).toBeLessThan(DEFAULT_HAND_CONFIG.cardWidth * 0.3)
    }
  })

  it('never exceeds the overlap-derived ceiling, even for very few cards', () => {
    for (const count of [2, 3]) {
      const step = handRestStep(count, DEFAULT_HAND_CONFIG)
      expect(step).toBeLessThanOrEqual(
        DEFAULT_HAND_CONFIG.cardWidth * (1 - DEFAULT_HAND_CONFIG.restOverlap) + 1e-9,
      )
    }
  })

  it('is zero for a single (or zero) card — no neighbor to space against', () => {
    expect(handRestStep(1, DEFAULT_HAND_CONFIG)).toBe(0)
    expect(handRestStep(0, DEFAULT_HAND_CONFIG)).toBe(0)
  })

  it('tightens (or holds) as card count grows, never widens', () => {
    const step3 = handRestStep(3, DEFAULT_HAND_CONFIG)
    const step7 = handRestStep(7, DEFAULT_HAND_CONFIG)
    const step20 = handRestStep(20, DEFAULT_HAND_CONFIG)
    expect(step7).toBeLessThanOrEqual(step3)
    expect(step20).toBeLessThanOrEqual(step7)
  })

  it('is deterministic — same inputs, same output', () => {
    const a = handRestStep(9, DEFAULT_HAND_CONFIG)
    const b = handRestStep(9, DEFAULT_HAND_CONFIG)
    expect(a).toBe(b)
  })
})

describe('handHoverStep — a little more spread, still overlapping', () => {
  it('is strictly greater than the rest step for a range of counts', () => {
    for (const count of [2, 3, 7, 12, 20]) {
      const rest = handRestStep(count, DEFAULT_HAND_CONFIG)
      const hover = handHoverStep(count, DEFAULT_HAND_CONFIG)
      expect(hover).toBeGreaterThan(rest)
    }
  })

  it('still overlaps — the hover step never reaches a full card width', () => {
    for (const count of [2, 3, 7, 12, 20]) {
      const hover = handHoverStep(count, DEFAULT_HAND_CONFIG)
      expect(hover).toBeLessThan(DEFAULT_HAND_CONFIG.cardWidth)
    }
  })

  it('is only a MODEST extension over rest, not the old full-reveal spread', () => {
    // Hover should still be much closer to rest than to a fully-uncovered card.
    const count = 7
    const rest = handRestStep(count, DEFAULT_HAND_CONFIG)
    const hover = handHoverStep(count, DEFAULT_HAND_CONFIG)
    expect(hover).toBeLessThan(DEFAULT_HAND_CONFIG.cardWidth * 0.5)
    expect(hover - rest).toBeLessThan(DEFAULT_HAND_CONFIG.cardWidth)
  })

  it('is zero for a single (or zero) card', () => {
    expect(handHoverStep(1, DEFAULT_HAND_CONFIG)).toBe(0)
    expect(handHoverStep(0, DEFAULT_HAND_CONFIG)).toBe(0)
  })

  it('holds (hover > rest, hover < cardWidth) across a range of configs', () => {
    const configs: HandLayoutConfig[] = [
      DEFAULT_HAND_CONFIG,
      { ...DEFAULT_HAND_CONFIG, cardWidth: 60 },
      { ...DEFAULT_HAND_CONFIG, cardWidth: 120, restOverlap: 0.9, hoverOverlap: 0.5 },
      { ...DEFAULT_HAND_CONFIG, maxFanWidthPx: 40 },
    ]
    for (const cfg of configs) {
      for (const count of [3, 10]) {
        const rest = handRestStep(count, cfg)
        const hover = handHoverStep(count, cfg)
        expect(hover).toBeGreaterThan(rest)
        expect(hover).toBeLessThan(cfg.cardWidth)
      }
    }
  })
})

describe('computeHandLayout — X symmetry', () => {
  it('mirrors index 0 and count-1 in X for an odd hand', () => {
    const count = 7
    const step = handRestStep(count, DEFAULT_HAND_CONFIG)
    const first = computeHandLayout(count, 0, DEFAULT_HAND_CONFIG, step)
    const last = computeHandLayout(count, count - 1, DEFAULT_HAND_CONFIG, step)
    expect(last.translateX).toBeCloseTo(-first.translateX)
    expect(last.rotateDeg).toBeCloseTo(-first.rotateDeg)
  })

  it('mirrors index 0 and count-1 in X for an even hand', () => {
    const count = 12
    const step = handRestStep(count, DEFAULT_HAND_CONFIG)
    const first = computeHandLayout(count, 0, DEFAULT_HAND_CONFIG, step)
    const last = computeHandLayout(count, count - 1, DEFAULT_HAND_CONFIG, step)
    expect(last.translateX).toBeCloseTo(-first.translateX)
  })

  it('the center card sits at translateX ≈ 0 for an odd hand', () => {
    const count = 7
    const step = handRestStep(count, DEFAULT_HAND_CONFIG)
    const center = computeHandLayout(count, 3, DEFAULT_HAND_CONFIG, step)
    expect(center.translateX).toBeCloseTo(0)
  })

  it('a single card sits dead center', () => {
    const layout = computeHandLayout(1, 0, DEFAULT_HAND_CONFIG, 0)
    expect(layout.translateX).toBe(0)
    expect(layout.rotateDeg).toBe(0)
  })

  it('handles the degenerate count<=0 case without throwing', () => {
    const layout = computeHandLayout(0, 0, DEFAULT_HAND_CONFIG, 0)
    expect(layout.translateX).toBe(0)
    expect(layout.rotateDeg).toBe(0)
  })

  it('is deterministic — same inputs, same output', () => {
    const step = handRestStep(9, DEFAULT_HAND_CONFIG)
    const a = computeHandLayout(9, 4, DEFAULT_HAND_CONFIG, step)
    const b = computeHandLayout(9, 4, DEFAULT_HAND_CONFIG, step)
    expect(a).toEqual(b)
  })
})

describe('computeHandLayout — z-order', () => {
  it('at rest (no selection), z-index is a deterministic per-index stacking order', () => {
    const count = 7
    const step = handRestStep(count, DEFAULT_HAND_CONFIG)
    const layouts = Array.from({ length: count }, (_, i) =>
      computeHandLayout(count, i, DEFAULT_HAND_CONFIG, step),
    )
    // No two cards share a z-index, and it's a pure function of index.
    const zs = layouts.map((l) => l.zIndex)
    expect(new Set(zs).size).toBe(count)
  })

  it('the selected card outranks every other card regardless of position', () => {
    const count = 7
    const step = handRestStep(count, DEFAULT_HAND_CONFIG)
    const selectedIndex = 1 // an off-center card, deliberately not the last-index one
    const layouts = Array.from({ length: count }, (_, i) =>
      computeHandLayout(count, i, DEFAULT_HAND_CONFIG, step, selectedIndex),
    )
    const selectedZ = layouts[selectedIndex].zIndex
    for (let i = 0; i < count; i++) {
      if (i === selectedIndex) continue
      expect(selectedZ).toBeGreaterThan(layouts[i].zIndex)
    }
  })
})

describe('handCardHeight', () => {
  it('derives height from width via the shared card aspect ratio', () => {
    expect(handCardHeight(DEFAULT_HAND_CONFIG)).toBeCloseTo(
      DEFAULT_HAND_CONFIG.cardWidth * CARD_ASPECT,
    )
  })
})

describe('handContainerWidth (D2 — fixed to the rest footprint, never hover)', () => {
  it('takes no step/hover input — calling it twice ("as rest" and "as hover") always agrees', () => {
    // The whole point of this helper is that the outer flex slot's width cannot vary
    // with interaction state: there is no way to feed a hover step into it at all.
    for (const count of [0, 1, 2, 5, 7, 12, 20]) {
      const containerWidthAtRest = handContainerWidth(count, DEFAULT_HAND_CONFIG)
      const containerWidthAtHover = handContainerWidth(count, DEFAULT_HAND_CONFIG)
      expect(containerWidthAtHover).toBe(containerWidthAtRest)
    }
  })

  it('matches the fan-span-plus-one-card-width formula computed directly from handRestStep', () => {
    const count = 7
    const cfg = DEFAULT_HAND_CONFIG
    const restStep = handRestStep(count, cfg)
    const fanSpan = Math.abs(computeHandLayout(count, count - 1, cfg, restStep).translateX) * 2
    const expected = Math.max(cfg.cardWidth, Math.round(fanSpan + cfg.cardWidth))
    expect(handContainerWidth(count, cfg)).toBe(expected)
  })

  it('is strictly smaller than what the same fan-span formula would give if fed the hover step', () => {
    // This is the regression the fix targets: the old inline calc in CardHand.tsx fed
    // whichever step was active (rest or hover) into the container width, growing the
    // hand's flex slot on hover and reflowing its BottomBar siblings. Demonstrate the
    // fixed helper no longer tracks that larger, hover-derived width.
    const count = 7
    const cfg = DEFAULT_HAND_CONFIG
    const hoverStep = handHoverStep(count, cfg)
    const hoverDerivedFanSpan =
      Math.abs(computeHandLayout(count, count - 1, cfg, hoverStep).translateX) * 2
    const hoverDerivedWidth = Math.max(cfg.cardWidth, Math.round(hoverDerivedFanSpan + cfg.cardWidth))
    expect(handContainerWidth(count, cfg)).toBeLessThan(hoverDerivedWidth)
  })

  it('is cardWidth for a zero or single-card hand', () => {
    expect(handContainerWidth(0, DEFAULT_HAND_CONFIG)).toBe(DEFAULT_HAND_CONFIG.cardWidth)
    expect(handContainerWidth(1, DEFAULT_HAND_CONFIG)).toBe(DEFAULT_HAND_CONFIG.cardWidth)
  })

  it('is deterministic — same inputs, same output', () => {
    expect(handContainerWidth(9, DEFAULT_HAND_CONFIG)).toBe(handContainerWidth(9, DEFAULT_HAND_CONFIG))
  })
})

describe('the hovered fan overflows the fixed container symmetrically (D2)', () => {
  it("the hovered outermost card's translateX exceeds half the (rest-only) container width", () => {
    // Holds once the hand is big enough that hover's fixed (budget-independent) step
    // outgrows the rest fan's budget-capped span + its one-card-width edge buffer —
    // i.e. for realistic hand sizes (not a near-empty 2-3 card hand, where the rest
    // container's buffer alone is already wider than the whole hover spread).
    for (const count of [7, 12, 20, 30]) {
      const cfg = DEFAULT_HAND_CONFIG
      const containerWidth = handContainerWidth(count, cfg)
      const hoverStep = handHoverStep(count, cfg)
      const outermost = computeHandLayout(count, count - 1, cfg, hoverStep)
      expect(Math.abs(outermost.translateX)).toBeGreaterThan(containerWidth / 2)
    }
  })

  it('overflows symmetrically — the first and last hovered cards are mirrored about the fixed center', () => {
    const count = 9
    const cfg = DEFAULT_HAND_CONFIG
    const hoverStep = handHoverStep(count, cfg)
    const first = computeHandLayout(count, 0, cfg, hoverStep)
    const last = computeHandLayout(count, count - 1, cfg, hoverStep)
    expect(last.translateX).toBeCloseTo(-first.translateX)
  })
})

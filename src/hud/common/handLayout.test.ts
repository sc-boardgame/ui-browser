import { describe, expect, it } from 'vitest'
import {
  DEFAULT_HAND_CONFIG,
  computeHandLayout,
  focusedCardLift,
  focusedCardScale,
  handHoverLift,
  handStep,
} from './handLayout'
import type { HandLayoutConfig } from './handLayout'
import { CARD_ASPECT } from './cardGeometry'

describe('handStep (count-driven spacing)', () => {
  it('tightens monotonically as card count grows', () => {
    const step3 = handStep(3, DEFAULT_HAND_CONFIG)
    const step7 = handStep(7, DEFAULT_HAND_CONFIG)
    const step12 = handStep(12, DEFAULT_HAND_CONFIG)
    expect(step3).toBeGreaterThan(step7)
    expect(step7).toBeGreaterThan(step12)
  })

  it('never drops below the min-overlap floor', () => {
    for (const count of [3, 7, 12, 20, 40]) {
      const step = handStep(count, DEFAULT_HAND_CONFIG)
      expect(step).toBeGreaterThanOrEqual(
        DEFAULT_HAND_CONFIG.cardWidth * (1 - DEFAULT_HAND_CONFIG.minOverlap) - 1e-9,
      )
    }
  })

  it('never rises above the max-gap ceiling', () => {
    for (const count of [1, 2, 3, 5]) {
      const step = handStep(count, DEFAULT_HAND_CONFIG)
      expect(step).toBeLessThanOrEqual(DEFAULT_HAND_CONFIG.cardWidth + DEFAULT_HAND_CONFIG.maxGap)
    }
  })

  it('is zero for a single (or zero) card — no neighbor to space against', () => {
    expect(handStep(1, DEFAULT_HAND_CONFIG)).toBe(0)
    expect(handStep(0, DEFAULT_HAND_CONFIG)).toBe(0)
  })
})

describe('computeHandLayout — fan width cap', () => {
  it('keeps the total fan width within maxFanWidth for a large-but-plausible hand', () => {
    const count = 20
    const first = computeHandLayout(count, 0, DEFAULT_HAND_CONFIG)
    const last = computeHandLayout(count, count - 1, DEFAULT_HAND_CONFIG)
    const fanWidth = last.translateX - first.translateX
    expect(fanWidth).toBeLessThanOrEqual(DEFAULT_HAND_CONFIG.maxFanWidth)
  })
})

describe('computeHandLayout — X symmetry', () => {
  it('mirrors index 0 and count-1 in X for an odd hand', () => {
    const count = 7
    const first = computeHandLayout(count, 0, DEFAULT_HAND_CONFIG)
    const last = computeHandLayout(count, count - 1, DEFAULT_HAND_CONFIG)
    expect(last.translateX).toBeCloseTo(-first.translateX)
    expect(last.rotateDeg).toBeCloseTo(-first.rotateDeg)
    expect(last.translateYRest).toBeCloseTo(first.translateYRest)
  })

  it('mirrors index 0 and count-1 in X for an even hand', () => {
    const count = 12
    const first = computeHandLayout(count, 0, DEFAULT_HAND_CONFIG)
    const last = computeHandLayout(count, count - 1, DEFAULT_HAND_CONFIG)
    expect(last.translateX).toBeCloseTo(-first.translateX)
  })

  it('the center card sits at translateX ≈ 0 for an odd hand', () => {
    const count = 7
    const center = computeHandLayout(count, 3, DEFAULT_HAND_CONFIG)
    expect(center.translateX).toBeCloseTo(0)
  })

  it('a single card sits dead center at rest', () => {
    const layout = computeHandLayout(1, 0, DEFAULT_HAND_CONFIG)
    expect(layout.translateX).toBe(0)
    expect(layout.rotateDeg).toBe(0)
  })

  it('handles the degenerate count<=0 case without throwing', () => {
    const layout = computeHandLayout(0, 0, DEFAULT_HAND_CONFIG)
    expect(layout.translateX).toBe(0)
    expect(layout.rotateDeg).toBe(0)
  })
})

describe('computeHandLayout — z-order', () => {
  it('at rest, the center card has the highest z-index', () => {
    const count = 7
    const layouts = Array.from({ length: count }, (_, i) =>
      computeHandLayout(count, i, DEFAULT_HAND_CONFIG),
    )
    const centerZ = layouts[3].zIndex
    for (const l of layouts) {
      expect(centerZ).toBeGreaterThanOrEqual(l.zIndex)
    }
  })

  it('the focused card outranks every other card regardless of position', () => {
    const count = 7
    const focusedIndex = 1 // an off-center card, deliberately not the rest-highest one
    const layouts = Array.from({ length: count }, (_, i) =>
      computeHandLayout(count, i, DEFAULT_HAND_CONFIG, focusedIndex),
    )
    const focusedZ = layouts[focusedIndex].zIndex
    for (let i = 0; i < count; i++) {
      if (i === focusedIndex) continue
      expect(focusedZ).toBeGreaterThan(layouts[i].zIndex)
    }
  })
})

describe('reachability invariant', () => {
  it('focusedCardLift exceeds handHoverLift', () => {
    expect(focusedCardLift(DEFAULT_HAND_CONFIG)).toBeGreaterThan(
      handHoverLift(DEFAULT_HAND_CONFIG),
    )
  })

  it('holds across a range of configs, not just the shipped default', () => {
    const configs: HandLayoutConfig[] = [
      DEFAULT_HAND_CONFIG,
      { ...DEFAULT_HAND_CONFIG, cardWidth: 90 },
      { ...DEFAULT_HAND_CONFIG, cardWidth: 200, arcCurvePx: 24 },
      { ...DEFAULT_HAND_CONFIG, restProtrudePx: 30, arcCurvePx: 2 },
    ]
    for (const cfg of configs) {
      expect(focusedCardLift(cfg)).toBeGreaterThan(handHoverLift(cfg))
    }
  })

  it('the lifted+enlarged focused card clears above the resting row with a positive margin', () => {
    const cfg = DEFAULT_HAND_CONFIG
    const count = 7
    const focusedIndex = 0 // an outer card — the worst case for the arc-dip gap
    const neighborIndex = 3 // center — the smallest translateYRest, biggest gap to clear

    const focused = computeHandLayout(count, focusedIndex, cfg, focusedIndex)
    const neighbor = computeHandLayout(count, neighborIndex, cfg, focusedIndex)

    const hoverLift = handHoverLift(cfg)
    const extraLift = focusedCardLift(cfg)
    const scale = focusedCardScale()

    // Bottom edge Y (down-positive; smaller = higher on screen) for each card once the
    // hand is in its hovered state. Bottom-anchored scale means the focused card's
    // bottom is unaffected by `scale` — only by the lift.
    const focusedBottomY = focused.translateYRest - hoverLift - extraLift
    const neighborBottomY = neighbor.translateYRest - hoverLift
    const neighborHeight = cfg.cardWidth * CARD_ASPECT
    const neighborTopY = neighborBottomY - neighborHeight

    // The focused card's bottom must sit above (smaller Y than) the neighbor's top,
    // with a strictly positive margin — this is what keeps the neighbor's hover target
    // uncovered so the user can slide sideways to switch focus.
    const margin = neighborTopY - focusedBottomY
    expect(margin).toBeGreaterThan(0)

    // Sanity: enlarging really does make the focused card bigger, and it does end up
    // above the resting row's topmost extent overall.
    expect(scale).toBeGreaterThan(1)
    const focusedTopY = focusedBottomY - neighborHeight * scale
    expect(focusedTopY).toBeLessThan(neighborTopY)
  })
})

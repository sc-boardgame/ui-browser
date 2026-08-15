import { describe, expect, it } from 'vitest'
import {
  DEFAULT_HAND_CONFIG,
  HAND_MAX_WIDTH_VW_FRACTION,
  computeHandLayout,
  handCardHeight,
  handCardIndexAtOffsetX,
  handContainerWidth,
  handHoverOvershootPx,
  handHoverRightReservePx,
  handHoverShiftPx,
  handHoverStep,
  handMaxFanWidthPx,
  handRestStep,
} from './handLayout'
import type { HandLayoutConfig } from './handLayout'
import { handCardWidthPx } from './bottomCardSizes'
import { CARD_ASPECT } from './cardGeometry'

describe('handMaxFanWidthPx (the rest fan span budget)', () => {
  it('derives the pixel budget as a fixed fraction of viewport width', () => {
    expect(handMaxFanWidthPx(1000)).toBeCloseTo(1000 * HAND_MAX_WIDTH_VW_FRACTION)
    expect(handMaxFanWidthPx(1920)).toBeCloseTo(1920 * HAND_MAX_WIDTH_VW_FRACTION)
  })

  it('[Iteration 14 re-tune] is ~26% of viewport width, not the old ~8vw budget', () => {
    // docs .../iteration14/04-cards-piles-hand.md §4.1: raised from 0.08 to 0.26 alongside the
    // wider cards and lower overlap — §2.3's "right cluster ≈ 54%" falls out of this.
    expect(HAND_MAX_WIDTH_VW_FRACTION).toBeCloseTo(0.26)
  })
})

describe('DEFAULT_HAND_CONFIG — the live-feedback re-tune, pinned', () => {
  // [Live feedback] *"Card hand is just a little bit too large (make the individual cards a bit
  // smaller and bring them closer together)"*. Two of the three knobs that answered it live here
  // (the third is `HAND_OVERFLOW.rest`, `bottomOverflow.ts`). Pinned because nothing else in this
  // file asserts them directly — every case below is structural and would keep passing at any
  // plausible value, which is exactly why a re-tune needs one literal pin of its own.
  it('cardWidth is 101 — and still documents what handCardWidthPx resolves to at 1280x720, scale 1', () => {
    expect(DEFAULT_HAND_CONFIG.cardWidth).toBe(101)
    // The whole contract of this field: it is documentation of the real, viewport-derived width
    // (100.8), which the component always overrides it with. If the two drift apart, the comment
    // on `cardWidth` is a lie — so assert they agree to the pixel.
    expect(handCardWidthPx(1280, 720, 1)).toBeCloseTo(DEFAULT_HAND_CONFIG.cardWidth, 0)
  })

  it('restOverlap is 0.60 (was 0.55) — a tighter fan, still far from iteration 13\'s 0.85 sliver', () => {
    expect(DEFAULT_HAND_CONFIG.restOverlap).toBeCloseTo(0.6, 6)
    // The regression guard that matters: the strip of each card the fan leaves exposed. At 0.85
    // it was 12.6px of an 84px card — unreadable, which is what iteration 14 exists to undo.
    const exposedStrip = DEFAULT_HAND_CONFIG.cardWidth * (1 - DEFAULT_HAND_CONFIG.restOverlap)
    expect(exposedStrip).toBeGreaterThan(30)
  })

  it('hoverOverlap stays 0.38 — hover is the READING state and was deliberately not tightened', () => {
    expect(DEFAULT_HAND_CONFIG.hoverOverlap).toBeCloseTo(0.38, 6)
    expect(DEFAULT_HAND_CONFIG.hoverOverlap).toBeLessThan(DEFAULT_HAND_CONFIG.restOverlap)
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

  it('[Iteration 14 re-tune] produces a MODERATE overlap now, not the old heavy sliver — the rest step approaches the overlap-derived ceiling for hands small enough that the budget does not bind', () => {
    // Was: "the rest step is much smaller than the card width" (restOverlap 0.85, step <
    // cardWidth * 0.3). Iteration 14 drops restOverlap to 0.55 specifically so the resting
    // fan is a readable card face, not a sliver (docs .../iteration14/04-cards-piles-hand.md
    // §1) — so the step is now noticeably CLOSER to the card width for small hands.
    const overlapStep = DEFAULT_HAND_CONFIG.cardWidth * (1 - DEFAULT_HAND_CONFIG.restOverlap)
    for (const count of [2, 3, 7]) {
      const step = handRestStep(count, DEFAULT_HAND_CONFIG)
      expect(step).toBeCloseTo(overlapStep)
    }
    // A big enough hand still hits the maxFanWidthPx budget instead and tightens further.
    expect(handRestStep(20, DEFAULT_HAND_CONFIG)).toBeLessThan(overlapStep)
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

  it('[Iteration 14 re-tune] is a wider extension over rest than before, but still not the old full-reveal spread', () => {
    // Was: "hover < cardWidth * 0.5" (hoverOverlap 0.68). Iteration 14 drops hoverOverlap to
    // 0.38 — deliberately closer to the MTG-Arena reference's ~0.19 overlap, backed off so the
    // fan stays right-of-centre (docs .../iteration14/04-cards-piles-hand.md §4.1) — so the
    // hover step is now noticeably WIDER relative to the card width than it used to be. It
    // must still be less than a full, non-overlapping card width, and still less than a whole
    // card's width away from rest.
    const count = 7
    const rest = handRestStep(count, DEFAULT_HAND_CONFIG)
    const hover = handHoverStep(count, DEFAULT_HAND_CONFIG)
    expect(hover).toBeGreaterThan(rest)
    expect(hover).toBeLessThan(DEFAULT_HAND_CONFIG.cardWidth)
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

  it('all cards share the normal fan z-index with no boost', () => {
    const count = 7
    const step = handRestStep(count, DEFAULT_HAND_CONFIG)
    const layouts = Array.from({ length: count }, (_, i) =>
      computeHandLayout(count, i, DEFAULT_HAND_CONFIG, step),
    )
    // Each card's z-index is its position in the normal fan order
    for (let i = 0; i < count; i++) {
      expect(layouts[i].zIndex).toBe(1000 + i)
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

describe('handHoverOvershootPx (Iteration 14 — replaces the static --hand-shift-left: 28px)', () => {
  it('is zero for a zero or single-card hand — no fan to overflow', () => {
    expect(handHoverOvershootPx(0, DEFAULT_HAND_CONFIG)).toBe(0)
    expect(handHoverOvershootPx(1, DEFAULT_HAND_CONFIG)).toBe(0)
  })

  it('is >= 0 for every count from 0 to 12', () => {
    for (let count = 0; count <= 12; count++) {
      expect(handHoverOvershootPx(count, DEFAULT_HAND_CONFIG)).toBeGreaterThanOrEqual(0)
    }
  })

  it('is >= 0 across a range of configs as well, not just the default', () => {
    const configs: HandLayoutConfig[] = [
      DEFAULT_HAND_CONFIG,
      { ...DEFAULT_HAND_CONFIG, cardWidth: 60 },
      { ...DEFAULT_HAND_CONFIG, cardWidth: 175, hoverOverlap: 0.1 },
      { ...DEFAULT_HAND_CONFIG, maxFanWidthPx: 40 },
    ]
    for (const cfg of configs) {
      for (let count = 0; count <= 12; count++) {
        expect(handHoverOvershootPx(count, cfg)).toBeGreaterThanOrEqual(0)
      }
    }
  })

  it('matches the hover-span-minus-container-width formula, halved and floored at zero', () => {
    const count = 7
    const cfg = DEFAULT_HAND_CONFIG
    const hoverSpan = (count - 1) * handHoverStep(count, cfg) + cfg.cardWidth
    const expected = Math.max(0, Math.round((hoverSpan - handContainerWidth(count, cfg)) / 2))
    expect(handHoverOvershootPx(count, cfg)).toBe(expected)
  })

  it('is deterministic — same inputs, same output', () => {
    expect(handHoverOvershootPx(7, DEFAULT_HAND_CONFIG)).toBe(
      handHoverOvershootPx(7, DEFAULT_HAND_CONFIG),
    )
  })

  it('grows (or holds) as the hand grows — a bigger fan overflows its rest footprint at least as much', () => {
    const overshoot3 = handHoverOvershootPx(3, DEFAULT_HAND_CONFIG)
    const overshoot7 = handHoverOvershootPx(7, DEFAULT_HAND_CONFIG)
    const overshoot12 = handHoverOvershootPx(12, DEFAULT_HAND_CONFIG)
    expect(overshoot7).toBeGreaterThanOrEqual(overshoot3)
    expect(overshoot12).toBeGreaterThanOrEqual(overshoot7)
  })
})

// ─────────────────────────────────────────────────────────────────────────────────────────────
// The hover expansion is ONE-SIDED — [live feedback] *"the hand combat cards on the normal ui
// should be closer to the draw pile on the right (when hovering the card hand should expand to the
// left)"*. `handHoverShiftPx` is the direction; `handHoverRightReservePx` is what is left owed on
// the right, and it is the number `CardHand` puts in `margin-right` and `centreClusterInsets`
// counts into the right cluster.
// ─────────────────────────────────────────────────────────────────────────────────────────────

describe('handHoverShiftPx — the hovered fan moves LEFT, it does not spread both ways', () => {
  const CFG = DEFAULT_HAND_CONFIG

  it('is negative (leftward) for any fan wide enough to overflow its footprint', () => {
    for (const count of [7, 12, 20]) {
      expect(handHoverShiftPx(count, CFG)).toBeLessThan(0)
    }
  })

  it('is exactly minus the per-side overshoot — the fan is shifted by what it would have overhung', () => {
    for (const count of [0, 1, 2, 3, 5, 7, 12, 20, 30]) {
      // `+ 0` normalises `-0` on the right-hand side: the function deliberately returns a plain
      // `0` at counts with no overshoot (see its own comment), and `Object.is(-0, 0)` is false.
      expect(handHoverShiftPx(count, CFG)).toBe(-handHoverOvershootPx(count, CFG) + 0)
    }
  })

  it('is zero for a zero or single-card hand — nothing overflows, nothing shifts', () => {
    expect(handHoverShiftPx(0, CFG)).toBe(0)
    expect(handHoverShiftPx(1, CFG)).toBe(0)
  })

  it('doubles the LEFTWARD reach and zeroes the rightward one — the ask, as arithmetic', () => {
    // Measured from the resting footprint's own edges, which is where the piles (right) and the
    // free map space (left) begin.
    const count = 7
    const halfFootprint = handContainerWidth(count, CFG) / 2
    const halfHoverSpan = ((count - 1) * handHoverStep(count, CFG) + CFG.cardWidth) / 2
    const shift = handHoverShiftPx(count, CFG)

    // The fan's edges, relative to the footprint's, after the shift is applied to both.
    const leftReach = halfHoverSpan - shift - halfFootprint
    const rightReach = halfHoverSpan + shift - halfFootprint

    // Left: the symmetric overshoot, twice.
    expect(leftReach).toBeCloseTo(2 * handHoverOvershootPx(count, CFG), 0)
    // Right: nothing but the rounding slack `handHoverRightReservePx` covers.
    expect(rightReach).toBeLessThanOrEqual(handHoverRightReservePx(count, CFG))
    expect(rightReach).toBeLessThan(1)
  })
})

describe('handHoverRightReservePx — the clearance from DrawDiscardPiles, after the shift', () => {
  const CFG = DEFAULT_HAND_CONFIG

  it('THE INVARIANT: the hovered fan`s right edge never passes the resting footprint`s right edge, plus this reserve', () => {
    // This is what the old `margin-right: handHoverOvershootPx` existed to guarantee, restated for
    // a one-sided spread — and it is asserted across configs and counts rather than at one
    // fixture, because it is the property, not a number.
    const configs: HandLayoutConfig[] = [
      CFG,
      { ...CFG, cardWidth: 40 },
      { ...CFG, cardWidth: 55 },
      { ...CFG, cardWidth: 151.2, maxFanWidthPx: handMaxFanWidthPx(1920) },
      { ...CFG, cardWidth: 175, hoverOverlap: 0.1 },
      { ...CFG, maxFanWidthPx: 40 },
    ]
    for (const cfg of configs) {
      for (let count = 0; count <= 20; count++) {
        const halfFootprint = handContainerWidth(count, cfg) / 2
        const halfHoverSpan =
          count <= 0 ? 0 : ((count - 1) * handHoverStep(count, cfg) + cfg.cardWidth) / 2
        const rightEdge = halfHoverSpan + handHoverShiftPx(count, cfg)
        expect(rightEdge).toBeLessThanOrEqual(halfFootprint + handHoverRightReservePx(count, cfg))
      }
    }
  })

  it('is at most 1px — rounding slack, not a reservation', () => {
    for (let count = 0; count <= 30; count++) {
      const reserve = handHoverRightReservePx(count, CFG)
      expect(reserve).toBeGreaterThanOrEqual(0)
      expect(reserve).toBeLessThanOrEqual(1)
    }
  })

  it('is DRASTICALLY smaller than the symmetric overshoot it replaces — this is the "closer to the draw pile" change', () => {
    // The regression this pins: reverting to `margin-right: handHoverOvershootPx` would reopen a
    // 66px permanent gap between the resting hand and the piles at 1280x720 (100px at 1920x1080).
    const count = 7
    const before = handHoverOvershootPx(count, CFG)
    const after = handHoverRightReservePx(count, CFG)
    expect(before).toBeGreaterThan(40)
    expect(after).toBeLessThanOrEqual(1)
    expect(before - after).toBeGreaterThan(40)
  })

  it('is zero for a zero or single-card hand', () => {
    expect(handHoverRightReservePx(0, CFG)).toBe(0)
    expect(handHoverRightReservePx(1, CFG)).toBe(0)
  })

  it('is deterministic — same inputs, same output', () => {
    expect(handHoverRightReservePx(7, CFG)).toBe(handHoverRightReservePx(7, CFG))
  })
})

// ─────────────────────────────────────────────────────────────────────────────────────────────
// `handCardIndexAtOffsetX` — the inverse of `computeHandLayout`, and the swipe-to-scrub gesture's
// entire geometry ([live feedback] *"swipe my thumb left and right on the card hand to immediately
// swap between the card that is shown prominently"*).
// ─────────────────────────────────────────────────────────────────────────────────────────────

describe('handCardIndexAtOffsetX (which card is under a point in the fan)', () => {
  const CFG = DEFAULT_HAND_CONFIG

  it('round-trips every card`s own centre back to its own index — the inverse property', () => {
    // ⚠ Every card EXCEPT the ones painted over at their own centre. Under a 0.6 overlap the step
    // (40.4px) is far smaller than the card (101px), so card i's centre sits underneath cards
    // i+1..i+k; the topmost card there is the right answer, and it is not i. The last card is the
    // one whose centre nothing covers, and it must round-trip exactly.
    const count = 7
    const step = handRestStep(count, CFG)
    const last = count - 1
    const { translateX } = computeHandLayout(count, last, CFG, step)
    expect(handCardIndexAtOffsetX(count, translateX, CFG, step)).toBe(last)
  })

  it('round-trips EVERY index when the fan does not overlap at all (step >= cardWidth)', () => {
    // The honest inverse test: with no overlap there is exactly one card over any point, so
    // "topmost under the finger" and "the card whose box contains it" are the same question.
    const cfg: HandLayoutConfig = { ...CFG, cardWidth: 40 }
    const count = 6
    const step = 60 // > cardWidth: a gapped row, not a fan
    for (let i = 0; i < count; i++) {
      const { translateX } = computeHandLayout(count, i, cfg, step)
      expect(handCardIndexAtOffsetX(count, translateX, cfg, step)).toBe(i)
    }
  })

  it('picks the TOPMOST overlapping card — the one whose visible strip the finger is on', () => {
    const count = 5
    const cfg: HandLayoutConfig = { ...CFG, cardWidth: 100 }
    const step = 40 // heavy overlap, like the real rest fan
    // Card i's centre is (i - 2) * 40; its left edge is 50 further left. The topmost card covering
    // a point x is the largest i with (i - 2) * 40 - 50 <= x.
    for (let i = 0; i < count; i++) {
      const leftEdge = (i - 2) * step - cfg.cardWidth / 2
      // Just inside this card's own left edge: it is now the frontmost card over that point.
      expect(handCardIndexAtOffsetX(count, leftEdge + 0.5, cfg, step)).toBe(i)
      // Just outside it: the card behind it is still the frontmost one there.
      expect(handCardIndexAtOffsetX(count, leftEdge - 0.5, cfg, step)).toBe(Math.max(0, i - 1))
    }
  })

  it('changes index exactly once per `step` of travel — the scrub`s pacing', () => {
    const count = 7
    const step = handRestStep(count, CFG)
    const start = handCardIndexAtOffsetX(count, 0, CFG, step)
    expect(handCardIndexAtOffsetX(count, step, CFG, step)).toBe(start + 1)
    expect(handCardIndexAtOffsetX(count, 2 * step, CFG, step)).toBe(start + 2)
    expect(handCardIndexAtOffsetX(count, -step, CFG, step)).toBe(start - 1)
  })

  it('is monotonically non-decreasing in x — sliding right can never go backwards', () => {
    const count = 9
    const step = handRestStep(count, CFG)
    let prev = -1
    for (let x = -400; x <= 400; x += 3) {
      const index = handCardIndexAtOffsetX(count, x, CFG, step)
      expect(index).toBeGreaterThanOrEqual(prev)
      prev = index
    }
  })

  it('clamps past either end rather than running off the fan', () => {
    const count = 7
    const step = handRestStep(count, CFG)
    expect(handCardIndexAtOffsetX(count, -100000, CFG, step)).toBe(0)
    expect(handCardIndexAtOffsetX(count, 100000, CFG, step)).toBe(count - 1)
  })

  it('never returns an out-of-range index, at any x, for any hand size', () => {
    for (let count = 1; count <= 12; count++) {
      const step = handRestStep(count, CFG)
      for (let x = -600; x <= 600; x += 7) {
        const index = handCardIndexAtOffsetX(count, x, CFG, step)
        expect(index).toBeGreaterThanOrEqual(0)
        expect(index).toBeLessThan(count)
      }
    }
  })

  it('a one-card hand is always index 0 (its step is 0 — no division by it)', () => {
    expect(handCardIndexAtOffsetX(1, 0, CFG, handRestStep(1, CFG))).toBe(0)
    expect(handCardIndexAtOffsetX(1, -999, CFG, handRestStep(1, CFG))).toBe(0)
    expect(handCardIndexAtOffsetX(1, 999, CFG, handRestStep(1, CFG))).toBe(0)
  })

  it('an EMPTY hand returns -1 — an honest "no card", not a fabricated 0', () => {
    expect(handCardIndexAtOffsetX(0, 0, CFG, 0)).toBe(-1)
    expect(handCardIndexAtOffsetX(-3, 12, CFG, 40)).toBe(-1)
  })

  it('works against the HOVER step too — the fan the scrub actually sees when the hand is lifted', () => {
    const count = 7
    const hoverStep = handHoverStep(count, CFG)
    const restStep = handRestStep(count, CFG)
    expect(hoverStep).toBeGreaterThan(restStep)
    // Same physical x, a wider fan: the finger is nearer the fan's centre in card-counts.
    const x = 3 * restStep
    expect(handCardIndexAtOffsetX(count, x, CFG, hoverStep)).toBeLessThan(
      handCardIndexAtOffsetX(count, x, CFG, restStep),
    )
  })

  it('is deterministic — same inputs, same output', () => {
    const step = handRestStep(7, CFG)
    expect(handCardIndexAtOffsetX(7, 33, CFG, step)).toBe(handCardIndexAtOffsetX(7, 33, CFG, step))
  })
})

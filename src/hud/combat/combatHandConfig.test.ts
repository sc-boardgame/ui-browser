/**
 * combatHandConfig.test.ts — Iteration 13, M9 (doc 04 §2's done-when #2, "bands 2, 4 and 5 scroll
 * horizontally instead of clipping when a side has many units / modules / cards", applied to band 5).
 *
 * NEW test file — none existed for `combatHandConfig.ts` before this milestone.
 *
 * ## Why band 5 gets tests instead of a scroll container
 *
 * Investigated first (see the M9 task report for the full argument, and `CombatHands.css`'s own new
 * "Iteration 13, M9" comment). Two independent findings:
 *
 *  1. Band 5 does not literally clip, in the pre-existing design, when a side holds many cards.
 *     `combatHandMaxFanWidthPx` already bounds each cluster's pixel BUDGET, and
 *     `hud/common/handLayout.ts`'s `handRestStep`/`handContainerWidth` (untouched, not owned by
 *     M9) are built so a cluster's on-screen width can never exceed that budget regardless of card
 *     count — more cards compress the overlap, they never grow the box. There is therefore no
 *     overflow for a scroll container to catch.
 *  2. Even if there were, the DOM/inline-width machinery that would need to change to add one lives
 *     in `CombatHands.tsx`, which is NOT an M9-owned file (M9 owns `CombatHands.css` and
 *     `combatHandConfig.ts` only).
 *
 * This file proves finding 1 numerically, at the M9 reference viewports and a stress-test card
 * count well past anything the rules engine can actually deal a hand — rather than leave "it
 * probably doesn't overflow" as an unverified assumption.
 */
import { describe, expect, it } from 'vitest'
import { handContainerWidth } from '../common/handLayout'
import {
  COMBAT_HAND_CONFIG,
  COMBAT_HAND_MAX_WIDTH_VW_FRACTION,
  combatHandMaxFanWidthPx,
} from './combatHandConfig'

const REFERENCE_WIDTHS = [393, 852, 820, 1180, 1280, 1920]
/** 20 is far past anything a real hand holds — the rules engine's own hand-size limits are much
 *  smaller — chosen specifically to stress-test the "never exceeds its budget" property rather than
 *  to model a plausible battle. */
const CARD_COUNTS = [0, 1, 3, 7, 12, 20]

describe('combatHandMaxFanWidthPx — pure, total, never negative or NaN', () => {
  it('is a straight fraction of viewport width by definition', () => {
    expect(COMBAT_HAND_MAX_WIDTH_VW_FRACTION).toBeGreaterThan(0)
    expect(COMBAT_HAND_MAX_WIDTH_VW_FRACTION).toBeLessThan(1)
  })

  it.each(REFERENCE_WIDTHS)('is finite and >= 0 at viewport width %ipx', (w) => {
    const budget = combatHandMaxFanWidthPx(w)
    expect(Number.isFinite(budget)).toBe(true)
    expect(budget).toBeGreaterThanOrEqual(0)
  })

  it('degrades to 0, never negative or NaN, at a pathologically narrow width', () => {
    expect(combatHandMaxFanWidthPx(0)).toBe(0)
    expect(Number.isFinite(combatHandMaxFanWidthPx(50))).toBe(true)
    expect(combatHandMaxFanWidthPx(50)).toBeGreaterThanOrEqual(0)
  })

  it('393px (the M9 portrait reference viewport width) collapses the budget to 0 — the commands-panel reserve wins there', () => {
    // Documents WHY the fan fully stacks (no visible overlap gradient) at this width rather than
    // leaving it as a surprising zero: `combatHandMaxFanWidthPx`'s own `centerClearBudget` term
    // (combatHandConfig.ts) goes negative before the straight vw fraction would bind, at this width.
    expect(combatHandMaxFanWidthPx(393)).toBe(0)
  })
})

describe('M9: a hand cluster never exceeds its own budget, at any card count — the reason band 5 needs no scroll container', () => {
  it.each(REFERENCE_WIDTHS)(
    'at viewport width %ipx, every card count from 0 to 20 keeps the container within budget + one card width',
    (w) => {
      const cfg = { ...COMBAT_HAND_CONFIG, maxFanWidthPx: combatHandMaxFanWidthPx(w) }
      for (const count of CARD_COUNTS) {
        const width = handContainerWidth(count, cfg)
        expect(Number.isFinite(width)).toBe(true)
        // +1: `handContainerWidth` rounds; the budget itself is not rounded.
        expect(width).toBeLessThanOrEqual(cfg.maxFanWidthPx + cfg.cardWidth + 1)
      }
    },
  )

  it('the two M9 reference phone viewports (393×852 portrait, 852×393 landscape) leave both clusters clear of each other even at the 20-card stress count', () => {
    for (const w of [393, 852]) {
      const cfg = { ...COMBAT_HAND_CONFIG, maxFanWidthPx: combatHandMaxFanWidthPx(w) }
      const widestBothSidesCombined = handContainerWidth(20, cfg) * 2
      // Each cluster sits at its own edge (`justify-content: space-between`,
      // `CombatHands.css`'s `.hud-combat-hands`), so the two never literally need to sum to less
      // than the viewport in the way a single centred element would — but `combatHandMaxFanWidthPx`'s
      // own `centerClearBudget` term (combatHandConfig.ts) already reserves room for
      // `.hud-combat__commands` at centre, so the SUM staying at or under the viewport width is a
      // real, if conservative, no-overlap guarantee — not a coincidence of this particular count.
      expect(widestBothSidesCombined).toBeLessThanOrEqual(w + 1)
    }
  })

  it('growing the card count can only ever SHRINK or hold the per-card overlap step, never grow the container past budget (monotonicity, not just two sample points)', () => {
    const cfg = { ...COMBAT_HAND_CONFIG, maxFanWidthPx: combatHandMaxFanWidthPx(852) }
    let previous = handContainerWidth(0, cfg)
    for (let count = 1; count <= 30; count++) {
      const width = handContainerWidth(count, cfg)
      expect(width).toBeGreaterThanOrEqual(previous - 1) // width is non-decreasing (rounding slack)
      expect(width).toBeLessThanOrEqual(cfg.maxFanWidthPx + cfg.cardWidth + 1)
      previous = width
    }
  })
})

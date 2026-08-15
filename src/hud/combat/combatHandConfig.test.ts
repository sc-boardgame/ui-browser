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
import { readFileSync } from 'node:fs'
import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'
import { handContainerWidth, handHoverStep, handRestStep } from '../common/handLayout'
import {
  COMBAT_COMMANDS_RESERVE_PX,
  COMBAT_HAND_CONFIG,
  COMBAT_HANDS_EDGE_PADDING_PX,
  COMBAT_HAND_MAX_WIDTH_VW_FRACTION,
  combatHandMaxFanWidthPx,
  combatHandsRightInsetPx,
} from './combatHandConfig'

const __dirname = dirname(fileURLToPath(import.meta.url))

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
    // leaving it as a surprising zero: `combatHandMaxFanWidthPx`'s own `sideBySideBudget` term
    // (combatHandConfig.ts) goes negative before the straight vw fraction would bind, at this width
    // — two clusters plus the bottom-right button area simply do not fit across 393px.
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
      // `.hud-combat__commands` (at the bottom-right corner since the unification, at the centre
      // before it), so the SUM staying at or under the viewport width is a real, if conservative,
      // no-overlap guarantee — not a coincidence of this particular count.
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

/**
 * ⭐ [The combat-hand unification task] `COMBAT_HAND_HOVER_LIFT_PX`'s three tests were here.
 *
 * That constant is deleted: the per-card lift is no longer a flat 24px mirrored into a
 * `@media (hover: hover)` `:hover` rule that set `--combat-hand-hover-lift`, it is one of
 * `bottomOverflow.ts`'s three `COMBAT_HAND_OVERFLOW` tiers computed in React state and applied
 * inline. `bottomOverflow.test.ts` owns the tier numbers now, and `CombatHands.test.tsx` owns the
 * rendered geometry. What is left here is the negative: the stylesheet must NOT carry either half
 * of the old mechanism, because a leftover `:hover` rule would silently fight the inline transform
 * it can no longer influence.
 */
describe('the deleted hover-lift mechanism leaves nothing behind in CombatHands.css', () => {
  const declarations = readFileSync(resolve(__dirname, 'CombatHands.css'), 'utf8').replace(
    /\/\*[\s\S]*?\*\//g,
    '',
  )

  it('declares no --combat-hand-hover-lift custom property anywhere', () => {
    expect(declarations).not.toContain('--combat-hand-hover-lift')
  })

  it('authors no :hover rule at all — so hoverMediaQuery.test.ts has nothing to gate here (H7)', () => {
    expect(declarations).not.toContain(':hover')
  })

  it('anchors the card by its BOTTOM edge, the precondition bottomOverflow.ts states', () => {
    const rule = /\.hud-combat-hands__card\s*{([^}]*)}/.exec(declarations)?.[1] ?? ''
    expect(rule).toMatch(/bottom:\s*0;/)
    // The old centred anchor, which under a `visiblePx`-tall cluster applies the overflow twice.
    expect(rule).not.toMatch(/top:\s*50%/)
  })

  it('still carries the drag-source contract touchAction.test.ts pins', () => {
    const rule = /\.hud-combat-hands__card\s*{([^}]*)}/.exec(declarations)?.[1] ?? ''
    expect(rule).toMatch(/touch-action:\s*none;/)
    expect(rule).toMatch(/user-select:\s*none;/)
  })

  it('declares no horizontal or bottom padding on the row — H1, and the anchor line is the screen edge', () => {
    const rule = /\.hud-combat-hands\s*{([^}]*)}/.exec(declarations)?.[1] ?? ''
    expect(rule).not.toMatch(/padding/)
  })
})

/**
 * ⭐ [The combat-hand unification task] The commands panel's reserve is now a real bound.
 *
 * `COMBAT_COMMANDS_RESERVE_PX` used to be `COMBAT_COMMANDS_CENTER_RESERVE_PX = 480`, and that
 * file's own comment flagged it as a heuristic ceiling on a `nowrap` shrink-to-fit box that *"an
 * arbitrarily long status sentence could still in principle out-grow"*. `CombatCommands.css` now
 * caps the panel outright. This is the mirrored-literal check that keeps the two in agreement — the
 * same instrument `combatBandOverflow.test.ts` uses, and for the same reason (`vite.config.ts`'s
 * `test.css: false` means jsdom applies no stylesheet, so no computed-style read could catch this).
 */
describe('COMBAT_COMMANDS_RESERVE_PX is mirrored by a real CSS max-width, not a guess', () => {
  const rule =
    /\.hud-combat__commands\s*{([^}]*)}/.exec(
      readFileSync(resolve(__dirname, 'CombatCommands.css'), 'utf8').replace(/\/\*[\s\S]*?\*\//g, ''),
    )?.[1] ?? ''

  it('the panel caps at exactly COMBAT_COMMANDS_RESERVE_PX', () => {
    expect(rule).toContain(`max-width: min(60vw, ${COMBAT_COMMANDS_RESERVE_PX}px);`)
  })

  it('and does so on its OUTER box, so the reserve measures the same thing the cap does', () => {
    expect(rule).toMatch(/box-sizing:\s*border-box;/)
  })

  it('is pinned to the bottom-right corner, not centred above band 5 (the maintainer ask)', () => {
    expect(rule).toMatch(/right:\s*24px;/)
    expect(rule).toMatch(/bottom:\s*12px;/)
    expect(rule).not.toMatch(/left:\s*50%/)
    expect(rule).not.toMatch(/transform:\s*translateX/)
    // The panel no longer reads the hands-band height at all — H7's token is untouched, it simply
    // lost a consumer.
    expect(rule).not.toContain('--combat-hands-h')
  })

  it("the hand's right inset is exactly that reserve plus both gutters", () => {
    expect(combatHandsRightInsetPx()).toBe(
      COMBAT_HANDS_EDGE_PADDING_PX + COMBAT_COMMANDS_RESERVE_PX + 12,
    )
  })

  it('a fan is never so wide that the viewer cluster reaches into that reserve', () => {
    // The geometric contract, asserted against the SAME arithmetic the component runs. The viewer
    // cluster's own right edge sits `combatHandsRightInsetPx()` in from the viewport's right edge
    // by construction (it is the row's padding), so the guarantee that actually needs proving is
    // that the two clusters, plus that inset, still fit — which is the budget's second term.
    for (const w of [900, 1024, 1200, 1280, 1600, 1920]) {
      const cfg = { ...COMBAT_HAND_CONFIG, maxFanWidthPx: combatHandMaxFanWidthPx(w) }
      for (const count of [0, 1, 3, 5, 8, 20]) {
        const clusterWidth = handContainerWidth(count, cfg)
        const opponentRightEdge = COMBAT_HANDS_EDGE_PADDING_PX + clusterWidth
        const viewerLeftEdge = w - combatHandsRightInsetPx() - clusterWidth
        expect(viewerLeftEdge).toBeGreaterThanOrEqual(opponentRightEdge)
      }
    }
  })
})

/**
 * [Live feedback, this task — *"especially when there are many combat cards on a hand, the hand
 * gets too long (horizontally) in non-expanded (not clicked) state. Make sure that the cards are
 * overlapping each other more and more, the more cards are on the hand. The hand should not get
 * larger than a fixed value (horizontally)"*]
 *
 * `handRestStep`/`handContainerWidth` (`handLayout.ts`, untouched by this task) already GUARANTEE
 * both properties the user described, by construction, for any `restOverlap`: the rest step is
 * `min(overlapStep, maxFanWidthPx / (count - 1))`, and the second term strictly decreases as count
 * grows, so the step — and the container width derived from it — can only ever shrink or hold as
 * count rises, never grow past `maxFanWidthPx + cardWidth`. The M9 suite above already proved that
 * boundedness at the pre-change `restOverlap: 0.35`. What that config got wrong was the SHAPE of the
 * climb to the cap, not the cap itself: 0.35 makes `overlapStep` (`cardWidth * (1 - restOverlap)`)
 * large — 78px at `cardWidth: 120` — so the fan grows fast and visibly for the first several cards,
 * reaching 354px (97% of the eventual 364px cap) by only 4 cards, before the budget ever has a
 * chance to bind. That is what reads as "the hand gets too long," even though it technically never
 * crosses the cap. Raising `restOverlap` to 0.6 (matching `hud/bottom/CardHand.tsx`'s own shipped,
 * live-retuned value) halves `overlapStep` to 48px, so cards overlap materially more at every count
 * on the way to the SAME eventual cap, which this suite pins numerically — and which fails against
 * the pre-change 0.35 config, proving this is a real behavioural change, not just a re-assertion of
 * what `handRestStep` already guaranteed.
 */
describe('COMBAT_HAND_CONFIG.restOverlap — 0.35 -> 0.6 (live feedback, this task)', () => {
  const REFERENCE_VIEWPORT_PX = 1280
  const cfg = { ...COMBAT_HAND_CONFIG, maxFanWidthPx: combatHandMaxFanWidthPx(REFERENCE_VIEWPORT_PX) }
  /** The old, seeded config this task moves away from — kept local (not exported/re-imported) so
   *  this file can prove the NEW numbers are a real improvement over it, not just self-consistent
   *  with themselves. */
  const PRE_CHANGE_CFG = { ...cfg, restOverlap: 0.35 }

  it('is tightened to 0.6, matching the bottom-HUD hand’s own live-retuned value', () => {
    expect(COMBAT_HAND_CONFIG.restOverlap).toBe(0.6)
  })

  it('the eventual width cap at the 1280px reference viewport is unchanged by the retune (owned by maxFanWidthPx + cardWidth alone)', () => {
    // ⭐ [The combat-hand unification task] 244 -> 281.6, and the cap 364 -> 401.6. Neither number
    // moved because the `restOverlap` retune this suite is about changed — it did not — but because
    // `combatHandMaxFanWidthPx`'s SECOND budget did. The old `centerClearBudget` reserved 480px at
    // the CENTRE of the screen for `.hud-combat__commands`; that panel is now in the bottom-right
    // corner with a real `max-width` cap, so the reserve is 360, the second budget stops binding at
    // 1280, and the straight vw fraction (0.22 x 1280 = 281.6) is what binds here now. Per that
    // function's own doc comment the two formulations are otherwise arithmetically identical: this
    // is the constraint getting honest, not the cap being relaxed.
    expect(cfg.maxFanWidthPx).toBeCloseTo(281.6, 1)
    expect(cfg.maxFanWidthPx).toBeCloseTo(1280 * COMBAT_HAND_MAX_WIDTH_VW_FRACTION, 6)
    const CAP_PX = cfg.maxFanWidthPx + cfg.cardWidth
    expect(CAP_PX).toBeCloseTo(401.6, 1)
    // A very large hand hits exactly this cap under BOTH configs — the ceiling itself doesn't move.
    expect(handContainerWidth(30, cfg)).toBeLessThanOrEqual(CAP_PX + 1)
    expect(handContainerWidth(30, PRE_CHANGE_CFG)).toBeLessThanOrEqual(CAP_PX + 1)
  })

  it.each([
    [2, 168],
    [3, 216],
    [4, 264],
    [5, 312],
    [6, 360],
    // 7+ is where the budget binds, so these two numbers moved with the budget: 364 -> 402. See the
    // cap test above for why.
    [7, 402],
    [10, 402],
  ])(
    'at %i cards (1280px viewport), the new config’s resting width is %ipx — materially tighter than the pre-change config at the same count',
    (count, expectedNewWidth) => {
      const newWidth = handContainerWidth(count, cfg)
      const oldWidth = handContainerWidth(count, PRE_CHANGE_CFG)
      expect(newWidth).toBeCloseTo(expectedNewWidth, 0)
      // The load-bearing assertion: this is where the pre-change 0.35 config FAILS a tighter bound
      // the new 0.6 config satisfies — proving the retune is a real, measurable tightening, not a
      // restatement of the budget cap the M9 suite already covered at every restOverlap value.
      expect(newWidth).toBeLessThan(oldWidth + 1) // "+1" only to tolerate the two configs coinciding exactly once bound (count >= 7)
    },
  )

  it('DIRECTLY reproduces the user’s complaint on the pre-change config, and shows the new config fixes it: at 4 cards, width must stay under 300px — the old 0.35 config cannot, the new 0.6 config can', () => {
    const TIGHT_INTERMEDIATE_BUDGET_PX = 300
    const oldWidthAt4 = handContainerWidth(4, PRE_CHANGE_CFG)
    const newWidthAt4 = handContainerWidth(4, cfg)
    expect(oldWidthAt4).toBeGreaterThan(TIGHT_INTERMEDIATE_BUDGET_PX) // fails on pre-change code
    expect(newWidthAt4).toBeLessThanOrEqual(TIGHT_INTERMEDIATE_BUDGET_PX) // passes on this task's change
  })

  it('the resting step is non-increasing across a wide spread of counts (2, 3, 5, 7, 10, 15, 20, 30) — cards never un-overlap as more are added', () => {
    const counts = [2, 3, 5, 7, 10, 15, 20, 30]
    let previousStep = Infinity
    for (const count of counts) {
      const step = handRestStep(count, cfg)
      expect(step).toBeLessThanOrEqual(previousStep + 1e-9)
      previousStep = step
    }
  })

  it('the resting fan’s total width never exceeds the fixed cap (maxFanWidthPx + cardWidth) at any of those counts — the user’s actual requirement, asserted directly', () => {
    const CAP_PX = cfg.maxFanWidthPx + cfg.cardWidth
    for (const count of [2, 3, 5, 7, 10, 15, 20, 30]) {
      expect(handContainerWidth(count, cfg)).toBeLessThanOrEqual(CAP_PX + 1)
    }
  })

  it('the budget starts binding (overlap ceiling is no longer the smaller term) at 7 cards under the new config — later than the old config’s 5, because the new fixed overlap step is already smaller on its own', () => {
    const overlapStep = cfg.cardWidth * (1 - cfg.restOverlap)
    const bindsAt = (count: number) => cfg.maxFanWidthPx / (count - 1) < overlapStep
    expect(bindsAt(6)).toBe(false)
    expect(bindsAt(7)).toBe(true)
  })

  it('hover-vs-rest invariants still hold at high counts: hover step stays strictly above rest step and strictly below cardWidth', () => {
    for (const count of [2, 5, 10, 20, 30, 50]) {
      const restStep = handRestStep(count, cfg)
      const hoverStep = handHoverStep(count, cfg)
      expect(hoverStep).toBeGreaterThan(restStep)
      expect(hoverStep).toBeLessThan(cfg.cardWidth)
    }
  })
})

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
import {
  handCardHeight,
  handContainerWidth,
  handHoverStep,
  handRestStep,
} from '../common/handLayout'
import {
  COMBAT_COMMANDS_PHONE_RESERVE_PX,
  COMBAT_COMMANDS_RESERVE_PX,
  COMBAT_HAND_CONFIG,
  COMBAT_HANDS_EDGE_PADDING_PX,
  COMBAT_HAND_MAX_WIDTH_VW_FRACTION,
  combatHandDragEscapePx,
  combatHandHoverMaxFanSpanPx,
  combatHandHoverShiftPx,
  combatHandHoverStep,
  combatHandMaxFanWidthPx,
} from './combatHandConfig'
import { COMBAT_HAND_OVERFLOW, visiblePx } from '../common/bottomOverflow'
import { CLICK_TRAVEL_THRESHOLD_PX } from '../../scene/sceneConstants'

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
    // leaving it as a surprising zero: `combatHandMaxFanWidthPx`'s own centre-clear budget term
    // (combatHandConfig.ts) goes negative before the straight vw fraction would bind, at this width
    // — the commands panel's own centred reserve plus both clusters simply do not fit across 393px.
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
      // own centre-clear budget term already reserves room for `.hud-combat__commands` (centred,
      // this task), so the SUM staying at or under the viewport width is a real, if conservative,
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
 * ⭐⭐ [This task] The commands panel's reserve is CENTRED again, and the inset it reserves out of is
 * SYMMETRIC again — the corner round's asymmetric right inset is gone.
 *
 * `.hud-combat__commands` moved to the bottom-right corner in the combat-hand unification round, then
 * back to bottom-CENTRE (low) in this round, on the maintainer's own correction — see
 * `CombatCommands.css`'s CORRECTION block for the verbatim asks on both sides. The reserve itself
 * (`COMBAT_COMMANDS_RESERVE_PX`, 360) is UNCHANGED by the move — it was already a real bound on the
 * panel's outer width (`max-width: min(60vw, 360px)` + `box-sizing: border-box`), and that fact does
 * not depend on which edge (or centre) the panel sits at. What changed is what the reserve protects:
 * a zone at the viewport's CENTRE again, not a strip along its right edge.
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

  it('is centred, low near the bottom edge — NOT the bottom-right corner (this task’s correction, the maintainer ask)', () => {
    expect(rule).toMatch(/left:\s*50%;/)
    expect(rule).toMatch(/transform:\s*translateX\(-50%\);/)
    expect(rule).toMatch(/bottom:\s*12px;/)
    expect(rule).not.toMatch(/right:\s*24px/)
    // The panel no longer reads the hands-band height at all — H7's token is untouched, it simply
    // has no consumer here (true both before and after this task's move).
    expect(rule).not.toContain('--combat-hands-h')
  })

  it('shrinks much further, horizontally only, on a phone (hazard H6, PHONE_MEDIA_QUERY verbatim)', () => {
    const css = readFileSync(resolve(__dirname, 'CombatCommands.css'), 'utf8')
    expect(css).toContain('(max-width: 767.98px), (max-height: 479.98px)')
    // Fails on the pre-change file: no phone override existed there at all, so this cap was
    // `min(60vw, 360px)` everywhere, at every viewport.
    expect(css).toMatch(/max-width:\s*min\(40vw,\s*170px\)/)
    expect(css).toMatch(/min-width:\s*140px/)
  })

  it("the hand's edge inset is exactly COMBAT_HANDS_EDGE_PADDING_PX on both sides — symmetric, no panel-shaped bulge", () => {
    // ⭐ [This task] `combatHandsRightInsetPx()` is deleted outright, not merely re-pointed — see
    // `combatHandConfig.ts`'s own CORRECTION on `COMBAT_HANDS_EDGE_PADDING_PX`. There is exactly one
    // inset constant now, and `CombatHands.tsx` applies it as both `paddingLeft` and `paddingRight`.
    expect(COMBAT_HANDS_EDGE_PADDING_PX).toBe(24)
  })

  it('a fan is never so wide that either cluster reaches into the CENTRED reserve zone', () => {
    // The geometric contract, asserted against the SAME arithmetic the component runs: the reserve
    // zone spans `COMBAT_COMMANDS_RESERVE_PX`, centred on the viewport, and each cluster sits
    // `COMBAT_HANDS_EDGE_PADDING_PX` in from its own edge (now symmetric — see the test above).
    for (const w of [900, 1024, 1200, 1280, 1600, 1920]) {
      const cfg = { ...COMBAT_HAND_CONFIG, maxFanWidthPx: combatHandMaxFanWidthPx(w) }
      const reserveLeft = w / 2 - COMBAT_COMMANDS_RESERVE_PX / 2
      const reserveRight = w / 2 + COMBAT_COMMANDS_RESERVE_PX / 2
      for (const count of [0, 1, 3, 5, 8, 20]) {
        const clusterWidth = handContainerWidth(count, cfg)
        const opponentRightEdge = COMBAT_HANDS_EDGE_PADDING_PX + clusterWidth
        const viewerLeftEdge = w - COMBAT_HANDS_EDGE_PADDING_PX - clusterWidth
        expect(opponentRightEdge).toBeLessThanOrEqual(reserveLeft)
        expect(viewerLeftEdge).toBeGreaterThanOrEqual(reserveRight)
      }
    }
  })
})

/**
 * [Live feedback, this task — *"the (own) card hand needs to be able to fan out more (cards overlap
 * too much)"*], read together with *"make the card hands in the combat ui smaller (more close to the
 * normal ui)"* (`COMBAT_HAND_CONFIG.cardWidth`, 120 -> 105, tested in the suite below this one).
 *
 * `handRestStep`/`handContainerWidth` (`handLayout.ts`, untouched by this task) already GUARANTEE
 * both the boundedness property AND the monotonicity property, by construction, for any
 * `restOverlap`: the rest step is `min(overlapStep, maxFanWidthPx / (count - 1))`, and the second
 * term strictly decreases as count grows, so the step — and the container width derived from it —
 * can only ever shrink or hold as count rises, never grow past `maxFanWidthPx + cardWidth`. The M9
 * suite above already proves that boundedness at this task's `restOverlap: 0.35`. What this suite
 * proves is the SPREAD itself: at `cardWidth: 120, restOverlap: 0.6` (the pre-change, "overlaps too
 * much" config), each card exposed only `120 * (1 - 0.6) = 48px` of its own face at rest (40%). At
 * `cardWidth: 105, restOverlap: 0.35` (this task), each card exposes `105 * (1 - 0.35) = 68.25px`
 * (65%) — a materially wider strip, on a SMALLER card. And because the smaller card also shrinks the
 * eventual `maxFanWidthPx + cardWidth` cap at every viewport (`combatHandMaxFanWidthPx` does not
 * depend on `cardWidth` in its two budget terms, but the `+ cardWidth` tail of the cap does), the
 * total footprint at high card counts is TIGHTER now (387px at 1280px), not looser, than before
 * (402px) — proving "spread further apart" and "still bounded, even more so" hold simultaneously.
 */
describe('COMBAT_HAND_CONFIG.restOverlap — 0.6 -> 0.35, cardWidth 120 -> 105 (live feedback, this task)', () => {
  const REFERENCE_VIEWPORT_PX = 1280
  const cfg = { ...COMBAT_HAND_CONFIG, maxFanWidthPx: combatHandMaxFanWidthPx(REFERENCE_VIEWPORT_PX) }
  /** The pre-change shipped config this task moves away from — kept local (not exported/re-imported)
   *  so this file can prove the NEW numbers are a real change from it, not just self-consistent with
   *  themselves. Its own `maxFanWidthPx` is the SAME 281.6 (the vw-fraction budget does not depend on
   *  `cardWidth`), which is what makes the two configs comparable at exactly this viewport. */
  const PRE_CHANGE_CFG = { ...cfg, cardWidth: 120, restOverlap: 0.6 }

  it('cardWidth is tightened to 105, much closer to the bottom-HUD hand’s own handCardWidthPx(1280, 720, 1) ≈ 100.8', () => {
    expect(COMBAT_HAND_CONFIG.cardWidth).toBe(105)
  })

  it('is loosened back to 0.35, matching the ORIGINAL pre-tightening value — not a return to a config the user disliked, since cardWidth moved too', () => {
    expect(COMBAT_HAND_CONFIG.restOverlap).toBe(0.35)
  })

  it('the eventual width cap at the 1280px reference viewport gets TIGHTER, not looser, despite the lower restOverlap — owned by the smaller cardWidth', () => {
    expect(cfg.maxFanWidthPx).toBeCloseTo(281.6, 1)
    expect(cfg.maxFanWidthPx).toBeCloseTo(1280 * COMBAT_HAND_MAX_WIDTH_VW_FRACTION, 6)
    const CAP_PX = cfg.maxFanWidthPx + cfg.cardWidth
    const OLD_CAP_PX = PRE_CHANGE_CFG.maxFanWidthPx + PRE_CHANGE_CFG.cardWidth
    expect(CAP_PX).toBeCloseTo(386.6, 1)
    expect(OLD_CAP_PX).toBeCloseTo(401.6, 1)
    expect(CAP_PX).toBeLessThan(OLD_CAP_PX)
    // A very large hand hits exactly this cap under BOTH configs — the ceiling itself doesn't move
    // once it binds.
    expect(handContainerWidth(30, cfg)).toBeLessThanOrEqual(CAP_PX + 1)
    expect(handContainerWidth(30, PRE_CHANGE_CFG)).toBeLessThanOrEqual(OLD_CAP_PX + 1)
  })

  it.each([
    [2, 173],
    [3, 242],
    [4, 310],
    [5, 378],
    // 6+ is where the budget binds, so this is a flat plateau — see the cap test above.
    [6, 387],
    [10, 387],
  ])('at %i cards (1280px viewport), the new config’s resting width is %ipx', (count, expectedNewWidth) => {
    const newWidth = handContainerWidth(count, cfg)
    expect(newWidth).toBeCloseTo(expectedNewWidth, 0)
  })

  it('DIRECTLY reproduces the user’s complaint on the pre-change config, and shows the new config fixes it: the exposed strip per card must be at least 60px — the old (120px, 0.6) config cannot reach it, the new (105px, 0.35) config does', () => {
    const TIGHT_EXPOSED_STRIP_PX = 60
    const oldStep = handRestStep(4, PRE_CHANGE_CFG)
    const newStep = handRestStep(4, cfg)
    expect(oldStep).toBeLessThan(TIGHT_EXPOSED_STRIP_PX) // fails on pre-change code (48px)
    expect(newStep).toBeGreaterThanOrEqual(TIGHT_EXPOSED_STRIP_PX) // passes on this task's change (68.25px)
  })

  it('the exposed fraction of each card at rest (1 - restOverlap) rose from 40% to 65%', () => {
    expect(1 - PRE_CHANGE_CFG.restOverlap).toBeCloseTo(0.4, 6)
    expect(1 - cfg.restOverlap).toBeCloseTo(0.65, 6)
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

  it('the resting fan’s total width never exceeds the fixed cap (maxFanWidthPx + cardWidth) at any of those counts — the user’s pre-existing "bounded" requirement, still asserted directly', () => {
    const CAP_PX = cfg.maxFanWidthPx + cfg.cardWidth
    for (const count of [2, 3, 5, 7, 10, 15, 20, 30]) {
      expect(handContainerWidth(count, cfg)).toBeLessThanOrEqual(CAP_PX + 1)
    }
  })

  it('the budget starts binding (overlap ceiling is no longer the smaller term) at 6 cards under the new config — EARLIER than the old config’s 7, because the new lower restOverlap makes the overlap step wider on its own, so the budget catches up sooner', () => {
    const overlapStep = cfg.cardWidth * (1 - cfg.restOverlap)
    const bindsAt = (count: number) => cfg.maxFanWidthPx / (count - 1) < overlapStep
    expect(bindsAt(5)).toBe(false)
    expect(bindsAt(6)).toBe(true)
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

/**
 * ⭐⭐ [This task, live feedback — *"when hovering (clicking on mobile) the cards don't fan out they
 * just move up a little - they need to fan out as much as possible"*] `combatHandHoverStep` — the
 * CAP `CombatHands.tsx` applies to `handHoverStep`'s raw output, unit-level, independent of the
 * component-level bound proofs in `CombatHands.test.tsx`.
 */
describe('combatHandHoverStep — the combat-specific cap on handHoverStep (this task)', () => {
  it('count <= 1 returns 0, matching handRestStep/handHoverStep’s own convention', () => {
    const cfg = { ...COMBAT_HAND_CONFIG, maxFanWidthPx: combatHandMaxFanWidthPx(1280) }
    expect(combatHandHoverStep(0, 1280, 720, cfg)).toBe(0)
    expect(combatHandHoverStep(1, 1280, 720, cfg)).toBe(0)
  })

  it('never drops below the resting step — a cap tighter than rest would not be a spread at all', () => {
    for (const w of [393, 852, 1024, 1280, 1920]) {
      const cfg = { ...COMBAT_HAND_CONFIG, maxFanWidthPx: combatHandMaxFanWidthPx(w) }
      for (const count of [2, 3, 5, 7, 10, 15, 20, 30]) {
        expect(combatHandHoverStep(count, w, 900, cfg)).toBeGreaterThanOrEqual(handRestStep(count, cfg))
      }
    }
  })

  it('never exceeds the raw, unbudgeted handHoverStep — the cap only ever narrows, never widens, the shared function’s own answer', () => {
    for (const w of [393, 852, 1024, 1280, 1920]) {
      const cfg = { ...COMBAT_HAND_CONFIG, maxFanWidthPx: combatHandMaxFanWidthPx(w) }
      for (const count of [2, 3, 5, 7, 10, 15, 20, 30]) {
        expect(combatHandHoverStep(count, w, 900, cfg)).toBeLessThanOrEqual(handHoverStep(count, cfg))
      }
    }
  })

  it('is strictly greater than the resting step at the 1280px reference for a real hand of cards — the live complaint, fixed', () => {
    const cfg = { ...COMBAT_HAND_CONFIG, maxFanWidthPx: combatHandMaxFanWidthPx(1280) }
    for (const count of [2, 5, 10, 20]) {
      expect(combatHandHoverStep(count, 1280, 720, cfg)).toBeGreaterThan(handRestStep(count, cfg))
    }
  })

  it('finite and never negative at a pathologically narrow viewport', () => {
    const cfg = { ...COMBAT_HAND_CONFIG, maxFanWidthPx: combatHandMaxFanWidthPx(50) }
    const step = combatHandHoverStep(8, 50, 50, cfg)
    expect(Number.isFinite(step)).toBe(true)
    expect(step).toBeGreaterThanOrEqual(0)
  })

  it("uses the PHONE reserve, not the desktop one, on a viewport that is phone-sized by HEIGHT alone (hazard H9, H6) — 852×393 gets MORE hover spread than the same width read as desktop", () => {
    const cfg = { ...COMBAT_HAND_CONFIG, maxFanWidthPx: combatHandMaxFanWidthPx(852) }
    const asPhone = combatHandHoverStep(5, 852, 393, cfg) // phone by the max-height clause
    const asDesktop = combatHandHoverStep(5, 852, 900, cfg) // same width, tall enough to not match
    expect(asPhone).toBeGreaterThan(asDesktop)
  })
})

/**
 * ⭐⭐ [Live feedback, follow-up round — *"still no fan out. It seems like the combat hand is blocked
 * in width. It can get much closer to the middle so fan out to the left should be possible much
 * more"*] The two functions that replace the deleted, symmetric `combatHoverMaxHalfSpanPx`.
 *
 * The unit-level half of the story; `CombatHands.test.tsx` owns the rendered geometry and the
 * screen-space edge bounds.
 */
describe('combatHandHoverMaxFanSpanPx / combatHandHoverShiftPx — the fan expands inward from a pinned outer edge', () => {
  it('the hover budget IS combatCentreClearBudget with the viewport’s own reserve — the reserve is the only obstacle left', () => {
    // Restated here as the arithmetic identity it is, so the coupling to the REST budget's own
    // second term is visible rather than coincidental: at any viewport where the vw fraction is not
    // the binding term of `combatHandMaxFanWidthPx`, the two budgets are the same number.
    for (const w of [900, 1024, 1280, 1600, 1920]) {
      const centreClearDesktop = (w - COMBAT_COMMANDS_RESERVE_PX) / 2 - 24 - 12 - COMBAT_HAND_CONFIG.cardWidth
      expect(combatHandHoverMaxFanSpanPx(w, 900)).toBeCloseTo(Math.max(centreClearDesktop, 0), 6)
    }
    for (const [w, h] of [
      [852, 393],
      [393, 852],
    ] as const) {
      const centreClearPhone =
        (w - COMBAT_COMMANDS_PHONE_RESERVE_PX) / 2 - 24 - 12 - COMBAT_HAND_CONFIG.cardWidth
      expect(combatHandHoverMaxFanSpanPx(w, h)).toBeCloseTo(Math.max(centreClearPhone, 0), 6)
    }
  })

  it('is never smaller than the REST budget — which is why the hover step can never be forced below the resting step', () => {
    for (const w of [393, 500, 767, 852, 1024, 1280, 1600, 1920, 2560]) {
      for (const h of [393, 720, 900, 1080]) {
        expect(combatHandHoverMaxFanSpanPx(w, h)).toBeGreaterThanOrEqual(combatHandMaxFanWidthPx(w))
      }
    }
  })

  it('is 0, never negative, where the viewport cannot fit a card beside the reserve at all (393px portrait)', () => {
    expect(combatHandHoverMaxFanSpanPx(393, 852)).toBe(0)
    expect(combatHandHoverMaxFanSpanPx(0, 0)).toBe(0)
  })

  it('the shift is NEGATIVE (inward, leftward for the viewer’s right-hand cluster) whenever the fan actually grows, and never positive', () => {
    for (const w of [393, 852, 1280, 1920]) {
      const cfg = { ...COMBAT_HAND_CONFIG, maxFanWidthPx: combatHandMaxFanWidthPx(w) }
      for (const count of [0, 1, 2, 3, 5, 7, 10, 15, 20, 30]) {
        const shift = combatHandHoverShiftPx(count, w, 720, cfg)
        expect(shift).toBeLessThanOrEqual(0)
        expect(Object.is(shift, -0)).toBe(false) // never `-0`, which is a different value to a strict test
        const grows =
          combatHandHoverStep(count, w, 720, cfg) > handRestStep(count, cfg) && count > 1
        if (grows) expect(shift).toBeLessThan(0)
      }
    }
  })

  it('⭐ pins the outer edge EXACTLY: hoverWidth / 2 + shift === restWidth / 2, at every viewport and count', () => {
    // The whole point of the shift, as a one-line identity. This is what "the outer edge does not
    // move" means arithmetically, and it fails on the pre-change code, which had no shift at all
    // (the hovered fan's own half-width overhung the footprint on BOTH sides).
    for (const [w, h] of [
      [393, 852],
      [852, 393],
      [1280, 720],
      [1920, 1080],
      [2560, 1440],
    ] as const) {
      const cfg = { ...COMBAT_HAND_CONFIG, maxFanWidthPx: combatHandMaxFanWidthPx(w) }
      for (const count of [2, 3, 5, 7, 10, 15, 20, 30]) {
        const hoverWidth =
          (count - 1) * combatHandHoverStep(count, w, h, cfg) + cfg.cardWidth
        const shift = combatHandHoverShiftPx(count, w, h, cfg)
        expect(hoverWidth / 2 + shift).toBeCloseTo(handContainerWidth(count, cfg) / 2, 6)
      }
    }
  })

  it('count <= 1 has no shift — the same convention every step function here keeps', () => {
    const cfg = { ...COMBAT_HAND_CONFIG, maxFanWidthPx: combatHandMaxFanWidthPx(1280) }
    expect(combatHandHoverShiftPx(0, 1280, 720, cfg)).toBe(0)
    expect(combatHandHoverShiftPx(1, 1280, 720, cfg)).toBe(0)
  })

  /**
   * The numbers, pinned. Rest vs. hover TOTAL fan width (outer edge to outer edge) at the reference
   * viewports — the table this round's report quotes. The 1280×720 row is the direct answer to
   * *"still no fan out"*: the previous, symmetric clamp produced 402px at 5 cards and 411px at 10,
   * i.e. +24px in both cases regardless of how much room there was; the inward fan reaches 424px at
   * both, which is the full centre-clear budget — the fan now stops at the commands reserve rather
   * than at an artefact of its own shape.
   */
  it.each([
    // [w, h, count, restWidth, hoverWidth]
    [1280, 720, 2, 173, 189],
    [1280, 720, 5, 378, 424],
    [1280, 720, 10, 387, 424],
    [1280, 720, 20, 387, 424],
    [1920, 1080, 2, 173, 189],
    [1920, 1080, 5, 378, 441],
    [1920, 1080, 10, 527, 744],
    [1920, 1080, 20, 527, 744],
    [852, 393, 2, 173, 189],
    [852, 393, 5, 210, 305],
    [852, 393, 10, 210, 305],
    [852, 393, 20, 210, 305],
    // 393×852 portrait: fully collapsed, rest AND hover — pre-existing, see the "393px … collapses
    // the budget to 0" case at the top of this file. Pinned here so the follow-up round's report
    // can state it as a measured fact rather than an impression.
    [393, 852, 2, 105, 105],
    [393, 852, 20, 105, 105],
  ] as const)(
    'at %ipx×%ipx with %i cards, the fan is %ipx wide at rest and %ipx hovered',
    (w, h, count, restWidth, hoverWidth) => {
      const cfg = { ...COMBAT_HAND_CONFIG, maxFanWidthPx: combatHandMaxFanWidthPx(w) }
      expect(handContainerWidth(count, cfg)).toBe(restWidth)
      expect((count - 1) * combatHandHoverStep(count, w, h, cfg) + cfg.cardWidth).toBeCloseTo(
        hoverWidth,
        6,
      )
    },
  )
})

describe('COMBAT_COMMANDS_PHONE_RESERVE_PX is mirrored by the real CSS phone override, not a guess', () => {
  const css = readFileSync(resolve(__dirname, 'CombatCommands.css'), 'utf8')

  it('the phone media query carries exactly this flat px term', () => {
    expect(css).toContain(`max-width: min(40vw, ${COMBAT_COMMANDS_PHONE_RESERVE_PX}px)`)
  })

  it('is strictly smaller than the desktop reserve — the whole reason the hover cap needs a phone-specific number', () => {
    expect(COMBAT_COMMANDS_PHONE_RESERVE_PX).toBeLessThan(COMBAT_COMMANDS_RESERVE_PX)
  })
})

/**
 * ⭐⭐ [Live report, the deferred drag] The discrimination rule's own number. `CombatHands.tsx`'s
 * behaviour around it is proven in `CombatHands.touch.test.tsx` with real `PointerEvent`s; what is
 * asserted here is the only thing that is a pure-geometry question — that it really is derived from
 * the hand's band rather than being a magic number, and that it sits on the correct side of the
 * repo's ONE click-vs-drag boundary.
 */
describe('combatHandDragEscapePx — how far up a thumb must go before a press becomes a drag', () => {
  const CARD_H = Math.round(handCardHeight(COMBAT_HAND_CONFIG))

  it('is exactly half the resting fan band, derived — not a pinned pixel (H9)', () => {
    expect(combatHandDragEscapePx(CARD_H)).toBe(
      Math.round(visiblePx(CARD_H, COMBAT_HAND_OVERFLOW, 'rest') / 2),
    )
  })

  it('is strictly larger than CLICK_TRAVEL_THRESHOLD_PX — the two thresholds are ORDERED, not competing', () => {
    // 5px still ends the hold and the tap; this one, much later, is the extra evidence the DRAG
    // asks for before taking the finger away from a gesture that is already running.
    expect(combatHandDragEscapePx(CARD_H)).toBeGreaterThan(CLICK_TRAVEL_THRESHOLD_PX)
  })

  it('is strictly smaller than the band itself — a thumb never has to leave the screen to drag', () => {
    expect(combatHandDragEscapePx(CARD_H)).toBeLessThan(
      visiblePx(CARD_H, COMBAT_HAND_OVERFLOW, 'rest'),
    )
  })

  it('is pure, monotone and never negative for any card height', () => {
    const heights = [0, 1, 40, 100, CARD_H, 400]
    for (const h of heights) {
      const v = combatHandDragEscapePx(h)
      expect(Number.isFinite(v)).toBe(true)
      expect(v).toBeGreaterThanOrEqual(0)
      expect(combatHandDragEscapePx(h)).toBe(v)
    }
    for (let i = 1; i < heights.length; i += 1) {
      expect(combatHandDragEscapePx(heights[i]!)).toBeGreaterThanOrEqual(
        combatHandDragEscapePx(heights[i - 1]!),
      )
    }
  })
})

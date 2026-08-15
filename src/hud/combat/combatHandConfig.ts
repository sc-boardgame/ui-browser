/**
 * combatHandConfig — the combat viewport's own `HandLayoutConfig` (doc 05 §4.1).
 *
 * Milestone **C.3** (this file, `CombatHands.tsx`, `CombatHands.css`). Tuned from the Wave-0 seed
 * against the Figma (`combat-design-figma-ROUGH.png`, 1426 × 1026 — the same reference frame
 * `combatLayout.ts`'s band table measures off) and `hud/bottom/CardHand.tsx`'s shipped
 * `DEFAULT_HAND_CONFIG`, not by eye alone.
 *
 * This is a **value, not new maths**. `hud/common/handLayout.ts`'s `computeHandLayout` is reused
 * verbatim; only its config differs, because `DEFAULT_HAND_CONFIG` is tuned for the bottom bar's
 * ~8vw slot and its own comment says it is *"not meant to be readable at rest or on hover"*. In the
 * combat viewport the hand is the player's primary instrument and has a full 15vh band to itself:
 * wider cards, much less overlap, a much larger fan budget.
 *
 * `handLayout.ts` itself is **untouched** by this iteration.
 *
 * ## ⭐ The combat-hand unification (iteration 14) — what this file still owns, and what it gave up
 *
 * The maintainer: *"Hook up the new combat card hand to the combat ui as well. They should use the
 * same hand system."* `CombatHands.tsx` now drives the SAME machinery `hud/bottom/CardHand.tsx`
 * does — `bottomOverflow.ts`'s three-tier lift, `useCardSelection`'s one global slot and its one
 * document listener, `useClusterLift`, `useHoverCapable`, `useLongPressHover`'s hold-to-open, the
 * scrub's `handCardIndexAtOffsetX`, and `enlargeAnchor="prompt"`'s fixed prominent display. This
 * file is what stays combat-specific, and it is now genuinely only VALUES: the card size, the fan
 * budget, and the layout constants the budget is derived from.
 *
 * Two things it lost: `COMBAT_HAND_HOVER_LIFT_PX` (see the note where it used to be, at the bottom
 * of this file) and the centre reserve (see {@link COMBAT_COMMANDS_RESERVE_PX}).
 *
 * ## `--ui-scale`: still deliberately NOT applied
 *
 * Re-examined by the unification rather than inherited. `hud/bottom/CardHand.tsx` derives its card
 * width from `bottomCardSizes.ts` (viewport- and `--ui-scale`-derived); this hand keeps flat px
 * authored against the Figma frame, for three reasons. (1) Nothing else in the combat shell scales:
 * the five band heights are `vh`/`clamp()` with no `var(--ui-scale)` term (`combatLayout.ts`, whose
 * own header records that decision and why it is BLOCKED from changing — `combatSceneLayout.ts`'s
 * camera fit is solved against band 4's top edge, hazard H7). A hand that scaled inside bands that
 * do not would be worse than either extreme. (2) It buys nothing on desktop: `--ui-scale` is
 * exactly 1 at the 1280×720 reference, so `scaledPx(N, 1) === N` makes every number here identical.
 * (3) It does not fix the phone either: at 852×393 the scale is 0.546 (not 0.5), which would put a
 * 66px card in a 59px band — still overflowing, just illegibly. The fit on a short viewport is the
 * overflow tier's job now, not the scale's.
 */
import { DEFAULT_HAND_CONFIG } from '../common/handLayout'
import type { HandLayoutConfig } from '../common/handLayout'

/**
 * Fraction of the viewport width ONE side's resting fan (opponent OR viewer, not both combined) may
 * span — the combat-local analogue of `handLayout.ts`'s `HAND_MAX_WIDTH_VW_FRACTION` (0.08, the
 * bottom bar's ~8vw). Measured directly off the Figma: the viewer's (right) card fan spans roughly
 * x=1043..1303 of the 1426px-wide reference frame (~18%), the opponent's (left) fan roughly
 * x=17..310 (~21%) — both comfortably inside band 5 without the two fans meeting in the middle
 * (there is a wide gap for "Active Modules"/the canvas between them). `0.22` sits just above the
 * larger of those two measurements, giving each fan a little breathing room past what the mock draws
 * exactly, while staying nowhere near the seeded `0.45` (which would let a single side's fan span
 * nearly half the screen — a spread, not a compact readable pile).
 */
export const COMBAT_HAND_MAX_WIDTH_VW_FRACTION = 0.22

/**
 * > **CORRECTION (the combat-hand unification task) — the reserve moved with the panel it
 * > reserves for.** This constant used to be `COMBAT_COMMANDS_CENTER_RESERVE_PX = 480`: a zone at
 * > the CENTRE of the viewport that both fans had to stay clear of, because
 * > `.hud-combat__commands` was `left: 50%; transform: translateX(-50%)`. The maintainer moved the
 * > panel to the bottom-RIGHT corner (*"the buttonarea conditionally placed in the middle should be
 * > placed lower, at the bottom right above the screen end"*), so a centre reserve is now a stale
 * > constraint shrinking the hand for an obstacle that is no longer there. It is replaced, not
 * > deleted — the panel still occupies real estate along the bottom edge, and the viewer's fan
 * > lives on that same edge.
 * >
 * > **And it is now a real bound rather than a heuristic ceiling.** The old comment flagged, and
 * > could not close, that 480 was a guess at a `nowrap` shrink-to-fit box's width: *"an arbitrarily
 * > long status sentence could still in principle out-grow the reserve"*. `CombatCommands.css` now
 * > caps the panel at `max-width: min(60vw, 360px)` with `box-sizing: border-box`, and the status
 * > line inside it already ellipsizes (`overflow: hidden; text-overflow: ellipsis`), so 360 is the
 * > panel's true maximum outer width and this reserve cannot be out-grown. `combatHandConfig.test.ts`
 * > asserts the CSS still carries that cap, the same mirrored-literal discipline this file already
 * > uses for its other CSS-side numbers.
 */
export const COMBAT_COMMANDS_RESERVE_PX = 360

/** Mirrors `.hud-combat__commands`'s own `right`/`bottom` gutter in `CombatCommands.css`, and the
 *  gap this file keeps between that panel and the viewer's fan. */
const COMBAT_COMMANDS_EDGE_GAP_PX = 12

/**
 * The fixed inset between the viewport's LEFT edge and the opponent cluster's own box. Exported
 * because `CombatHands.tsx` now applies it inline (hazard H1: the sizes live in TS and are consumed
 * by TS — `CombatHands.css` no longer declares a horizontal padding for this file to mirror) and
 * `CombatHands.test.tsx` measures cluster reach with it.
 */
export const COMBAT_HANDS_EDGE_PADDING_PX = 24

/** Mirrors `COMBAT_HAND_CONFIG.cardWidth` below, pulled out to its own constant: the object literal
 *  builds `maxFanWidthPx` by calling `combatHandMaxFanWidthPx`, which (below) needs this value
 *  BEFORE `COMBAT_HAND_CONFIG` exists — reading `COMBAT_HAND_CONFIG.cardWidth` from inside that
 *  function would be a circular read (a TDZ crash), not a cyclic-but-safe one. */
const COMBAT_HAND_CARD_WIDTH_PX = 120

/** Small fixed buffer past the exact computed boundary, so two cluster edges never land flush on
 *  the same pixel. */
const COMBAT_HANDS_CLEARANCE_MARGIN_PX = 12

/**
 * The inset between the viewport's RIGHT edge and the viewer cluster's own box: the commands
 * panel's own gutter, plus the panel's bounded width, plus a gap. The viewer's fan therefore sits
 * immediately to the LEFT of the button area, along the same bottom edge, rather than under it.
 *
 * Exported and applied inline by `CombatHands.tsx` as `.hud-combat-hands`'s `padding-right` — H1:
 * the number lives here, in TS, and is consumed by TS. `CombatHands.css` declares no horizontal
 * padding at all any more, so there is nothing left for this file to mirror by hand.
 */
export function combatHandsRightInsetPx(): number {
  return COMBAT_HANDS_EDGE_PADDING_PX + COMBAT_COMMANDS_RESERVE_PX + COMBAT_COMMANDS_EDGE_GAP_PX
}

/**
 * Derives one side's rest-fan pixel budget from the current viewport width — same seam as
 * `handMaxFanWidthPx`, kept local here (not added to `handLayout.ts`, which stays untouched) since
 * it is combat's own proportion, not a shared one. Pure so it is unit-testable without touching
 * `window`.
 *
 * Returns the SMALLER of two independent budgets:
 *
 *  1. The straight vw fraction (`COMBAT_HAND_MAX_WIDTH_VW_FRACTION`) — the maintainer's *"the hand
 *     should not get larger than a fixed value"*, unchanged by this task.
 *  2. `sideBySideBudget`: the largest fan span at which the OPPONENT's cluster (inset
 *     `COMBAT_HANDS_EDGE_PADDING_PX` from the left edge) and the VIEWER's cluster (inset
 *     {@link combatHandsRightInsetPx} from the right edge) still do not meet in the middle, with
 *     `COMBAT_HANDS_CLEARANCE_MARGIN_PX` to spare. Both clusters are `handContainerWidth`-wide,
 *     i.e. `fanSpan + cardWidth`, so:
 *
 *     ```
 *     edgePadding + W  +  margin  +  W + rightInset  <=  viewportWidth
 *     W = fanSpan + cardWidth
 *     ```
 *
 * ⚠ This REPLACES the old `centerClearBudget`, which reserved a 480px zone at the centre of the
 * viewport because that is where `.hud-combat__commands` used to sit. The panel is now in the
 * bottom-right corner, so the centre is free and the right edge is not — the constraint moved with
 * the obstacle rather than being dropped. Worth stating explicitly, because it looks like a
 * coincidence and is not one: the two formulations differ only by whether the panel's own gutter is
 * counted once at the edge or split about the centre, and they agree EXACTLY whenever the panel gap
 * equals the clearance margin (both 12px here). So at the old 480px reserve this function would
 * return byte-identical numbers before and after the move; every number that DID change came from
 * the reserve itself shrinking 480 → 360 once `CombatCommands.css` gained a real `max-width` cap
 * (see {@link COMBAT_COMMANDS_RESERVE_PX}) — i.e. the hand got wider because the constraint got
 * honest, not because it was relaxed.
 *
 * `CombatHands.test.tsx` proves the geometric contract — the two clusters never meet, and the
 * viewer's cluster never reaches into the commands panel's reserve — for a spread of viewport
 * widths and hand counts, using this function and `handContainerWidth` directly, the SAME arithmetic
 * the component runs.
 */
export function combatHandMaxFanWidthPx(viewportWidth: number): number {
  const widthBudget = viewportWidth * COMBAT_HAND_MAX_WIDTH_VW_FRACTION
  const sideBySideBudget =
    (viewportWidth -
      COMBAT_HANDS_EDGE_PADDING_PX -
      combatHandsRightInsetPx() -
      COMBAT_HANDS_CLEARANCE_MARGIN_PX) /
      2 -
    COMBAT_HAND_CARD_WIDTH_PX
  return Math.max(Math.min(widthBudget, sideBySideBudget), 0)
}

export const COMBAT_HAND_CONFIG: HandLayoutConfig = {
  // Spread first, even though every field below is overridden — `HandLayoutConfig` has exactly
  // these five fields today, so this is a no-op in practice, but it keeps this object's SHAPE
  // pinned to whatever `DEFAULT_HAND_CONFIG` declares rather than to a hand-copied field list: a
  // future sixth field added to `HandLayoutConfig`/`DEFAULT_HAND_CONFIG` shows up here automatically
  // instead of silently defaulting to `undefined`.
  ...DEFAULT_HAND_CONFIG,
  /**
   * Roughly 1.4x the bottom bar's 84px (not the seed's flat double/160) — sized so a card's derived
   * HEIGHT (`cardWidth * CARD_ASPECT`, aspect ≈1.543) lands close to what the Figma actually draws
   * for a hand card: at 120px wide that's ≈185px tall, against band 5's own measured Figma height of
   * ≈156px (1026 - 870). The card is still intentionally taller than its own band — the fan is
   * allowed to rise into band 4's territory at rest, exactly as the Figma draws it, and further into
   * band 3 on enlarge — but 160 (≈247px tall, 1.6x the band) overshot that by much more than the mock
   * shows. This hand must be readable at rest, unlike the bottom bar's compact sliver.
   */
  cardWidth: COMBAT_HAND_CARD_WIDTH_PX,
  /** `combatHandMaxFanWidthPx(1280)` — self-consistent with the live-width derivation above, the
   *  same discipline `DEFAULT_HAND_CONFIG`'s own comment describes for its 8vw value. The component
   *  always overrides this with the real viewport width, the same way `CardHand.tsx`'s
   *  `useHandConfig` does for the bottom bar. */
  maxFanWidthPx: combatHandMaxFanWidthPx(1280),
  /** [Live feedback, this task — *"especially when there are many combat cards on a hand, the hand
   *  gets too long (horizontally) in non-expanded state; make sure cards overlap more and more the
   *  more cards are on the hand; the hand should not get larger than a fixed value"*] Raised from the
   *  seeded 0.35 to 0.6 — matching `hud/bottom/CardHand.tsx`'s own shipped, live-retuned
   *  `DEFAULT_HAND_CONFIG.restOverlap` (`handLayout.ts`).
   *
   *  `handRestStep` (`handLayout.ts`, untouched) already guarantees the two properties the user
   *  asked for, by construction, for ANY `restOverlap` value: the step is `min(overlapStep,
   *  budgetStep)` where `budgetStep = maxFanWidthPx / (count - 1)` strictly decreases as `count`
   *  grows, so the step (and therefore the fan) is monotonically non-increasing in count, and
   *  `handContainerWidth` is provably `<= maxFanWidthPx + cardWidth` at every count (see
   *  `combatHandConfig.test.ts`'s pre-existing "M9: never exceeds its own budget" suite, which
   *  already covered this at the seeded 0.35). So the width was NEVER literally unbounded — the bug
   *  was that 0.35 (65% of each card exposed) made `overlapStep` large (78px at `cardWidth: 120`),
   *  which stayed the SMALLER, binding term (`handRestStep`'s min) for the first several cards, so a
   *  hand's width grew fast and visibly before the `maxFanWidthPx` budget ever took over — e.g. at a
   *  1280px viewport, 0.35 grew the fan 198px (2 cards) -> 276px (3) -> 354px (4), nearly the whole
   *  way to the eventual 364px cap, well before the budget bound at 5. That fast early growth is
   *  exactly what reads as "the hand gets too long" even though it never actually crossed the cap.
   *
   *  0.6 makes `overlapStep` 48px instead — the SAME 364px eventual cap at 1280px (unaffected;
   *  `maxFanWidthPx` alone owns that, see `combatHandMaxFanWidthPx`), but every count on the way
   *  there is now visibly, materially smaller: 168px (2) -> 216px (3) -> 264px (4) -> 312px (5) ->
   *  360px (6) -> 364px, capped (7+) — a slower, steadier climb to the same ceiling, rather than
   *  nearly reaching it in the first three cards. `combatHandConfig.test.ts`'s new "restOverlap
   *  0.35 -> 0.6" suite pins these exact before/after numbers and proves the pre-change config fails
   *  the tighter intermediate-count thresholds. */
  restOverlap: 0.6,
  /**
   * Smaller than `restOverlap` by construction (`handHoverStep`'s documented invariant) — kept at
   * the seeded value.
   *
   * ⚠ **The combat hand never calls `handHoverStep`.** `HandLayoutConfig` requires the field, and
   * the invariant above is still worth keeping true, but this hand's fan geometry is REST-ONLY in
   * every interaction state: only the vertical {@link COMBAT_HAND_OVERFLOW} tier changes on hover.
   * That is a deliberate divergence from `hud/bottom/CardHand.tsx`, and it is a layout fact rather
   * than a preference — the bottom HUD's hand re-spreads into free space to its left, whereas each
   * combat fan is boxed between a fixed screen edge on one side and either the commands panel's
   * reserve or its own mirror image on the other (see {@link combatHandMaxFanWidthPx}), so there is
   * nowhere for a wider fan to grow that is not already spoken for. It does not need one either:
   * at `cardWidth: 120` and `restOverlap: 0.6` every card already exposes a 48px strip of its own
   * face at rest, which is the legibility the bottom hand's hover spread exists to buy.
   */
  hoverOverlap: 0.2,
  /** Bumped from the seeded 8 to 10 — the Figma's fan reads as more pronouncedly tilted than the
   *  bottom bar's subtle 6deg fold (outer cards visibly angled, not just a thin rotated sliver); 10
   *  reads closer to that without tipping into the old wide MTG-Arena fan `handLayout.ts`'s own
   *  header comment says this machinery deliberately left behind. */
  maxRotateDeg: 10,
}

/**
 * ⚠ `COMBAT_HAND_HOVER_LIFT_PX` was here, and is DELETED by the combat-hand unification.
 *
 * It was a flat 24px rise, mirrored by hand into a `@media (hover: hover)` `:hover` rule in
 * `CombatHands.css` that set `--combat-hand-hover-lift`, which the component's inline `transform`
 * then read through `var()`. That custom-property idiom is the established fix for "an inline
 * transform beats a stylesheet `:hover` rule", and it was the right answer while the lift was the
 * ONLY hover feedback this fan had — but it is a second, independent implementation of the thing
 * `hud/common/bottomOverflow.ts` already is, and it could only ever express ONE tier, for a mouse,
 * with no way to reach it from a finger.
 *
 * The unified hand computes its tier in React state instead (`rest`/`clusterHover`/`cardHover`,
 * gated on `useHoverCapable()` and the event's own `pointerType`), so the lift IS the inline
 * transform and there is no stylesheet rule left to lose the specificity fight with. The hazard the
 * idiom guarded against cannot arise here any more; the surviving lift is strictly larger (52px
 * rest→full at the shipped card size, against the old 24) and, unlike the old one, reachable on
 * touch. `hoverMediaQuery.test.ts`'s row for `.hud-combat-hands__card:hover` goes with it (H7).
 */

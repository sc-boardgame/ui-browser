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
 * > **CORRECTION (this task — a live 900×700 check found both fans overlapping
 * > `.hud-combat__commands`, the confirm/pass/status panel).** `COMBAT_HAND_MAX_WIDTH_VW_FRACTION`
 * > alone is a straight fraction of viewport width, so it shrinks in lockstep with the viewport —
 * > but `.hud-combat__commands` (`CombatCommands.css`) does NOT: it is a `nowrap` status sentence at
 * > a fixed font-size, sized `min-width: 260px` and up from there, so its pixel footprint stays
 * > roughly constant regardless of viewport width. At a wide viewport (1600px, confirmed fine live)
 * > that roughly-constant panel is a small share of the screen and the vw-fraction fans never reach
 * > it. At a narrow one (900px) the SAME panel is a much bigger share of the screen, and the
 * > vw-fraction fans — while individually narrower in absolute pixels than at 1600px — still reach
 * > far enough toward centre to cross into it. `combatHandMaxFanWidthPx` below now also caps the fan
 * > against a fixed centre reserve, never widening it past what `COMBAT_HAND_MAX_WIDTH_VW_FRACTION`
 * > already allowed — see that function's own comment for the full reasoning and its limits.
 */
const COMBAT_COMMANDS_CENTER_RESERVE_PX = 480

/** Mirrors `.hud-combat-hands`'s own horizontal padding (`CombatHands.css`'s `padding: 0 24px
 *  12px`) — the fixed inset between the viewport edge and a hand cluster's own box, which (with the
 *  fan span and one card width) determines how close to centre a cluster's own outer, centre-facing
 *  edge can reach. Hand-mirrored, not imported, the same discipline `CombatViewport.css`'s own
 *  header uses for `COMBAT_BATTLEFIELD_MIN_H_PX` — this file does not own `CombatHands.css` well
 *  enough to import a number out of it, so it copies the literal with a pointer back here. */
const COMBAT_HANDS_EDGE_PADDING_PX = 24

/** Mirrors `COMBAT_HAND_CONFIG.cardWidth` below, pulled out to its own constant: the object literal
 *  builds `maxFanWidthPx` by calling `combatHandMaxFanWidthPx`, which (below) needs this value
 *  BEFORE `COMBAT_HAND_CONFIG` exists — reading `COMBAT_HAND_CONFIG.cardWidth` from inside that
 *  function would be a circular read (a TDZ crash), not a cyclic-but-safe one. */
const COMBAT_HAND_CARD_WIDTH_PX = 120

/** Small fixed buffer past the exact computed boundary, so a cluster's edge and the reserved zone
 *  never land flush on the same pixel. */
const COMBAT_HANDS_CENTER_CLEARANCE_MARGIN_PX = 12

/**
 * Derives one side's rest-fan pixel budget from the current viewport width — same seam as
 * `handMaxFanWidthPx`, kept local here (not added to `handLayout.ts`, which stays untouched) since
 * it is combat's own proportion, not a shared one. Pure so it is unit-testable without touching
 * `window`.
 *
 * Returns the SMALLER of two independent budgets:
 *  1. The original straight vw fraction (`COMBAT_HAND_MAX_WIDTH_VW_FRACTION`).
 *  2. `centerClearBudget`: the largest fan span that still leaves a cluster's own centre-facing edge
 *     (`COMBAT_HANDS_EDGE_PADDING_PX` + fan span + one card width, `handContainerWidth`'s own
 *     formula) clear of a `COMBAT_COMMANDS_CENTER_RESERVE_PX`-wide zone centred on the viewport,
 *     with `COMBAT_HANDS_CENTER_CLEARANCE_MARGIN_PX` to spare.
 *
 * Because this is a MIN, it can only ever shrink the fan relative to the pre-fix behaviour, never
 * widen it — a viewport where budget (1) already won (nothing was wrong there, e.g. the confirmed-OK
 * 1600px case) renders byte-for-byte as before. `CombatHands.test.tsx` proves the geometric contract
 * (a cluster's computed edge never crosses the reserve) for a spread of viewport widths and hand
 * counts, using this function and `handContainerWidth` directly — the SAME arithmetic the component
 * runs, not a re-derivation.
 *
 * What this does NOT prove: `COMBAT_COMMANDS_CENTER_RESERVE_PX` is a heuristic ceiling on
 * `.hud-combat__commands`'s real rendered width, not a measurement of it — this file cannot read
 * that panel's actual DOM box (no ref, no `ResizeObserver`; `CombatCommands.tsx`/`.css` are another
 * milestone's files) and CSS alone does not bound a `nowrap` shrink-to-fit box tightly. An
 * arbitrarily long status sentence could still in principle out-grow the reserve. Closing that gap
 * for good would mean measuring the real panel and feeding its width back into this file — flagged
 * here, not attempted, since it is a cross-component change this task's file ownership does not
 * cover.
 */
export function combatHandMaxFanWidthPx(viewportWidth: number): number {
  const widthBudget = viewportWidth * COMBAT_HAND_MAX_WIDTH_VW_FRACTION
  const centerClearBudget =
    (viewportWidth - COMBAT_COMMANDS_CENTER_RESERVE_PX) / 2 -
    COMBAT_HANDS_EDGE_PADDING_PX -
    COMBAT_HAND_CARD_WIDTH_PX -
    COMBAT_HANDS_CENTER_CLEARANCE_MARGIN_PX
  return Math.max(Math.min(widthBudget, centerClearBudget), 0)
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
  /** Smaller than `restOverlap` by construction (`handHoverStep`'s documented invariant) — kept at
   *  the seeded value; combat cards do not need to spread much further on hover, they are already
   *  legible at rest. */
  hoverOverlap: 0.2,
  /** Bumped from the seeded 8 to 10 — the Figma's fan reads as more pronouncedly tilted than the
   *  bottom bar's subtle 6deg fold (outer cards visibly angled, not just a thin rotated sliver); 10
   *  reads closer to that without tipping into the old wide MTG-Arena fan `handLayout.ts`'s own
   *  header comment says this machinery deliberately left behind. */
  maxRotateDeg: 10,
}

/**
 * The individual per-card vertical rise on hover, px — mirrored (not imported) into
 * `CombatHands.css`'s `.hud-combat-hands__card:hover` rule, the same "hand-copied literal with a
 * pointer back here" discipline `COMBAT_HANDS_EDGE_PADDING_PX` above already uses for a value this
 * file doesn't own the stylesheet closely enough to import out of.
 *
 * [Live feedback, this task] Before this change there was NO vertical hover lift on a combat hand
 * card at all — `handLayout.ts` is horizontal-only by design (its own header: no
 * `translateYRest`/protrusion/arc-droop, and `focusedCardLift`/`handHoverLift` were retired along
 * with the old centered full-reveal fan), and unlike the bottom bar's hand (`bottomOverflow.ts`'s
 * `hiddenPx`), this hand was never overflowed off an edge to begin with — band 5 has a full 15vh to
 * itself and every card already sits fully visible at rest (`CombatHands.css`'s own header). So a
 * hovered card in this hand did not rise in place at all; the only existing "hover" feedback was
 * `Card.tsx`'s own delayed portal-enlarge, a separate overlay positioned elsewhere on screen
 * (`enlargeAnchor`/`cardEnlargeAnchor.ts`, not this task's to touch), not an in-fan lift. The live
 * feedback this task answers — *"bring it up a bit higher"* — is about exactly that missing in-fan
 * lift, so this is a new, modest, purely-visual `translateY` applied only to whichever card is
 * currently under the pointer. Before → after: 0px (no lift at all) → 24px.
 *
 * 24px — roughly an eighth of a resting card's own height (`handCardHeight(COMBAT_HAND_CONFIG)` ≈
 * 185px at the shipped `cardWidth: 120`), enough to read as a deliberate lift against the
 * neighbouring cards (which do not move) without needing any clamp: at the 1280×720 reference frame
 * the lifted card's top edge lands at `720 - 185 - 24 = 511px`, hundreds of pixels short of band 3's
 * own content above it — `CombatHands.css`'s header already documents the card rising into band 4 at
 * rest, unclamped, on the very same `overflow: visible` budget this reuses — nowhere near "flying
 * off the top of its band." A flat, viewport-independent literal, NOT run through `calc(N *
 * var(--ui-scale))`: the combat hand's own geometry never has been (`COMBAT_HAND_CARD_WIDTH_PX`/
 * `COMBAT_HANDS_EDGE_PADDING_PX`/`COMBAT_HANDS_CENTER_CLEARANCE_MARGIN_PX` above are all the same
 * flat-literal shape) — this surface is sized directly off the Figma reference frame, not
 * vw/`--ui-scale`-scaled the way the bottom bar's hand is (`CombatHands.tsx`'s own header). `--ui-
 * scale` is exactly 1 at the 1280×720 desktop reference regardless, so desktop identity
 * (`scaledPx(N,1)===N`) holds trivially here — there is no scale conversion being bypassed.
 */
export const COMBAT_HAND_HOVER_LIFT_PX = 24

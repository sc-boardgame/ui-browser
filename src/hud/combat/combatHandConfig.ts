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
 * of this file) and the OLD centre reserve constant (see {@link COMBAT_COMMANDS_RESERVE_PX}'s own
 * CORRECTION history below — it has now been through TWO rounds of live feedback and is back to
 * being a centre reserve, this time honestly bounded).
 *
 * ## `--ui-scale`: still deliberately NOT applied
 *
 * Re-examined by the unification rather than inherited, and re-examined again by this round's card-
 * size retune (see {@link COMBAT_HAND_CARD_WIDTH_PX}). `hud/bottom/CardHand.tsx` derives its card
 * width from `bottomCardSizes.ts` (viewport- and `--ui-scale`-derived); this hand keeps flat px
 * authored against the Figma frame, for three reasons. (1) Nothing else in the combat shell scales:
 * the five band heights are `vh`/`clamp()` with no `var(--ui-scale)` term (`combatLayout.ts`, whose
 * own header records that decision and why it is BLOCKED from changing — `combatSceneLayout.ts`'s
 * camera fit is solved against band 4's top edge, hazard H7). A hand that scaled inside bands that
 * do not would be worse than either extreme. (2) It buys nothing on desktop: `--ui-scale` is
 * exactly 1 at the 1280×720 reference, so `scaledPx(N, 1) === N` makes every number here identical.
 * (3) It does not fix the phone either: at 852×393 the scale is 0.546 (not 0.5), which would put a
 * card sized off `--ui-scale` at an odd, non-round pixel width anyway. The fit on a short viewport is
 * the overflow tier's job now, not the scale's.
 */
import { COMBAT_HAND_OVERFLOW, visiblePx } from '../common/bottomOverflow'
import { DEFAULT_HAND_CONFIG, handContainerWidth, handHoverStep, handRestStep } from '../common/handLayout'
import type { OverflowSpec } from '../common/bottomOverflow'
import type { HandLayoutConfig } from '../common/handLayout'
import { isPhoneSizedViewport } from '../common/phoneViewport'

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
 * > **CORRECTION (this task) — the panel is centred again, and this reserve is a CENTRE reserve
 * > once more.** The combat-hand unification task moved `.hud-combat__commands` to the bottom-RIGHT
 * > corner and renamed this constant's role from "a zone at the centre both fans avoid" to "the
 * > panel's own right-edge footprint". That move is now reverted: the maintainer's verbatim
 * > correction — *"why did the buttonarea move to the bottom right? It should still be centered
 * > between the 2 card hands"* — makes clear the earlier read (*"placed lower, at the bottom right
 * > above the screen end"*) meant LOWER, i.e. a vertical move only, never a move to the corner.
 * > `.hud-combat__commands` is `left: 50%; transform: translateX(-50%)` again (`CombatCommands.css`),
 * > sitting low (`bottom: 12px`, just above the viewport's own bottom edge) rather than at
 * > `bottom: var(--combat-hands-h)` (the pre-unification position, which floated the panel in the
 * > middle of the screen over bands 3/4 — too high, which is what "lower" was actually asking to
 * > fix). So this constant is a centre reserve again, and {@link combatHandMaxFanWidthPx}'s second
 * > budget term is `centerClearBudget` again, not `sideBySideBudget`.
 * >
 * > **What did NOT revert: the reserve is still a real bound, not a heuristic ceiling.** The
 * > combat-hand unification round's whole point in touching this constant was closing the old
 * > flagged gap — *"an arbitrarily long status sentence could still in principle out-grow the
 * > reserve"* — and that fix (`CombatCommands.css`'s `max-width: min(60vw, 360px)` with
 * > `box-sizing: border-box`, plus the status line's own `overflow: hidden; text-overflow: ellipsis`)
 * > has nothing to do with WHERE the panel sits. 360 is still the panel's true maximum outer width at
 * > any viewport, so this reserve is provable regardless of which edge (or centre) the panel is
 * > pinned to. `combatHandConfig.test.ts` still asserts the CSS carries that cap.
 */
export const COMBAT_COMMANDS_RESERVE_PX = 360

/**
 * The margin kept between a cluster's own edge and the commands panel's reserve zone (in whichever
 * layout that reserve currently describes — see {@link COMBAT_COMMANDS_RESERVE_PX}'s own history),
 * so two boxes never land flush on the same pixel.
 */
const COMBAT_HANDS_CLEARANCE_MARGIN_PX = 12

/**
 * The fixed inset between the viewport's edge and either hand cluster's own box — SYMMETRIC again
 * (this task): with `.hud-combat__commands` back at the centre, there is no longer a reason for the
 * right side to carry a different inset than the left. Exported because `CombatHands.tsx` applies it
 * inline on both sides (hazard H1: the sizes live in TS and are consumed by TS — `CombatHands.css`
 * declares no horizontal padding for this file to mirror) and `CombatHands.test.tsx` measures cluster
 * reach with it.
 *
 * > **CORRECTION (this task) — `combatHandsRightInsetPx()` is deleted, not merely re-pointed.** The
 * > combat-hand unification round added a wider RIGHT-only inset (`COMBAT_HANDS_EDGE_PADDING_PX +
 * > COMBAT_COMMANDS_RESERVE_PX + a 12px gap`) so the viewer's fan would sit beside the panel that had
 * > moved into its corner. That asymmetry's entire reason is gone now that the panel sits at the
 * > centre, equidistant from both fans — a bespoke right-side function that now computes the exact
 * > same number as this plain constant would be a second name for one value, which is worse than no
 * > function at all. `CombatHands.tsx` applies this one constant as both `paddingLeft` and
 * > `paddingRight`.
 */
export const COMBAT_HANDS_EDGE_PADDING_PX = 24

/** Mirrors `COMBAT_HAND_CONFIG.cardWidth` below, pulled out to its own constant: the object literal
 *  builds `maxFanWidthPx` by calling `combatHandMaxFanWidthPx`, which (below) needs this value
 *  BEFORE `COMBAT_HAND_CONFIG` exists — reading `COMBAT_HAND_CONFIG.cardWidth` from inside that
 *  function would be a circular read (a TDZ crash), not a cyclic-but-safe one.
 *
 *  [Live feedback, this task — *"make the card hands in the combat ui smaller (more close to the
 *  normal ui)"*] 120 -> 105. `hud/bottom/CardHand.tsx`'s own hand card is
 *  `handCardWidthPx(1280, 720, 1)` = 100.8px (`bottomCardSizes.ts`) — this hand is brought MUCH
 *  closer to that than the old 120px was (a 37.5% gap closed to a 4% one), without matching it
 *  exactly: this hand still sits in a dedicated 15vh band and is doc-05's stated PRIMARY interactive
 *  instrument of the combat screen (unlike the bottom bar's compact, tap-to-reveal sliver), and it is
 *  a drag source here, which the bottom hand mostly is not. `combatHandConfig.ts`'s header,
 *  "`--ui-scale`: still deliberately NOT applied", is unchanged by this retune — 105 is still a flat
 *  px authored against the Figma frame, just a smaller one. */
const COMBAT_HAND_CARD_WIDTH_PX = 105

/**
 * The largest fan span at which the OPPONENT's cluster (inset {@link COMBAT_HANDS_EDGE_PADDING_PX}
 * from the left edge) and the VIEWER's cluster (the same inset from the right edge, symmetric again
 * this task) still do not reach into the commands panel's own centred reserve zone, with
 * {@link COMBAT_HANDS_CLEARANCE_MARGIN_PX} to spare on each side. Both clusters are
 * `handContainerWidth`-wide, i.e. `fanSpan + cardWidth`, and the reserve zone spans
 * `COMBAT_COMMANDS_RESERVE_PX` centred on the viewport, so for either cluster:
 *
 * ```
 * edgePadding + W + margin  <=  (viewportWidth - reserve) / 2
 * W = fanSpan + cardWidth
 * ```
 *
 * — solved for `fanSpan` below. Read alongside {@link combatHandMaxFanWidthPx}'s own doc comment,
 * which is where this is actually used (kept as its own named function so the "why" and the formula
 * live next to each other, the same split `combatHandMaxFanWidthPx`'s own history already used for
 * `sideBySideBudget`).
 *
 * > **[Live feedback, this task — *"It can get much closer to the middle so fan out to the left
 * > should be possible much more"*] `reservePx` is now a PARAMETER, and this function has a second
 * > caller.** The formula is unchanged; what changed is that it is no longer only the REST budget's
 * > second term. {@link combatHandHoverMaxFanSpanPx} is the same question asked of the HOVERED fan
 * > (which, since this round, pins its outer edge and expands only inward — so the screen edge
 * > cannot bind it and this centre-clear term is the *only* obstacle left), and a hovered fan on a
 * > phone clears the narrower {@link COMBAT_COMMANDS_PHONE_RESERVE_PX} rather than the desktop 360.
 * > One formula, two reserves, two callers — instead of the previous round's separate,
 * > symmetric-fan `combatHoverMaxHalfSpanPx`, which is deleted (see that deletion note below).
 */
function combatCentreClearBudget(viewportWidth: number, reservePx: number): number {
  return (
    (viewportWidth - reservePx) / 2 -
    COMBAT_HANDS_EDGE_PADDING_PX -
    COMBAT_HANDS_CLEARANCE_MARGIN_PX -
    COMBAT_HAND_CARD_WIDTH_PX
  )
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
 *     should not get larger than a fixed value"*, unchanged since the unification.
 *  2. {@link combatCentreClearBudget} — the largest fan span at which neither cluster reaches into
 *     the commands panel's own centred reserve zone.
 *
 * > **CORRECTION (this task) — `centerClearBudget` is back, `sideBySideBudget` is gone.** The
 * > combat-hand unification round replaced a `centerClearBudget` term with `sideBySideBudget` on the
 * > premise that `.hud-combat__commands` had moved to the bottom-right corner. That premise is void
 * > (see {@link COMBAT_COMMANDS_RESERVE_PX}'s own CORRECTION) — the panel is central again, so this
 * > function goes back to reserving a zone at the viewport's centre rather than at its right edge.
 * > This is a genuine, re-derived formula against the CURRENT layout, not a mechanical revert: the
 * > insets on both sides are symmetric now (`COMBAT_HANDS_EDGE_PADDING_PX` alone, no
 * > `combatHandsRightInsetPx`), and {@link COMBAT_HAND_CARD_WIDTH_PX} itself changed (120 -> 105) in
 * > the same task, so none of the OLD `centerClearBudget`'s numeric outputs are expected to reappear
 * > — only its shape (a centred reserve, not a right-edge one) does.
 *
 * `CombatHands.test.tsx` proves the geometric contract — neither cluster reaches into the commands
 * panel's centred reserve zone — for a spread of viewport widths and hand counts, using this function
 * and `handContainerWidth` directly, the SAME arithmetic the component runs.
 */
export function combatHandMaxFanWidthPx(viewportWidth: number): number {
  const widthBudget = viewportWidth * COMBAT_HAND_MAX_WIDTH_VW_FRACTION
  const centerClearBudget = combatCentreClearBudget(viewportWidth, COMBAT_COMMANDS_RESERVE_PX)
  return Math.max(Math.min(widthBudget, centerClearBudget), 0)
}

export const COMBAT_HAND_CONFIG: HandLayoutConfig = {
  // Spread first, even though every field below is overridden — `HandLayoutConfig` has exactly
  // these five fields today, so this is a no-op in practice, but it keeps this object's SHAPE
  // pinned to whatever `DEFAULT_HAND_CONFIG` declares rather than to a hand-copied field list: a
  // future sixth field added to `HandLayoutConfig`/`DEFAULT_HAND_CONFIG` shows up here automatically
  // instead of silently defaulting to `undefined`.
  ...DEFAULT_HAND_CONFIG,
  /** See {@link COMBAT_HAND_CARD_WIDTH_PX}'s own doc comment — the live-feedback retune this task
   *  makes, 120 -> 105, bringing this hand's card width much closer to the bottom-HUD hand's
   *  `handCardWidthPx(1280, 720, 1)` ≈ 100.8px, while staying on this file's own fixed Figma frame
   *  rather than `--ui-scale` (see this file's header). At 105px wide a card's derived HEIGHT
   *  (`cardWidth * CARD_ASPECT`, aspect ≈1.543) is ≈162px — smaller than band 5's own measured Figma
   *  height of ≈156px would suggest is "necessary" to overshoot by, but still taller than the 15vh
   *  band at every reference viewport, so the fan still rises a little into band 4 at rest exactly as
   *  the Figma draws it (see {@link combatHandMaxFanWidthPx} and `CombatHands.css`'s own header for
   *  the new, much smaller intrusion figure this produces). */
  cardWidth: COMBAT_HAND_CARD_WIDTH_PX,
  /** `combatHandMaxFanWidthPx(1280)` — self-consistent with the live-width derivation above, the
   *  same discipline `DEFAULT_HAND_CONFIG`'s own comment describes for its 8vw value. The component
   *  always overrides this with the real viewport width, the same way `CardHand.tsx`'s
   *  `useHandConfig` does for the bottom bar. */
  maxFanWidthPx: combatHandMaxFanWidthPx(1280),
  /**
   * [Live feedback, this task — *"the (own) card hand needs to be able to fan out more (cards
   * overlap too much)"*] Lowered from 0.6 back to 0.35.
   *
   * ⚠ This is NOT a contradiction of the earlier live-feedback round that raised this from 0.35 to
   * 0.6 (*"especially when there are many combat cards on a hand, the hand gets too long
   * (horizontally) in non-expanded state; make sure cards overlap more … the hand should not get
   * larger than a fixed value"*). Read together with the same task's card-width retune
   * ({@link COMBAT_HAND_CARD_WIDTH_PX}, 120 -> 105) and the pre-existing `maxFanWidthPx` cap, the two
   * asks resolve to: SMALLER cards spread FURTHER apart, not bigger cards crammed together. The
   * length ceiling the earlier round protected was never actually owned by `restOverlap` — it is
   * `handRestStep`'s `min(overlapStep, maxFanWidthPx / (count - 1))` construction (`handLayout.ts`,
   * untouched), which guarantees the fan can never exceed `maxFanWidthPx + cardWidth` for ANY
   * `restOverlap` value, at any card count. Lowering `restOverlap` back to 0.35 while the smaller
   * card width also shrinks the eventual cap (`combatHandConfig.test.ts`'s own new suite: the cap at
   * 1280px moves 387px <- 402px, i.e. it gets TIGHTER, not looser) is what makes "more spread" and
   * "still bounded" simultaneously true — the same non-contradiction `handRestStep`'s own doc comment
   * has always described, just landed at the opposite end of the dial this time.
   *
   * The concrete fix: at `cardWidth: 120, restOverlap: 0.6`, each card exposed a `120 * (1 - 0.6) =
   * 48px` strip of its own face at rest (40% of the card). At `cardWidth: 105, restOverlap: 0.35`,
   * each card exposes `105 * (1 - 0.35) = 68.25px` (65% of the card) — a materially wider strip, on a
   * SMALLER card, which is the direct fix for "cards overlap too much." `combatHandConfig.test.ts`'s
   * "restOverlap 0.6 -> 0.35" suite pins this exposed-strip growth and the still-bounded total width
   * numerically, and proves the pre-change (0.6, 120px) config fails the tighter exposed-strip bound
   * the new config satisfies.
   */
  restOverlap: 0.35,
  /**
   * Smaller than `restOverlap` by construction (`handHoverStep`'s documented invariant) — kept at
   * the seeded value; still `< 0.35` after this task's retune, so the invariant holds unchanged.
   *
   * > **CORRECTION (live feedback, this task — *"when hovering (clicking on mobile) the cards don't
   * > fan out they just move up a little - they need to fan out as much as possible"*): the combat
   * > hand DOES now call `handHoverStep`.** The paragraph that used to be here (*"the combat hand
   * > never calls `handHoverStep`"*) was true when it was written — `COMBAT_HAND_CARD_WIDTH_PX` was
   * > 120 and `restOverlap` was 0.6, and at those numbers each fan really did have nowhere to grow
   * > (04 §4.1's "there is no free margin either side of a combat fan"). Both premises changed since:
   * > `cardWidth` dropped to 105 and `restOverlap` to 0.35 (this file's own live-feedback retune,
   * > above), and separately `.hud-combat__commands` went back to being CENTRED with a real, bounded
   * > `max-width` (`COMBAT_COMMANDS_RESERVE_PX`'s own CORRECTION) — so there genuinely is measurable
   * > slack between the resting fan's own edge and both obstacles (the screen edge, the commands
   * > reserve) at most viewports and counts now. `CombatHands.tsx`'s `CombatViewerHand` calls
   * > `handHoverStep` directly (never re-implements it — hazard "use the shared function, don't write
   * > a parallel one"), but — unlike `hud/bottom/CardHand.tsx` — does not use its RAW output
   * > unclamped: `handHoverStep` is deliberately not budget-capped (its own doc comment: *"hover is
   * > allowed to extend a little past the rest budget"*), which is right for the bottom hand (free
   * > space to spread into) and wrong here (a hard obstacle — the commands reserve — sits in the
   * > middle, and the OTHER fan is on the other side of it). {@link combatHandHoverStep} below is the
   * > cap: it takes `handHoverStep`'s raw answer and clamps it down to whatever
   * > {@link combatHandHoverMaxFanSpanPx} proves is safe at the current viewport, so "fan out as
   * > much as possible" reads as "as much as possible without crossing the reserve," not literally
   * > unbounded. See that function's own doc comment for the derivation.
   * >
   * > **[Live feedback, follow-up round — *"still no fan out … it can get much closer to the
   * > middle"*] The cap above is the SECOND one; the first was the wrong shape.** The paragraph
   * > above described a cap on a fan that still spread symmetrically about its own box centre, so
   * > it had to respect the screen edge only 24px away and never spent the room toward the middle.
   * > The fan now pins its outer edge and expands inward ({@link combatHandHoverShiftPx}); the
   * > screen edge is therefore no longer an obstacle at all, and the reserve is the only bound
   * > left. See the deletion note where `combatHoverMaxHalfSpanPx` used to be.
   */
  hoverOverlap: 0.2,
  /** Bumped from the seeded 8 to 10 — the Figma's fan reads as more pronouncedly tilted than the
   *  bottom bar's subtle 6deg fold (outer cards visibly angled, not just a thin rotated sliver); 10
   *  reads closer to that without tipping into the old wide MTG-Arena fan `handLayout.ts`'s own
   *  header comment says this machinery deliberately left behind. */
  maxRotateDeg: 10,
}

/**
 * The commands panel's own worst-case OUTER width on a PHONE-sized viewport
 * (`isPhoneSizedViewport`, `phoneViewport.ts`) — `CombatCommands.css`'s phone override,
 * `max-width: min(40vw, 170px)`, mirrored the same way {@link COMBAT_COMMANDS_RESERVE_PX} mirrors
 * the desktop `min(60vw, 360px)`: the flat px term alone, since `min(40vw, N) <= N` at every width,
 * so 170 is the panel's true phone-sized maximum regardless of exactly how narrow the phone is.
 *
 * Used ONLY by the combat hand's HOVER cap ({@link combatHandHoverStep}) — the REST budget
 * (`combatHandMaxFanWidthPx`) is UNCHANGED by this task and keeps reserving the full desktop 360 at
 * every viewport, phone included, exactly as it already did (`combatHandConfig.test.ts`'s own "393px
 * … collapses to 0" case is untouched, byte for byte). [Live feedback, this task — *"the buttonarea
 * needs to be much smaller (horizontally)" on mobile] is what makes it worth a separate, SMALLER
 * number for the hover cap specifically: a phone's hovered fan has real extra room the desktop
 * `COMBAT_COMMANDS_RESERVE_PX` would wrongly deny it, because the panel it is clearing is narrower
 * there. `combatHandConfig.test.ts` proves this numerically — the SAME cluster/count/width, computed
 * once against each reserve, gives strictly more hover spread with the phone number.
 */
export const COMBAT_COMMANDS_PHONE_RESERVE_PX = 170

/**
 * The commands-panel reserve {@link combatHandHoverStep} clears against, at the given viewport — the
 * phone-sized figure on a phone (`isPhoneSizedViewport`, hazard H6's one licensed width/height gate,
 * width OR height, verbatim `PHONE_MEDIA_QUERY`'s own pair of thresholds — a landscape phone like
 * 852×393 matches on HEIGHT alone, not width, and must still get the phone number), the desktop
 * figure everywhere else.
 */
function combatHoverCommandsReservePx(viewportWidthPx: number, viewportHeightPx: number): number {
  return isPhoneSizedViewport(viewportWidthPx, viewportHeightPx)
    ? COMBAT_COMMANDS_PHONE_RESERVE_PX
    : COMBAT_COMMANDS_RESERVE_PX
}

/**
 * ⚠⚠ `combatHoverMaxHalfSpanPx` was HERE, and is DELETED. It is the bug the user reported twice.
 *
 * It asked "how far may EITHER side of the hovered fan spread past the cluster box's own centre",
 * and answered `min(roomTowardScreenEdge, roomTowardReserve) - margin` — because it assumed the fan
 * grows SYMMETRICALLY about that fixed centre, which is what `computeHandLayout` alone does.
 * `roomTowardScreenEdge` is `COMBAT_HANDS_EDGE_PADDING_PX + restWidth / 2`, and that 24px inset made
 * it the smaller term at essentially every viewport and count — so the generous room toward the
 * middle of the screen was measured, found to be larger, and then thrown away. Its own shipped
 * numbers say so: at 1280×720 the hovered fan came out 24px wider than the resting one at 5 cards
 * AND at 10 cards, i.e. the ceiling did not move with the room at all. The maintainer, verbatim:
 * *"still no fan out. It seems like the combat hand is blocked in width. It can get much closer to
 * the middle so fan out to the left should be possible much more."*
 *
 * The fix is not a looser clamp, it is a different SHAPE, and `hud/bottom/CardHand.tsx` had already
 * solved exactly this: {@link combatHandHoverShiftPx} pins the fan's OUTER (screen-edge) edge to the
 * resting footprint's outer edge and sends the whole expansion INWARD, the way
 * `handLayout.ts`'s `handHoverShiftPx` pins the bottom hand's right edge against
 * `<DrawDiscardPiles>` and expands leftward into the map. Once the outer edge cannot move, the
 * screen edge stops being a constraint at all and only ONE obstacle is left — the commands panel's
 * centred reserve — which is precisely what {@link combatCentreClearBudget} already computes.
 *
 * Nothing is "blocked in width" in CSS, incidentally, and that was checked rather than assumed:
 * `.hud-combat-hands`, `.hud-combat-hands__cluster` and `.hud-combat-hands__card` are all
 * `overflow: visible`, the clusters are `flex-shrink: 0`, and the only clipping ancestor
 * (`.hud-combat-modal .hud-modal__content`, `overflow: hidden`) clips at the VIEWPORT's own edges,
 * which is the intended bottom overflow and nowhere near the inward direction. The symmetric clamp
 * was the whole story.
 */

/**
 * PURE. The widest FAN SPAN (px, centre of the first card to centre of the last — the same quantity
 * `HandLayoutConfig.maxFanWidthPx` names, so the two budgets are directly comparable) a HOVERED
 * cluster may reach, given that its outer edge is pinned and the whole expansion goes inward.
 *
 * With the outer edge pinned at `COMBAT_HANDS_EDGE_PADDING_PX` from its own screen edge, the fan's
 * total on-screen width is `span + cardWidth` measured INWARD from that inset — so the only question
 * left is how far inward it may reach before the commands panel's centred reserve, and that is
 * exactly {@link combatCentreClearBudget}'s formula, evaluated against
 * {@link combatHoverCommandsReservePx} (the narrower phone panel on a phone, hazard H6). The three
 * obstacles the ask names resolve as:
 *
 *  - **the centre reserve** — the binding one, everywhere. This function IS that bound.
 *  - **the cluster's own screen edge** — cannot bind any more: the pinned outer edge sits at a fixed
 *    `COMBAT_HANDS_EDGE_PADDING_PX` inset in every state, hovered or not.
 *  - **the other fan** — cannot bind either, and does not need its own term: both clusters stop
 *    `COMBAT_HANDS_CLEARANCE_MARGIN_PX` short of a reserve zone that is `reserve` px wide, so the
 *    gap between them is never less than that zone. (The opponent's fan never hovers at all, so its
 *    own reach is the strictly smaller REST one.) `CombatHands.test.tsx` asserts the collision
 *    bound directly rather than trusting this paragraph.
 *
 * `Math.max(…, 0)` for the same reason `combatHandMaxFanWidthPx` has one: a viewport too narrow to
 * fit a single card beside the reserve (393px portrait) must degrade to "no spread at all", never a
 * negative span.
 */
export function combatHandHoverMaxFanSpanPx(
  viewportWidthPx: number,
  viewportHeightPx: number,
): number {
  const reserve = combatHoverCommandsReservePx(viewportWidthPx, viewportHeightPx)
  return Math.max(combatCentreClearBudget(viewportWidthPx, reserve), 0)
}

/**
 * The step (px between card centres) the combat hand's HOVERED viewer fan actually renders at —
 * `handHoverStep`'s raw answer (`hud/common/handLayout.ts`, called verbatim, never re-implemented),
 * clamped down to whatever {@link combatHandHoverMaxFanSpanPx} proves is safe at this viewport, and
 * never allowed BELOW the resting step.
 *
 * That floor is provably free rather than a papered-over inconsistency: the REST budget is
 * `min(vwFraction, combatCentreClearBudget(w, 360))` and this cap is
 * `combatCentreClearBudget(w, reserve ≤ 360)` — the same formula with a reserve that is equal or
 * smaller — so the cap is always `>=` the rest budget, and therefore `capStep >= restStep`, at every
 * viewport and count.
 *
 * `count <= 1` short-circuits to 0, matching `handRestStep`/`handHoverStep`'s own convention (a
 * single card has no "between cards" step to speak of).
 *
 * `CombatHands.tsx`'s `CombatViewerHand` calls this instead of `handHoverStep` directly whenever the
 * fan is in a hover tier (`clusterHover` or `cardHover` — both, uniformly, the same shape
 * `hud/bottom/CardHand.tsx`'s own `step = hovered !== null ? hoverStep : restStep` already uses: only
 * the VERTICAL {@link COMBAT_HAND_OVERFLOW} term further distinguishes the two tiers), paired with
 * {@link combatHandHoverShiftPx} — the step alone would spread the extra width evenly to both sides,
 * which is the shape the deleted `combatHoverMaxHalfSpanPx` had to defend against. The opponent's
 * mirrored fan never calls either — it never leaves the `'rest'` tier (this file's own header, "the
 * opponent fan is display-only, and that is the point").
 */
export function combatHandHoverStep(
  count: number,
  viewportWidthPx: number,
  viewportHeightPx: number,
  cfg: HandLayoutConfig,
): number {
  if (count <= 1) return 0
  const rawHoverStep = handHoverStep(count, cfg)
  const restStep = handRestStep(count, cfg)
  const capStep = combatHandHoverMaxFanSpanPx(viewportWidthPx, viewportHeightPx) / (count - 1)
  return Math.max(restStep, Math.min(rawHoverStep, capStep))
}

/**
 * PURE. The signed X offset (px) `CombatHands.tsx` adds to EVERY card's `translateX` while the
 * viewer's fan is hovered — **negative, i.e. leftward/inward for the viewer's right-hand cluster**
 * (the opponent's mirrored cluster negates it along with every other horizontal term, so "inward"
 * means rightward there; it never hovers, so in practice it is only ever 0).
 *
 * This is `handLayout.ts`'s {@link handHoverShiftPx} idiom, transplanted rather than reinvented:
 * `computeHandLayout` spreads symmetrically about the cluster box's centre, which is right for a fan
 * that owns space on both sides; a combat fan does not — it has the screen edge
 * `COMBAT_HANDS_EDGE_PADDING_PX` away on one side and the whole middle of the screen on the other.
 * Shifting the entire hovered fan by half the difference between its own span and the resting
 * footprint puts its OUTER edge back exactly where the resting fan's outer edge was, and sends the
 * whole expansion inward: *"It can get much closer to the middle so fan out to the left should be
 * possible much more."*
 *
 * The pinning is exact, not approximate — `hoverSpan / 2 + shift === restWidth / 2` by construction
 * — and deliberately un-rounded: `computeHandLayout` already emits fractional `translateX`, and a
 * rounded shift would leave the outer edge up to half a pixel outside the footprint it is supposed
 * to pin (the reason `handHoverRightReservePx` exists at all for the bottom hand, which reserves
 * that slack as a real margin because a sibling sits in it). Nothing sits in this one's slack: the
 * outer side is the screen edge, 24px away.
 *
 * `Math.min(0, …)` because the shift must never push the fan OUTWARD. It can only go positive by
 * `handContainerWidth`'s own `Math.round` (up to half a pixel), never by a real hover spread, since
 * `combatHandHoverStep >= handRestStep` always.
 */
export function combatHandHoverShiftPx(
  count: number,
  viewportWidthPx: number,
  viewportHeightPx: number,
  cfg: HandLayoutConfig,
): number {
  if (count <= 1) return 0
  const hoverStep = combatHandHoverStep(count, viewportWidthPx, viewportHeightPx, cfg)
  const hoverWidth = (count - 1) * hoverStep + cfg.cardWidth
  const shift = (handContainerWidth(count, cfg) - hoverWidth) / 2
  // `< 0 ? … : 0` rather than `Math.min(0, …)`: the latter yields `-0` for a zero shift, which is a
  // different value to `Object.is` (and to a strict test) while being invisible in a px string.
  return shift < 0 ? shift : 0
}

/**
 * ⭐⭐ PURE. **How far a finger must rise before a press on a hand card becomes a DRAG** — the
 * discrimination rule between the two touch gestures that now share one continuous press during
 * card placement (live mobile report: *"the „swiping" over the card hand for quickly switching the
 * cards in the prominent view does not work (as it collides with the drag and drop). The drag and
 * drop should only start after moving the thumb upwards away from the card hand"*).
 *
 * `CombatHands.tsx`'s header carries the whole state machine; this function owns only the NUMBER,
 * and the reason it is a number rather than an angle or a rectangle.
 *
 * ## It is a band exit, expressed as a relative displacement
 *
 * "Upwards away from the card hand" is most honestly stated geometrically — *the finger has left
 * the hand's band* — and the band's height is known exactly:
 * `visiblePx(cardHeightPx, COMBAT_HAND_OVERFLOW, 'rest')` is the resting fan's on-screen strip
 * (117px at the shipped 105 × 162 combat card), which is also the viewer cluster's own declared box
 * height in `CombatHands.tsx`. A press lands somewhere INSIDE that strip, uniformly-ish; the
 * expected distance from an arbitrary point in it to its top edge is half its height. So: **half
 * the resting band, measured upward from the press origin.**
 *
 * ## Why relative-to-the-press and not an absolute `rect.top` test
 *
 * The previous round rejected geometric tests for two stated reasons, and stating the rule this way
 * answers both rather than ignoring them:
 *
 *  1. *"it depends on layout this component would have to measure every move"* — it does not. This
 *     is arithmetic on the press origin, which is already tracked. **Zero** `getBoundingClientRect`
 *     calls per `pointermove`.
 *  2. *"the box is not even a stable target — a tap-lifted fan is wider than a resting one"* — and
 *     TALLER: a tap-lifted card floats above the cluster box entirely (`COMBAT_HAND_OVERFLOW`'s
 *     `clusterHover` is 0.88 against `rest`'s 0.72), so a finger pressing a lifted card can already
 *     be ABOVE `rect.top` and an absolute band-exit test would fire a drag on the first pixel of
 *     movement. A displacement from the press origin has no such failure mode: wherever the band is
 *     and however tall it currently is, the finger still has to travel this far, upward, from where
 *     it actually pressed.
 *
 * ## Why it is a signed vertical distance and NOT an axis test (`|dy| > |dx|`)
 *
 * A drag aimed at a skirmish slot up and to the LEFT has a horizontal component as large as its
 * vertical one — `|dy| > |dx|` would refuse to start it, which is the plain "grab a card and place
 * it" gesture failing. So horizontal displacement is not in the test at all: only *how far up*. A
 * scrub, conversely, is a slide ALONG a 117px-tall band and does not need to leave it; a thumb
 * arcing across the fan drifts tens of pixels vertically, comfortably under this bound, and the
 * moment it does exceed it, it has genuinely left the hand and "drag" is the right reading.
 *
 * ## Ordering against the repo's ONE click-vs-drag boundary
 *
 * This is deliberately much LARGER than `CLICK_TRAVEL_THRESHOLD_PX` (5px) and does not replace it —
 * they are ordered, not competing. 5px still ends the hold and the tap (`useLongPressHover` /
 * `useClusterLift`, unchanged, one boundary as before); this second, larger one is the extra
 * evidence the DRAG asks for before taking a finger away from a gesture that is already running.
 * Under 5px, nothing at all happens: a still thumb keeps inspecting.
 */
export function combatHandDragEscapePx(cardHeightPx: number, overflow = COMBAT_HAND_OVERFLOW): number {
  return Math.round(visiblePx(cardHeightPx, overflow, 'rest') / 2)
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
 * idiom guarded against cannot arise here any more; the surviving lift is strictly larger than the
 * old 24px, and, unlike the old one, reachable on touch. `hoverMediaQuery.test.ts`'s row for
 * `.hud-combat-hands__card:hover` goes with it (H7).
 */

/** Phones show less of each resting card: the skirmish board needs that height more, and a tap
 *  lifts the hand anyway. */
const COMBAT_HAND_OVERFLOW_PHONE: OverflowSpec = { ...COMBAT_HAND_OVERFLOW, rest: 0.44 }

export function combatHandOverflow(viewportWidthPx: number, viewportHeightPx: number): OverflowSpec {
  return isPhoneSizedViewport(viewportWidthPx, viewportHeightPx)
    ? COMBAT_HAND_OVERFLOW_PHONE
    : COMBAT_HAND_OVERFLOW
}

/** The widest a resting hand gets, as CSS: the action bar between the two hands keeps clear of it. */
export const COMBAT_HAND_RESERVE_CSS = `calc(${
  COMBAT_HANDS_EDGE_PADDING_PX + COMBAT_HANDS_CLEARANCE_MARGIN_PX + COMBAT_HAND_CARD_WIDTH_PX
}px + max(0px, min(${COMBAT_HAND_MAX_WIDTH_VW_FRACTION * 100}vw, 50vw - ${
  COMBAT_COMMANDS_RESERVE_PX / 2 +
  COMBAT_HANDS_EDGE_PADDING_PX +
  COMBAT_HANDS_CLEARANCE_MARGIN_PX +
  COMBAT_HAND_CARD_WIDTH_PX
}px)))`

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
import { DEFAULT_HAND_CONFIG, handContainerWidth, handHoverStep, handRestStep } from '../common/handLayout'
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
 */
function combatCentreClearBudget(viewportWidth: number): number {
  return (
    (viewportWidth - COMBAT_COMMANDS_RESERVE_PX) / 2 -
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
  const centerClearBudget = combatCentreClearBudget(viewportWidth)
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
   * > {@link combatHoverMaxHalfSpanPx} proves is safe at the current viewport/count, so "fan out as
   * > much as possible" reads as "as much as possible without crossing the reserve or the screen
   * > edge," not literally unbounded. See that function's own doc comment for the derivation.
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
 * PURE. How far, in px, EITHER side of a cluster's HOVERED fan may spread past its resting footprint
 * before it meets an obstacle — the ceiling {@link combatHandHoverStep} clamps `handHoverStep`'s raw
 * output to.
 *
 * ## Why this is a different question from the REST budget's
 *
 * `combatHandMaxFanWidthPx`/`combatCentreClearBudget` answer "how wide may this cluster's own BOX
 * be" — the box `handContainerWidth` sizes the cluster to, which `CombatHands.tsx` renders at
 * `justify-content: space-between`, flush against its own screen edge. The hover fan does NOT grow
 * that box (`handContainerWidth` is REST-only, by contract — `handLayout.ts`'s own doc comment); it
 * only overflows a FIXED-position, fixed-WIDTH box via `overflow: visible`. So the question here is
 * "how far past the box's own (fixed) CENTRE may the fan's edge move," and that centre is not at
 * either obstacle — it is `handContainerWidth / 2` in from the cluster's own screen-edge inset,
 * which puts a different amount of room on each side:
 *
 *  - toward the SCREEN EDGE: `COMBAT_HANDS_EDGE_PADDING_PX` (the box's own inset) plus half the
 *    box's REST width — the distance from the box's centre to the viewport's own edge. This is the
 *    binding constraint for a SMALL hand (a narrow box sits well clear of the reserve, but still
 *    only `COMBAT_HANDS_EDGE_PADDING_PX` short of the true screen edge) and, because the desktop
 *    edge inset (24px) is much smaller than the commands reserve, it stays binding even for a large
 *    hand (a wide box's centre has moved further from the edge, but its own already-wide footprint
 *    ate most of that gain back).
 *  - toward the CENTRE RESERVE: half the viewport, minus half the reserve
 *    ({@link combatHoverCommandsReservePx}), minus that same half-box-width and edge inset — the
 *    distance from the box's centre to the reserve zone's own near edge. This is the binding
 *    constraint for viewports too narrow to give both fans and the reserve room simultaneously.
 *
 * The SMALLER of the two, less {@link COMBAT_HANDS_CLEARANCE_MARGIN_PX} so nothing lands flush on
 * an obstacle's own pixel, is how far EACH side of the (symmetric, `computeHandLayout`-shaped) fan
 * may spread; `Math.max(…, 0)` because a viewport too narrow for either room term to be positive
 * (mirroring `combatHandMaxFanWidthPx`'s own "393px collapses the REST budget to 0" case) must
 * degrade to "no extra spread," never a negative half-span.
 *
 * Deliberately takes `count`/`cfg` (not just `viewportWidthPx`) because the box's own REST width —
 * and therefore its centre's position, and therefore both room terms — depends on how many cards are
 * in the hand, exactly the way `combatCentreClearBudget` already does not (that function bounds the
 * SPAN a box may grow TO; this one measures room around a box whose width is already fixed).
 */
function combatHoverMaxHalfSpanPx(
  viewportWidthPx: number,
  viewportHeightPx: number,
  count: number,
  cfg: HandLayoutConfig,
): number {
  const restWidth = handContainerWidth(count, cfg)
  const reserve = combatHoverCommandsReservePx(viewportWidthPx, viewportHeightPx)
  const outerRoom = COMBAT_HANDS_EDGE_PADDING_PX + restWidth / 2
  const innerRoom = viewportWidthPx / 2 - COMBAT_HANDS_EDGE_PADDING_PX - restWidth / 2 - reserve / 2
  return Math.max(Math.min(outerRoom, innerRoom) - COMBAT_HANDS_CLEARANCE_MARGIN_PX, 0)
}

/**
 * The step (px between card centres) the combat hand's HOVERED viewer fan actually renders at —
 * `handHoverStep`'s raw answer (`hud/common/handLayout.ts`, called verbatim, never re-implemented),
 * clamped down to whatever {@link combatHoverMaxHalfSpanPx} proves is safe at this viewport/count,
 * and never allowed BELOW the resting step (a cap tight enough to bind under the resting step would
 * make "hover" narrower than "rest," which is not a spread at all — the resting fan already proved
 * itself safe against the same two obstacles via `combatHandMaxFanWidthPx`, so the floor is free).
 *
 * `count <= 1` short-circuits to 0, matching `handRestStep`/`handHoverStep`'s own convention (a
 * single card has no "between cards" step to speak of).
 *
 * `CombatHands.tsx`'s `CombatViewerHand` calls this instead of `handHoverStep` directly whenever the
 * fan is in a hover tier (`clusterHover` or `cardHover` — both, uniformly, the same shape
 * `hud/bottom/CardHand.tsx`'s own `step = hovered !== null ? hoverStep : restStep` already uses: only
 * the VERTICAL {@link COMBAT_HAND_OVERFLOW} term further distinguishes the two tiers). The opponent's
 * mirrored fan never calls this at all — it never leaves the `'rest'` tier (this file's own header,
 * "the opponent fan is display-only, and that is the point"), so it has no hover step to compute in
 * the first place; this function exists for the viewer cluster alone.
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
  const maxHalfSpan = combatHoverMaxHalfSpanPx(viewportWidthPx, viewportHeightPx, count, cfg)
  const capStep = Math.max((maxHalfSpan * 2 - cfg.cardWidth) / (count - 1), 0)
  return Math.max(restStep, Math.min(rawHoverStep, capStep))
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

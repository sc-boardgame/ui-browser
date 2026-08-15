/**
 * The shared overflow primitive (Iteration 14, docs
 * `.../iteration14/02-architecture.md` §3). The piles, the hand, the two in-play
 * strips (`EventCardsInPlay` / `TechnologiesInPlay`) and — since the combat-hand
 * unification — the combat viewport's two hand fans are the same mechanism at four
 * settings: a card cluster anchored to the bottom safe-area line, with each card pushed
 * DOWN off the screen by however much of it should be hidden. This module IS that
 * mechanism.
 *
 * ⚠ **The contract is only valid when the card's BOTTOM edge sits on the anchor line.**
 * `translateY(0)` means "fully visible, flush with the bottom edge"; every state is just
 * a smaller number of pixels to hide. A card anchored by its TOP (or centred) inside a
 * `visiblePx`-tall container applies the overflow TWICE, which is exactly the bug that
 * shipped in two of the three original clusters — see `CardHand.css`'s `bottom: 0` rule
 * for the shape every consumer must copy.
 *
 * PURE and DOM-free — no React, no store — so the geometry is testable without jsdom,
 * and the three components share one definition of "2/3 off the bottom" rather than
 * three ad-hoc ones.
 *
 * ```
 *                       ┌──────────┐  ← card top
 *    visible fraction   │          │
 *    of the card        │          │
 * ─────────────────────  ──────────  ← viewport bottom (minus --safe-bottom)
 *    hidden             │          │     translateY = hiddenPx
 *                       └──────────┘  ← card bottom
 * ```
 *
 * One state reaches PAST the top of that picture: the bottom hand's `'cardHover'` tier, which
 * [live feedback] lifts the hovered card a further quarter card height clear of the bottom edge
 * (half a card height as first shipped; a follow-up [live feedback, *"the individual card that's
 * hovered over goes up a bit too much. Half that distance it goes up!"*] halved it again).
 * That is `OverflowSpec.cardHoverLift` + {@link cardLiftPx} — a translation ABOVE the anchor line,
 * deliberately NOT a fourth fraction above 1, so `hiddenPx`/`visiblePx` keep meaning exactly what
 * they say for all four specs. {@link overflowTranslateYPx} is the sum a consumer applies.
 */

/** How much of a card is on screen, per interaction state. 1 = fully visible, 0 = fully
 *  hidden. Monotone by contract: `rest <= clusterHover <= cardHover`. */
export interface OverflowSpec {
  /** Nothing is being interacted with. */
  rest: number
  /** The pointer is anywhere in the cluster's own hit area. */
  clusterHover: number
  /** The pointer is on THIS card. Ignored on touch — 05 §4.2. */
  cardHover: number
  /**
   * OPTIONAL. Extra lift at the `'cardHover'` tier ONLY, as a fraction of the card's height,
   * measured ABOVE the anchor line — i.e. past "fully visible, flush with the bottom edge",
   * which is all the three fractions above can express (they saturate at 1).
   *
   * ⚠ Why this is a separate field and not simply `cardHover: 1.5`
   * [live feedback, *"when hovering over a specific combat card, the card needs to move up
   * HIGHER (1/2 of a card higher!)"*]: the three fractions above are the *visible fraction of
   * the card*, and two invariants are written in that reading —
   * {@link visiblePx} is the term 07-testing.md §3.1's fit invariant is stated in ("every
   * cluster's RESTING VISIBLE height fits inside `--bottom-h`"), and
   * `visiblePx + hiddenPx === cardHeight` holds for every spec and every state
   * (`bottomOverflow.test.ts` asserts it across all four). A fraction above 1 would make
   * `visiblePx` claim a 156px card is 234px visible and break the identity for exactly one
   * spec/state pair. So the lift is modelled as what it physically is — a translation past the
   * anchor line, on top of a fully-visible card — and {@link hiddenPx}/{@link visiblePx} keep
   * their meaning, their numbers and their invariants UNCHANGED for all four specs.
   *
   * Absent (`undefined`) means 0, so every spec that does not declare one — {@link PILE_OVERFLOW}
   * and {@link IN_PLAY_OVERFLOW} — is byte-for-byte unaffected by this field's existence.
   * {@link overflowTranslateYPx} is then literally {@link hiddenPx} for those specs.
   *
   * ⚠ [Live feedback, *"the 'move card 1/4 up when hovering over it on desktop' only applies in
   * normal ui, not in combat ui"*] {@link COMBAT_HAND_OVERFLOW} now declares one too, at the SAME
   * 0.25 ratio. The sentence that used to stand here — "every spec that does not declare one,
   * including `COMBAT_HAND_OVERFLOW`" — recorded a deliberate omission (*"it is another agent's
   * surface, and the ask said on the normal ui"*); the user reports that omission as a GAP, so the
   * two hands agree again. Nothing else moves: the two specs that still declare no lift are still
   * proven numerically identical under `hiddenPx`/`overflowTranslateYPx`
   * (`bottomOverflow.test.ts`'s own suite, now covering `PILE_OVERFLOW`/`IN_PLAY_OVERFLOW`).
   */
  cardHoverLift?: number
}

export type OverflowState = 'rest' | 'clusterHover' | 'cardHover'

/** PURE. Pixels of the card that hang below the viewport's bottom (safe) edge. */
export function hiddenPx(cardHeightPx: number, spec: OverflowSpec, state: OverflowState): number {
  return Math.round(cardHeightPx * (1 - spec[state]))
}

/** PURE. The visible height (px) at a given state — the term 07-testing.md §3.1's
 *  fit invariant ("every cluster's resting visible height fits inside `--bottom-h`")
 *  is written in. */
export function visiblePx(cardHeightPx: number, spec: OverflowSpec, state: OverflowState): number {
  return Math.round(cardHeightPx * spec[state])
}

/**
 * PURE. Pixels the card is lifted ABOVE the anchor line — the {@link OverflowSpec.cardHoverLift}
 * term, which only ever applies at the `'cardHover'` tier and is 0 for every spec that does not
 * declare one. Separate from {@link hiddenPx} because it is a different quantity: `hiddenPx` is
 * how much of the card is BELOW the line, this is how far the whole card floats ABOVE it.
 *
 * Exported in its own right (not just folded into {@link overflowTranslateYPx}) because the
 * consumer needs the number twice: once to move the card, and once to extend the card's HIT AREA
 * back down over the gap the lift opens underneath it — *"the then created space below the card
 * should still count towards it for the hover mechanism"*. `CardHand.tsx` hands exactly this
 * number to `CardHand.css`'s `.hud-hand__card::after`, so the two can never disagree.
 */
export function cardLiftPx(
  cardHeightPx: number,
  spec: OverflowSpec,
  state: OverflowState,
): number {
  if (state !== 'cardHover') return 0
  return Math.round(cardHeightPx * (spec.cardHoverLift ?? 0))
}

/**
 * PURE. The single `translateY` a consumer applies to a bottom-anchored card: `hiddenPx` pushes it
 * DOWN off the screen, `cardLiftPx` pulls it UP past the anchor line. Positive = hidden below the
 * line, negative = floating above it.
 *
 * For every spec with no {@link OverflowSpec.cardHoverLift} this is `hiddenPx` exactly — the
 * property `bottomOverflow.test.ts` asserts spec-by-spec, so the combat hand (and the piles, and
 * both in-play strips) provably cannot be retuned by this function's existence.
 */
export function overflowTranslateYPx(
  cardHeightPx: number,
  spec: OverflowSpec,
  state: OverflowState,
): number {
  return hiddenPx(cardHeightPx, spec, state) - cardLiftPx(cardHeightPx, spec, state)
}

/** Piles — "should not be fully in picture… the pile cards should 'overflow' the screen
 *  on the bottom by ~2/3." Static: a pile has no hover behaviour of its own (its
 *  `<Card>`/`<CardBack>` still enlarges, which is a separate mechanism). All three
 *  states are equal by design, not by omission. */
export const PILE_OVERFLOW: OverflowSpec = { rest: 1 / 3, clusterHover: 1 / 3, cardHover: 1 / 3 }

/** Hand — "by default… you don't see the entire cards" / "almost fully visible… still a
 *  slight overflow out of the screen, 4/5 visible" / "fully visible (no overflow)". The
 *  two upper numbers are quoted from the ask verbatim; `rest` is a CHOICE, not a quote —
 *  see 04 §4.2 for why 0.48 and not, say, 1/3.
 *
 *  ⚠ `clusterHover` (0.8) and `cardHover` (1.0) are the VERBATIM quotes and must not be
 *  re-tuned. `rest` is the only one that is ours, and it moved once already:
 *  [live feedback, *"make the overflow of the hand outside of the screen a bit more"*]
 *  0.55 → 0.48. Just past half the card is now hidden rather than just under it, which
 *  is the smallest change that reads as "more overflow" rather than as rounding. It is
 *  bounded from below by legibility, not by taste: at 1280×720 it still leaves a 74px
 *  visible slice of a 155px card — the title bar and most of the art — against the
 *  19.4px sliver this iteration replaced (04 §1). Do not chase "more overflow" further
 *  without re-reading that section; there is a sliver waiting at the bottom of it.
 *
 *  ⚠ `cardHover: 1.0` is still the verbatim quote, but it is NO LONGER the whole per-card tier:
 *  [live feedback, *"On the desktop (not on mobile), when hovering over a specific combat card,
 *  the card needs to move up HIGHER (1/2 of a card higher!)"*] `cardHoverLift` originally shipped
 *  at 0.5, lifting the fully-visible card a further HALF CARD HEIGHT clear of the bottom edge. The
 *  ask's original *"fully visible (no overflow)"* is therefore SUPERSEDED for this spec by later
 *  feedback from the same user — not weakened, not mis-implemented: 1.0 was the maximum the
 *  visible-fraction model could express, and the follow-up asks for more than the maximum, which
 *  is what the separate lift term exists to say. `bottomOverflow.test.ts`'s "is 1.0" case is
 *  updated in the same commit to assert BOTH halves (the quote survives; the tier now sits above
 *  it, by however much `cardHoverLift` says).
 *
 *  ⚠ [live feedback, *"the individual card that's hovered over goes up a bit too much. Half that
 *  distance it goes up!"*] `cardHoverLift: 0.5 → 0.25` — the lift itself was judged too tall, and
 *  halved. The quoted 1.0 (fully visible) is unaffected; only how far PAST it the hovered card
 *  floats changes, from a half card height to a quarter. `bottomOverflow.test.ts` and
 *  `CardHand.test.tsx`'s pinned per-viewport numbers move with it — ported from
 *  `verify-geometry.mjs`, not hand-derived (hazard H9).
 *
 *  ⚠ It is no longer the only spec with a lift: [live feedback, *"the 'move card 1/4 up when
 *  hovering over it on desktop' only applies in normal ui, not in combat ui"*]
 *  {@link COMBAT_HAND_OVERFLOW} carries the same 0.25. What used to stand here — "`COMBAT_HAND_OVERFLOW`
 *  deliberately has none, it is another agent's surface and the ask said *on the normal ui*" — was
 *  a scope note, not a design decision, and the user has since named the resulting difference as
 *  the defect. THIS spec's own numbers are unchanged, byte for byte. */
export const HAND_OVERFLOW: OverflowSpec = {
  rest: 0.48,
  clusterHover: 0.8,
  cardHover: 1.0,
  cardHoverLift: 0.25,
}

/** In-play strips (item 5) — "overflow out of the screen by default… when hovering over
 *  them they are slightly moved up". "Slightly" is the whole spec; there is no third
 *  tier, because item 5 routes the individual card to the prominent display by CLICK,
 *  not by hover, so `cardHover` is set equal to `clusterHover` rather than reaching for
 *  a made-up third number. */
export const IN_PLAY_OVERFLOW: OverflowSpec = { rest: 0.7, clusterHover: 0.9, cardHover: 0.9 }

/**
 * The COMBAT viewport's two hand fans (`hud/combat/CombatHands.tsx`) — the fourth
 * surface, and a fourth SETTING of this one mechanism rather than a fourth
 * implementation of it (README commitment 3). Before the unification the combat hand
 * had no overflow at all: its cards were centred in a `cardHeight`-tall cluster and its
 * only hover feedback was a flat 24px `translateY` driven by a CSS custom property
 * (`COMBAT_HAND_HOVER_LIFT_PX`, deleted with it).
 *
 * The three numbers, each derived rather than taken:
 *
 *  - `cardHover: 1` — identical to {@link HAND_OVERFLOW}'s, and it reproduces EXACTLY the
 *    position the combat hand shipped at *at rest*: bottom edge on the cluster's anchor
 *    line, fully visible. So the unified hand never rises higher than the shipped one
 *    already sat, and the old 24px lift is subsumed rather than stacked on top.
 *  - `rest: 0.72` — much shallower than the bottom HUD's 0.48, deliberately: this hand is
 *    the player's primary instrument AND a drag source, so it has to stay identifiable
 *    and grabbable with no interaction at all. At the combat card's 120×185 it leaves a
 *    133px slice — the title bar, the art and the printed values under it. It is not
 *    free of purpose either: it pulls the resting fan DOWN out of band 4, cutting the
 *    resting card's intrusion above band 5 from 89px to 25px at 1280×720.
 *  - `clusterHover: 0.88` — the middle tier, placed at the same proportion of the
 *    rest→full gap the bottom hand's 0.8 sits at (≈62%), i.e. the ask's *"almost fully
 *    visible, still a slight overflow"* expressed against combat's shallower rest.
 *
 * ## ⭐ [Live feedback] The fourth number: `cardHoverLift: 0.25`
 *
 * *"the 'move card 1/4 up when hovering over it on desktop' only applies in normal ui, not in
 * combat ui."* Reported as a GAP, and closed by giving this spec the SAME ratio
 * {@link HAND_OVERFLOW} carries — not a combat-specific feel. The ratio transfers cleanly because
 * it is a fraction of the card, and combat's card is only a little larger: 105px wide ⇒ 162px tall
 * (`handCardHeight(COMBAT_HAND_CONFIG)`, rounded) ⇒ a 41px lift, against the bottom hand's 39px at
 * 1280×720. There is nothing above for it to collide with — the combat card already rises past
 * band 5 into band 4 by design (`CombatHands.css`'s own header), the canvas is full-bleed behind
 * every band, and 41px more of that same rise clears the viewport's top edge by a wide margin at
 * every reference viewport.
 *
 * The vacated space below a lifted card stays hoverable exactly as the bottom hand's does —
 * `.hud-combat-hands__card--lifted::after`, a transparent band `cardLiftPx` tall — so the identity
 * `overflowTranslateYPx + cardHeight + band === hiddenPx('cardHover') + cardHeight` holds and the
 * hit area grows only upward (`CombatHands.css`; asserted in `CombatHands.test.tsx`).
 *
 * Desktop only, by the tier itself: `'cardHover'` is reachable only behind `useHoverCapable()` +
 * `pointerType === 'mouse'` (hazard H6), never a viewport width.
 */
export const COMBAT_HAND_OVERFLOW: OverflowSpec = {
  rest: 0.72,
  clusterHover: 0.88,
  cardHover: 1,
  cardHoverLift: 0.25,
}

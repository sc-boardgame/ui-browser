/**
 * The local player's hand — Iteration 14, **M6** (docs `.../iteration14/04-cards-piles-hand.md`
 * §4, `06-milestones.md` M6). The hand lives in `BottomHud`'s absolutely-positioned RIGHT cluster,
 * next to `<DrawDiscardPiles>` — deliberately right-of-centre, not screen-centred, so the play
 * area keeps its space (the ask: *"still be placed further right on the screen next to the piles
 * (not centered) so we leave enough space for play-area cards"*).
 *
 * ## What changed, and what did not
 *
 * The cards are much larger and the fan is far less overlapped (`handLayout.ts`'s retuned
 * `DEFAULT_HAND_CONFIG` — M4), and — the actual point of the milestone — the hand now **hangs off
 * the bottom edge of the screen** and is pulled up by interaction, MTG-Arena style. What is NOT
 * here, deliberately: no arc, no droop, no per-card scale-on-hover, no reachability maths. The
 * reference image is cited for SIZE and OVERFLOW only (04 §4.4); the fan is still `translateX` +
 * a subtle `rotateDeg`, exactly as it was.
 *
 * ## Three discrete overflow states (04 §4.2)
 *
 * One shared primitive, `../common/bottomOverflow.ts` — the same one the piles and the two in-play
 * strips use (README commitment 3: *"one mechanism, three surfaces"*). `HAND_OVERFLOW` names the
 * three visible fractions; the two upper ones are quoted from the ask verbatim:
 *
 *  - `'rest'` — 0.48 visible (0.55 as first shipped; the live-feedback re-tune *"make the overflow
 *    of the hand outside of the screen a bit more"* moved it, alongside a 10% smaller card and a
 *    tighter `restOverlap`). *"By default… the card hand overflows out of the screen — so you
 *    don't see the entire cards."* 0.48 is a CHOICE (04 §4.2): it shows a card's art region, so a
 *    resting hand is identifiable at a glance, and its visible height clears `--bottom-h` at all
 *    four reference viewports (07 §3.1's replacement fit invariant, M10's to assert).
 *  - `'clusterHover'` — 0.8 visible. *"When hovering over the general area of the hand, all cards
 *    should be moved slightly up so they are almost fully visible (still a slight overflow out of
 *    the screen, 4/5 visible)."*
 *  - `'cardHover'` — 1.0 visible, **plus a quarter card height of lift above the bottom edge**.
 *    *"The individual card that is hovered over should appear even higher so it is fully visible
 *    (no overflow)"* — SUPERSEDED in its upper half by [live feedback, *"on the desktop (not on
 *    mobile), when hovering over a specific combat card, the card needs to move up HIGHER (1/2 of
 *    a card higher!)"*]. 1.0 was the most the visible-fraction model could say; the extra lift is
 *    `HAND_OVERFLOW.cardHoverLift` and `cardLiftPx`, a translation past the anchor line rather
 *    than a fourth fraction, so `hiddenPx`/`visiblePx` still mean what they say for all four specs
 *    (`bottomOverflow.ts`'s own header). Shipped at 0.5 (half a card); a follow-up [live feedback,
 *    *"the individual card that's hovered over goes up a bit too much. Half that distance it goes
 *    up!"*] halved it again to 0.25. Desktop only, by the same capability gate the tier itself has
 *    always had — see below.
 *
 * `hovered` is ONE piece of state with three meanings (`CardId | 'cluster' | null`), so the two
 * hover tiers can never both be active, and `'cardHover'` is reachable **only** when
 * `useHoverCapable()` is true — item 4's *"on mobile, the 'hover over specific card' effect is not
 * needed"*, expressed as a capability gate rather than a device branch (05 §4.4, hazard H6).
 *
 * ## One transform string per card (M6 done-when 4)
 *
 * The vertical lift composes with the fan's own horizontal offset and rotation in a SINGLE
 * `transform`, in a pinned term order — `translate(…) rotate(…)`, translate first. A card that
 * rotates about a translated origin is a different card from one that translates about a rotated
 * origin, and the two look nearly identical until the fan gets wide; `CardHand.test.tsx` pins the
 * order so a later edit cannot quietly swap it.
 *
 * ## Geometry, in one place
 *
 * `.hud-hand`/`.hud-hand__fan` are sized to the hand's RESTING on-screen footprint — width from
 * `handContainerWidth` (rest step only, never the hover step) and height from
 * `visiblePx(cardHeight, HAND_OVERFLOW, 'rest')`. Each `.hud-hand__card` is absolutely positioned
 * with `bottom: 0` (its bottom edge on the safe-area line the whole cluster is anchored to) and
 * pushed DOWN off the screen by `overflowTranslateYPx(cardHeight, HAND_OVERFLOW, state)`, so
 * `translateY` is literally "how much of this card is hidden right now" — until the per-card tier,
 * where it goes negative and the card floats a quarter card height above the line.
 *
 * The hovered fan is wider than that resting footprint. It used to spread SYMMETRICALLY and the
 * hand paid for it with a permanent `margin-right` of `handHoverOvershootPx` — the full per-side
 * overshoot, 66px at 1280×720, sitting between the resting hand and the piles at all times.
 * [Live feedback, *"the hand combat cards on the normal ui should be closer to the draw pile on
 * the right (when hovering the card hand should expand to the left)"*] the spread is now ONE-SIDED:
 * every card of a hovered fan carries an extra `handHoverShiftPx` (= `-handHoverOvershootPx`) on
 * its X, which pins the fan's right edge to the resting footprint's right edge and sends the whole
 * `2 ×` overshoot leftward into the map. What the hand still reserves on the right is
 * `handHoverRightReservePx` — 0 or 1px of rounding slack — so the invariant `margin-right` existed
 * for survives in a stronger form: **the hovered fan's right edge never passes the resting
 * footprint's right edge**, which is what keeps it off `<DrawDiscardPiles>` (04 §4.3).
 * That derived margin still **replaces `--hand-shift-left`**, the static 28px nudge tuned against
 * an 84px card and a 0.68 hover overlap — deleted from `index.css` and from `BottomHud.css` by
 * this milestone (M6 done-when 3, hazard H1: the sizes live in TS and are not mirrored into CSS).
 * The LEFTWARD overshoot stays unmanaged, deliberately: it reaches over the centre cluster, which
 * is behind it in DOM order and is a display-only strip. It now reaches twice as far, which is
 * exactly what the ask trades for the space next to the piles.
 *
 * ## The lifted card keeps the space it vacated (live feedback)
 *
 * *"The then created space below the card should still count towards it for the hover mechanism."*
 * A card that rises out from under the pointer would otherwise fire `pointerleave`
 * the moment the pointer follows it, drop back under the pointer, and oscillate. The gap is
 * re-claimed by `.hud-hand__card--lifted::after` (`CardHand.css`), a transparent pseudo-element
 * hanging from the card's bottom edge, exactly `cardLiftPx` tall, present only in the `'cardHover'`
 * state. Hit-testing a pseudo-element resolves to its originating element, so the browser never
 * generates the `pointerout` in the first place — no extra listener (hazard H4), no pointer-logic
 * special case. The card plus its band occupy precisely the box the card would occupy at
 * `'cardHover'` with no lift: the hit area grows UPWARD into the pixels the card is now drawn on,
 * and reaches not one pixel further down or sideways than it did before this change, so it cannot
 * swallow a map click it was not already swallowing.
 *
 * ## Clicking still opens the prominent display (M6 done-when 5)
 *
 * Unchanged in mechanism: a click writes `uiStore.selectedCardId` (through the shared
 * `useCardSelection` — M8's extraction, hazard H4) and `<Card forceEnlarged>` portals the same
 * enlarged presentation it always did. What M8 changed is WHERE it lands: `enlargeAnchor="prompt"`
 * pins it to `promptEnlargedRect`'s fixed rect, so every card in the hand opens in the same place
 * instead of sliding with the preview it grew from — the ask's *"this prominent display position
 * should be fixed, currently it is slightly relative to the cards position in the hand"*.
 *
 * ## Touch (M9 — 05 §4)
 *
 * The same three tiers, reached by different gestures, and every one of them gated on the
 * POINTER TYPE of the actual event rather than on any viewport width (hazard H6):
 *
 *  - **Tap the hand** → `'clusterHover'`; tap again, or anywhere outside, → back to rest. That is
 *    `useClusterLift` (shared with both in-play strips), and it REPLACED the iteration-13
 *    `useLongPressHover` this component used to put on its own container.
 *  - **Hold a card for `SELECT_PRESS_MS`** → the prominent display. The hold gesture did not
 *    disappear; it moved from the container to the card. ⚠ [Live feedback, *"the 'hold' on a
 *    combat card is way too long"* → *"make the hold duration the same as on the event cards
 *    (inventory view)"*] `SELECT_PRESS_MS` is now an ALIAS of `LONG_PRESS_MS` (400ms) — the same
 *    hold every other card in the app answers to — not the 700 it shipped as. The claim it shipped
 *    on, that it had to be longer to stay distinguishable from the cluster's own press, was simply
 *    wrong: the cluster lift is a TAP and runs no timer at all. See `longPressHover.ts`.
 *  - **…then keep the finger down and slide left/right** → the SCRUB: the prominent display swaps
 *    to whichever card the finger is now over, live, without lifting. *"Once held … I want to be
 *    able to swipe my thumb left and right on the card hand to immediately swap between the card
 *    that is shown prominently."* The box itself never moves — `enlargeAnchor="prompt"` is one
 *    fixed rect for every card (`promptEnlargedRect`), so a scrub changes the card INSIDE a
 *    stationary frame, which is the whole reason this gesture is legible. Which card is under the
 *    finger comes from `handCardIndexAtOffsetX` — pure fan geometry, the inverse of
 *    `computeHandLayout` — and not from a DOM hit test, which could not answer it anyway: touch's
 *    implicit pointer capture pins `e.target` to the card the press began on for the whole
 *    gesture. No new listener of any kind: the moves arrive on the card's own `onPointerMove`, and
 *    the writer is `useCardSelection`'s `select` (H4 — one document listener, one global slot).
 *  - **Tap a card** → nothing beyond the cluster lift the tap already produced. `onClick` fires
 *    for touch, so it is gated on `lastPointerTypeRef` (hazard H5).
 *  - **No per-card hover on touch** — `useHoverCapable()`, `(hover: hover)`, a capability gate and
 *    not a device branch.
 *
 * Both mouse handlers (`onPointerEnter`/`onPointerLeave`, on the container and on each card) are
 * now `pointerType === 'mouse'`-gated. That is not a behaviour change for a mouse — it is what
 * makes the touch gestures deterministic, because a touch `pointerenter` fires at the instant of
 * contact and would otherwise lift on finger-down and drop on finger-up.
 *
 * ## [Hand-discard hookup] The hand is the editor for Regrouping Step 9
 *
 * `DiscardCombatCards` (`RuleId.REGR_BG_180` — "discard down to your hand limit") used to be
 * reachable from the browser only through the console panel's `CardSetEditor`. It now has a board
 * surface, and this component is half of it: while the server is asking THIS seat for a discard, a
 * click on a hand card **picks it for the pile** instead of opening the prominent display, and
 * every picked card renders marked (`.hud-hand__card--discard-picked`). The other half is
 * `live/hud/CommandsArea.tsx`'s `DiscardHandCardsRow` — the *"Discard X/Y selected cards"* button.
 * Both read the SAME `live/handDiscard.ts` state, so a marked card and a counted card are the same
 * card by construction (hookup guide §5.2); read that module's header for where Y comes from (the
 * server's own offer, never a client-side `hand.length - limit`).
 *
 * **This is additive and mode-gated at the gesture entry point** (hookup guide §3.4).
 * `useHandDiscardSelection()` answers `active: false` in mock mode and whenever no discard is owed,
 * and every branch below falls through to the pre-existing behaviour byte for byte in that case —
 * which is why every pre-existing test in `CardHand.test.tsx`/`CardHand.touch.test.tsx` passes
 * unmodified.
 *
 * Two deliberate divergences from the surrounding gesture rules while a discard IS owed:
 *  - **the `lastPointerTypeRef === 'mouse'` gate is bypassed** (hazard H5's rule, which exists so a
 *    touch TAP lifts the cluster rather than opening a card). Picking cards is the *only* way to
 *    finish this step, so it cannot be desktop-only; a tap picks. The tap's cluster-lift toggle is
 *    suppressed for that same press via `clusterLift.cancelTap()`, exactly as the long-press select
 *    already does, so a pick does not also drop the hand back down;
 *  - **the prominent display is cleared and stays closed.** With click re-bound, an overlay open at
 *    the moment the step begins would have no in-hand dismissal left. Holding a card still opens it
 *    on touch (the hold gesture is untouched), which keeps "let me look at this one before I pitch
 *    it" available where hover isn't.
 *
 * TODO(future): dragging a card from the hand onto the map is the DnD seam described in
 * docs .../04-main-viewport.md §5.4 — intentionally NOT built this iteration.
 */
import { useEffect, useMemo, useRef, useState } from 'react'
import type { CSSProperties, PointerEvent as ReactPointerEvent } from 'react'
import type { CardId } from '../../engine/types'
import { useGameStore } from '../../state/gameStore'
import { useUiScale } from '../../state/uiScale'
import { Card } from '../common/Card'
import { useCardSelection } from '../common/useCardSelection'
import { useClusterLift } from '../common/useClusterLift'
import { useHoverCapable } from '../common/useHoverCapable'
import { SELECT_PRESS_MS, useLongPressHover } from '../common/useLongPressHover'
import { handCardWidthPx } from '../common/bottomCardSizes'
import { HAND_OVERFLOW, cardLiftPx, overflowTranslateYPx, visiblePx } from '../common/bottomOverflow'
import type { OverflowState } from '../common/bottomOverflow'
import {
  DEFAULT_HAND_CONFIG,
  computeHandLayout,
  handCardHeight,
  handCardIndexAtOffsetX,
  handContainerWidth,
  handHoverRightReservePx,
  handHoverShiftPx,
  handHoverStep,
  handMaxFanWidthPx,
  handRestStep,
} from '../common/handLayout'
import type { HandLayoutConfig } from '../common/handLayout'
// [Hand-discard hookup] The hand's ONE live-mode behaviour, reached over the permitted
// `hud/** → live/**` edge through the two canonical modules (hookup guide §4.1) — never
// `sc-console/core`, never a store in `live/**` directly. See this file's own section below.
import { useHandDiscardSelection } from '../../live/liveReact'
import { clearHandDiscardPicks, toggleHandDiscardPick } from '../../live/liveGestures'
import './CardHand.css'

/** The live viewport, as the two numbers `handCardWidthPx` needs. The `vh` term is not optional:
 *  it is what stops a wide-but-short viewport (852×393 — a phone in landscape) from deriving a
 *  card taller than the screen, which the `vw` term alone does (04 §2.1). */
function useViewportSize(): { width: number; height: number } {
  const [size, setSize] = useState(() => ({
    width: typeof window === 'undefined' ? 1280 : window.innerWidth,
    height: typeof window === 'undefined' ? 720 : window.innerHeight,
  }))

  useEffect(() => {
    const onResize = () => setSize({ width: window.innerWidth, height: window.innerHeight })
    window.addEventListener('resize', onResize)
    return () => window.removeEventListener('resize', onResize)
  }, [])

  return size
}

function useHandConfig(): HandLayoutConfig {
  const { width: viewportWidth, height: viewportHeight } = useViewportSize()
  const uiScale = useUiScale()

  return useMemo(
    () => ({
      ...DEFAULT_HAND_CONFIG,
      /* [Iteration 14, M4/M6] The card width is no longer `scaledPx(DEFAULT_HAND_CONFIG.cardWidth,
         scale)` — a flat constant scaled — but the viewport-derived `handCardWidthPx(vw, vh,
         scale)` (`bottomCardSizes.ts`), the source of truth for every bottom-HUD card size. The
         `cardWidth` in `DEFAULT_HAND_CONFIG` survives as documentation of "what this resolves to at
         1280×720, `--ui-scale: 1`" (101px, re-tuned down from 112 on live feedback) — and
         `handCardWidthPx(1280, 720, 1)` is 100.8, i.e. they agree, which `handLayout.test.ts` now
         asserts. The clamp's floor/cap are already `* scale`, so iteration 13's scaling contract
         (doc 03 §2.5, hazard H8: `scaledPx(N, 1) === N`) holds without a second scaling here. */
      cardWidth: handCardWidthPx(viewportWidth, viewportHeight, uiScale),
      maxFanWidthPx: handMaxFanWidthPx(viewportWidth),
    }),
    [viewportWidth, viewportHeight, uiScale],
  )
}

/** Lifts the individually-hovered card above the whole fan. `computeHandLayout`'s own z-index is
 *  the fan's natural stacking order (left to right); without this bump, hovering the LEFTMOST card
 *  would raise it to 100% visible underneath the six cards in front of it. Larger than any hand
 *  this game deals, so it always wins. */
const CARD_HOVER_Z_BUMP = 1000

export function CardHand() {
  const hand = useGameStore((s) => s.localPlayer.hand)
  const cfg = useHandConfig()
  const perCardHoverEnabled = useHoverCapable()

  // ONE piece of state, three meanings (04 §4.2): `null` = rest, `'cluster'` = the pointer is
  // somewhere in the hand's own hit area, a `CardId` = the pointer is on THAT card. Encoding it as
  // one value rather than two booleans is what makes "the two tiers can never both be active" a
  // property of the type rather than of the handlers.
  const [hovered, setHovered] = useState<CardId | 'cluster' | null>(null)
  const containerRef = useRef<HTMLDivElement | null>(null)

  // [Iteration 14, M8] Click-away dismiss and the click-to-select toggle are the shared
  // `useCardSelection` hook (docs .../iteration14/05-prominent-display-and-touch.md §3, hazard
  // H4) — a faithful extraction of what used to be this component's own inline effect, so the
  // hand, event cards in play, and technologies in play share ONE `document`-level `pointerdown`
  // listener instead of three competing ones. `uiStore.selectedCardId` is still the single global
  // slot it always was; this component's own behaviour is unchanged.
  // `select` (set, never toggle) is the scrub's writer — see `useCardSelection.ts`'s own comment on
  // it for why a scrub must not go through `toggle`.
  const { selectedCardId, toggle: clickCard, select: selectCard, clear: clearCardSelection } =
    useCardSelection(containerRef)

  // [Hand-discard hookup] Whether a click means "pick for the discard pile" right now, and which
  // cards are already picked. `active` is `false` in mock mode and whenever no discard is owed, so
  // everything below this line is a no-op on the pre-existing paths. See this file's header.
  const discard = useHandDiscardSelection()

  // The step's two lifecycle edges, in one effect because they are one transition:
  //  - OPENING (`active` true): dismiss any open prominent display, since click no longer closes it;
  //  - CLOSING (`active` false): drop the picks, so a selection can never leak into the next round's
  //    discard (or sit invisibly behind a hand that has since changed).
  // Keyed on `active` alone — this fires on the transition, never on every pick.
  useEffect(() => {
    if (discard.active) clearCardSelection()
    else clearHandDiscardPicks()
  }, [discard.active, clearCardSelection])

  // [Iteration 14, M9 — 05 §4.1] TAP the hand to lift it, tap again (or outside) to drop it: the
  // ask's *"tapping the general card hand area once: same effect as hovering over the general card
  // area with the mouse"*. This REPLACES iteration 13's `useLongPressHover` on the container (a
  // 400ms hold to lift) — the hold gesture is not gone, it moved to the individual card below,
  // where it now opens the prominent display. `useClusterLift` is a complete no-op for a mouse, so
  // the enter/leave handlers below are still the whole desktop story.
  const clusterLift = useClusterLift<ReactPointerEvent<HTMLDivElement>>({
    containerRef,
    onTap: () => setHovered((prev) => (prev === null ? 'cluster' : null)),
    onDismiss: () => setHovered(null),
  })

  // [Iteration 14, M9 — 05 §4.2] HOLD a card for `SELECT_PRESS_MS` to open the prominent display.
  // One hook instance for the whole hand rather than one per card: `useLongPressHover` tracks a
  // single pointer at a time anyway, and a hook cannot be called inside `hand.map()` (rules of
  // hooks — the hand's length changes). Which card the press belongs to is recorded on the card's
  // own `pointerdown` and re-checked against the pointer id when the timer fires, so a second
  // finger landing on a different card mid-press can never open the wrong one.
  const pressedCardRef = useRef<{ pointerId: number; id: CardId } | null>(null)

  /**
   * [Live feedback] *"once held for 0.25 seconds on one card, I want to be able to swipe my thumb
   * left and right on the card hand to immediately swap between the card that is shown
   * prominently."* — the SCRUB. (The quoted 0.25s was the ask's first number; the follow-up
   * replaced it with *"the same as on the event cards (inventory view)"*, i.e. `SELECT_PRESS_MS`,
   * which is now `LONG_PRESS_MS`. The threshold moved; the gesture hanging off it did not.)
   *
   * Non-null exactly while a hold has opened a card and that same
   * finger is still down; every `pointermove` for `pointerId` then re-derives which card is under
   * it and swaps the prominent display to that one. `null` again on release/cancel/leave.
   *
   * `fanCentreX` is captured ONCE, when the scrub begins, rather than re-measured per move. That is
   * not a micro-optimisation, it is a correctness property: the fan's footprint
   * (`handContainerWidth`, rest step only) is constant across every interaction state by
   * construction — 04 §4.3 — so a mid-scrub re-measure could only ever return the same number, and
   * capturing it means the scrub cannot be dragged off its own origin by a re-render.
   *
   * `lastIndex` starts at `-1` (no card yet applied BY THE SCRUB — the hold's own `clickCard`
   * already opened the pressed card) so the first move that lands on a different card writes, and
   * a finger sitting still inside one card's strip writes nothing at 60 Hz.
   */
  const scrubRef = useRef<{ pointerId: number; fanCentreX: number; lastIndex: number } | null>(null)

  const longPressSelect = useLongPressHover<ReactPointerEvent<HTMLDivElement>>({
    pressMs: SELECT_PRESS_MS,
    onHoverStart: (e) => {
      const pressed = pressedCardRef.current
      if (pressed === null || pressed.pointerId !== e.pointerId) return
      clickCard(pressed.id)
      // This press opened a card; the `pointerup` that ends it must not ALSO toggle the cluster
      // lift (05 §4.1's "and no long-press select fired on this pointer").
      clusterLift.cancelTap()
      // …and from here until this finger lifts, it scrubs. Arming it HERE — inside the callback
      // the press timer fires — is what makes "you can only scrub something you have already
      // opened" structural rather than a second flag to keep in sync: a press that never reached
      // `SELECT_PRESS_MS`, or that travelled past `CLICK_TRAVEL_THRESHOLD_PX` first (the hook
      // cancels its own timer, H5), never gets here and so never scrubs.
      const rect = containerRef.current?.getBoundingClientRect()
      scrubRef.current = {
        pointerId: e.pointerId,
        fanCentreX: rect === undefined ? 0 : rect.left + rect.width / 2,
        lastIndex: -1,
      }
    },
    // ⚠ Deliberate no-op. This hook retracts unconditionally on pointerup — right for a hover,
    // wrong for a selection that must persist until it is dismissed. Do NOT "fix" the hook's
    // unconditional retraction: five other call sites depend on it (05 §4.2).
    onHoverEnd: () => {},
  })

  // [Iteration 14, M9 — hazard H5] The pointer type of the gesture that produced a click, so a
  // touch TAP cannot select (that gesture lifts the cluster; only a hold opens a card — 05 §4.3).
  // A ref, not state: it must not re-render, and it is read only inside an event handler. The
  // default is `'mouse'` so a synthetic click — keyboard `Enter` on the focusable `<Card>`, or a
  // test's `fireEvent.click` — still selects, which is the accessible behaviour.
  const lastPointerTypeRef = useRef<string>('mouse')

  const handleHandPointerLeave = (e: ReactPointerEvent<HTMLDivElement>) => {
    // Mouse-gated, like its `onPointerEnter` twin below: for a touch pointer `pointerleave` fires
    // on release (implicit capture), which would drop the tap-lift the release just produced.
    if (e.pointerType === 'mouse') setHovered(null)
    clusterLift.onPointerLeave(e)
  }

  const restStep = handRestStep(hand.length, cfg)
  const hoverStep = handHoverStep(hand.length, cfg)
  /**
   * [Live feedback] *"The discard combat card 'click to select' overlaps with the click to enlarge
   * on mobile. On mobile lock the card hand to always 'enlarged' while the discard phase is
   * active."*
   *
   * On touch the hand's own gestures are a tap (lift the cluster) and a hold (open the prominent
   * display). Adding "a tap picks this card for the pile" put a third meaning on the tap: a player
   * trying to pick a card was also toggling the fan back down under his own finger, so the cards he
   * was aiming at moved as he aimed at them.
   *
   * Locking the fan OPEN removes the conflict at its root rather than arbitrating it. While a
   * discard is owed on a touch device the hand renders permanently at its lifted, spread tier — the
   * same `'clusterHover'` geometry a tap used to produce — so the tap has exactly one job left, and
   * the cards it selects hold still.
   *
   * Derived, never written to `hovered`: the lock is a RENDERING override composed at read time, so
   * the tap handler and `useClusterLift` keep their existing state machine untouched and the lock
   * cannot get stuck — it disappears with the offer that created it, in the same frame.
   *
   * `perCardHoverEnabled` (`useHoverCapable`) is the mobile test, and it is the same capability gate
   * the per-card hover tier already rides on — not a viewport-width branch (hazard H6). A desktop
   * mouse keeps every tier it had, which is why this reads "on mobile" exactly as the ask does.
   */
  const lockHandLifted = discard.active && !perCardHoverEnabled
  const effectiveHovered = lockHandLifted ? (hovered ?? 'cluster') : hovered
  // Any hover tier spreads the fan; only the VERTICAL lift distinguishes `'clusterHover'` from
  // `'cardHover'` (04 §4.4: "no per-card scale-on-hover", and by the same argument no per-card
  // re-spread — a fan that reflows under the pointer is how a hover becomes jittery).
  const step = effectiveHovered !== null ? hoverStep : restStep
  // …and any hover tier also shifts the whole fan LEFT by the per-side overshoot, so the extra
  // spread goes into the map space instead of into the piles ([live feedback] *"when hovering the
  // card hand should expand to the left"* — `handHoverShiftPx`'s own header for the geometry).
  // Zero at rest, so the resting fan is exactly where it always was inside its footprint.
  const hoverShiftXPx = effectiveHovered !== null ? handHoverShiftPx(hand.length, cfg) : 0

  /**
   * [Live feedback — the scrub] Every card's `onPointerMove`, in one place: the long-press hook's
   * own move handler (which is now a no-op for this press — its timer has already fired, and
   * `clearTimer` on an unarmed timer does nothing — but stays composed so a press that has NOT yet
   * opened anything still gets H5's drag-cancels-the-timer rule), followed by the scrub.
   *
   * ## No second listener, no DOM hit-testing (H4)
   *
   * There is nothing to register: for a touch pointer the browser sets **implicit pointer capture**
   * on the element that received the `pointerdown`, so every subsequent `pointermove` of that
   * finger is delivered to the card it started on — *including* the ones whose coordinates are over
   * a different card. This handler is already bound there. That is also why the answer to "which
   * card is under the finger" has to come from geometry rather than from `e.target`: `e.target` is
   * pinned to the card the press began on for the whole gesture, by design.
   *
   * `step` is whichever step the fan is rendering with RIGHT NOW (rest, or the wider hover spread
   * if the hand was tap-lifted before the hold) — read from the render rather than captured at
   * scrub start, so the geometry the finger is judged against is the geometry on screen.
   *
   * ## What it deliberately does not fight
   *
   * The container's `clusterLift.onPointerMove` also sees this move (it bubbles) and marks the
   * press "not a tap" past the travel threshold — which is already true and already forced by
   * `cancelTap()` at the moment the hold opened the card. And nothing here can clear the selection:
   * the shared document listener fires on `pointerdown` only, and this whole gesture happens
   * between one `pointerdown` and its `pointerup`.
   */
  const handleCardPointerMove = (e: ReactPointerEvent<HTMLDivElement>) => {
    longPressSelect.onPointerMove(e)
    const scrub = scrubRef.current
    if (scrub === null || scrub.pointerId !== e.pointerId) return
    // `- hoverShiftXPx` un-does the hovered fan's leftward shift before asking the (centre-relative)
    // inverse which card is under the finger: `fanCentreX` is the hand BOX's centre, and while the
    // hand is lifted the fan no longer sits centred on it. Read from the render, like `step`, so
    // the geometry the finger is judged against is the geometry on screen — a tap-lift moves BOTH
    // terms at once, and a scrub that corrected only the step would be off by a card near the ends.
    const index = handCardIndexAtOffsetX(
      hand.length,
      e.clientX - scrub.fanCentreX - hoverShiftXPx,
      cfg,
      step,
    )
    if (index < 0 || index === scrub.lastIndex) return
    const id = hand[index]
    if (id === undefined) return
    scrub.lastIndex = index
    // `select`, not `toggle`: scrubbing back over the card the hold opened must keep showing it,
    // not close it.
    selectCard(id)
  }

  /** Release/cancel/leave ends the scrub — and only the scrub. The card it last landed on stays
   *  selected, exactly as a hold-and-release leaves the held card selected; dismissal is still the
   *  shared click-away listener's job. */
  const endScrub = (e: ReactPointerEvent<HTMLDivElement>) => {
    if (scrubRef.current?.pointerId === e.pointerId) scrubRef.current = null
  }

  /**
   * [Live feedback — issue #105] *"When discarding combat cards, on mobile, when swiping the thumb
   * left and right on the card hand and then releasing, not the card where the thumb left is
   * selected, but the card where it first started."*
   *
   * The discard pick used to ride `onClick` alone. For a touch pointer the browser's implicit
   * pointer capture (see `handleCardPointerMove`) pins the whole gesture — its `click` included —
   * to the card the finger first LANDED on, so a finger that slid along the fan and lifted off a
   * different card still picked the card it started on.
   *
   * So on touch the pick happens on `pointerup`, against the card under the RELEASE point, found
   * by the same geometry the scrub uses (never `e.target`, which is the pinned start card). The
   * `click` the browser may still send afterwards for this gesture is swallowed via
   * `touchPickedRef`, or the release card would be picked and then un-picked (or the start card
   * toggled as well). A plain tap without movement releases over the card it pressed, so it picks
   * exactly what it always did. Mouse and keyboard keep the `onClick` path untouched: a mouse
   * `click` already targets the card under the cursor at release.
   */
  const touchPickedRef = useRef(false)
  const pickReleasedCard = (e: ReactPointerEvent<HTMLDivElement>): void => {
    if (!discard.active || e.pointerType === 'mouse') return
    const rect = containerRef.current?.getBoundingClientRect()
    if (rect === undefined) return
    const index = handCardIndexAtOffsetX(
      hand.length,
      e.clientX - (rect.left + rect.width / 2) - hoverShiftXPx,
      cfg,
      step,
    )
    const id = hand[index]
    if (id === undefined) return
    if (toggleHandDiscardPick(id)) touchPickedRef.current = true
  }

  // `Math.round` to match `<Card>`'s own `Math.round(width * CARD_ASPECT)` exactly — the overflow
  // maths and the element being offset must agree to the pixel, or the card's bottom edge misses
  // the safe-area line.
  const cardHeightPx = Math.round(handCardHeight(cfg))

  // The hand's RESTING on-screen footprint: width from `handContainerWidth` (the rest step only,
  // never the hover step — iteration 3's D2 fix, kept for its new reason in 04 §4.3: this is what
  // the right cluster's total width is computed from), height from the resting visible fraction.
  // Both are constant across every interaction state; only the per-card `transform` moves.
  const containerWidth = handContainerWidth(hand.length, cfg)
  const restVisibleHeightPx = visiblePx(cardHeightPx, HAND_OVERFLOW, 'rest')

  // [Live feedback, *"the hand combat cards on the normal ui should be closer to the draw pile on
  // the right (when hovering the card hand should expand to the left)"*] The clearance from
  // `<DrawDiscardPiles>` is no longer a permanent, symmetric reservation (`handHoverOvershootPx`
  // as `margin-right`, 66px at 1280×720, paid for at rest so a hover state could spend it). The
  // hovered fan is SHIFTED LEFT by exactly that overshoot instead — `handHoverShiftPx`, applied to
  // every card's `translateX` below — which pins its right edge to the resting footprint's right
  // edge and sends the whole `2 ×` overshoot leftward into the map space. What stays reserved on
  // the right is `handHoverRightReservePx`: 0 or 1px of rounding slack, and nothing else.
  const hoverRightReservePx = handHoverRightReservePx(hand.length, cfg)

  return (
    <div
      ref={containerRef}
      className="hud-hand"
      role="group"
      aria-label={`Hand (${hand.length} cards)`}
      style={{
        width: containerWidth,
        height: restVisibleHeightPx,
        marginRight: hoverRightReservePx,
      }}
      onPointerEnter={(e) => {
        // Mouse-gated (H6): `pointerenter` fires at the instant of CONTACT for a touch pointer, so
        // ungated it would lift on finger-down and drop on finger-up, cancelling the tap toggle.
        if (e.pointerType === 'mouse') setHovered((prev) => prev ?? 'cluster')
      }}
      onPointerLeave={handleHandPointerLeave}
      onPointerDown={clusterLift.onPointerDown}
      onPointerMove={clusterLift.onPointerMove}
      onPointerUp={clusterLift.onPointerUp}
      onPointerCancel={clusterLift.onPointerCancel}
    >
      <div className="hud-hand__fan" style={{ width: containerWidth, height: restVisibleHeightPx }}>
        {hand.map((id, i) => {
          const layout = computeHandLayout(hand.length, i, cfg, step)
          const isSelected = selectedCardId === id
          // [Hand-discard hookup] Always `false` outside the discard step (`discard.selected` is one
          // shared empty set then), so the class below is absent on every pre-existing path.
          const isDiscardPicked = discard.selected.has(id)

          // 04 §4.2's expression, verbatim. `perCardHoverEnabled` is the ONLY thing standing
          // between a touch device and the `'cardHover'` tier (M6 done-when 1).
          const state: OverflowState =
            effectiveHovered === id && perCardHoverEnabled
              ? 'cardHover'
              : effectiveHovered !== null
                ? 'clusterHover'
                : 'rest'

          // Positive = pushed DOWN past the safe-area line, i.e. hidden; NEGATIVE = lifted clear of
          // it. The card is anchored `bottom: 0` inside the fan, so `translateY(0)` is "fully
          // visible, flush with the bottom edge". `overflowTranslateYPx` is `hiddenPx` minus the
          // `'cardHover'`-only `cardLiftPx`, originally [live feedback] *"1/2 of a card higher"*,
          // halved again by a follow-up live feedback to a quarter card — reachable only on the
          // desktop tier, because `state` is only ever `'cardHover'` behind
          // `perCardHoverEnabled` + `pointerType === 'mouse'` (M6 done-when 1, hazard H6).
          const translateYPx = overflowTranslateYPx(cardHeightPx, HAND_OVERFLOW, state)
          // …and how far the card floats above where it would sit at `cardHover` WITHOUT the lift,
          // i.e. exactly the height of the gap the lift opens underneath it. 0 in every other
          // state. `.hud-hand__card::after` re-claims that gap as hit area — *"the then created
          // space below the card should still count towards it for the hover mechanism"* — so the
          // pointer following the card up never leaves the card. See `CardHand.css`.
          const liftPx = cardLiftPx(cardHeightPx, HAND_OVERFLOW, state)
          const fanX = layout.translateX + hoverShiftXPx

          const cardStyle = {
            // ⚠ PINNED TERM ORDER — translate, then rotate (M6 done-when 4, pinned in
            // `CardHand.test.tsx`). Reversing them rotates the fan's spread instead of
            // spreading the fan's rotation, which looks nearly identical until it doesn't.
            // The whole lift rides in THIS transform (not on an inner element), so the card
            // still rotates about its own centre and the fan does not drift sideways as it rises.
            transform: `translate(calc(-50% + ${fanX}px), ${translateYPx}px) rotate(${layout.rotateDeg}deg)`,
            zIndex: layout.zIndex + (state === 'cardHover' ? CARD_HOVER_Z_BUMP : 0),
            // Hazard H1 in the licensed direction: the SIZE is computed in TS and handed to CSS,
            // not mirrored from CSS. The stylesheet only decides the SHAPE of the box this number
            // describes (`::after`, `top: 100%`, full width); it never invents a dimension. Set
            // only while lifted, so a resting card carries no extended hit area at all.
            ...(liftPx > 0 ? { '--hand-card-lift': `${liftPx}px` } : {}),
          } as CSSProperties

          return (
            <div
              key={id}
              className={`hud-hand__card${isSelected ? ' hud-hand__card--selected' : ''}${liftPx > 0 ? ' hud-hand__card--lifted' : ''}${isDiscardPicked ? ' hud-hand__card--discard-picked' : ''}`}
              style={cardStyle}
              // The pick, as an accessibility fact and not only a filter: a screen reader announces
              // the card as pressed/not-pressed. Absent entirely outside the discard step, so this
              // adds no attribute to the pre-existing DOM (`undefined`, not `false`).
              aria-pressed={discard.active ? isDiscardPicked : undefined}
              onPointerEnter={(e) => {
                // `perCardHoverEnabled` is the capability half of the gate; `pointerType` is the
                // per-gesture half. A hybrid laptop needs both: its mouse gets the per-card tier,
                // its touchscreen must not (a touch `pointerenter` fires on contact — 05 §4.4).
                if (perCardHoverEnabled && e.pointerType === 'mouse') setHovered(id)
              }}
              onPointerLeave={(e) => {
                // Back down to the cluster tier, not to rest: the pointer is still inside the
                // hand. The container's own `onPointerLeave` is what returns it to rest, and it
                // does NOT fire while the pointer is over a card, because a card is a descendant
                // — which is also why the hand's hit area can stay the size of its RESTING
                // footprint without the lifted cards flickering.
                if (perCardHoverEnabled && e.pointerType === 'mouse') {
                  setHovered((prev) => (prev === id ? 'cluster' : prev))
                }
                longPressSelect.onPointerLeave(e)
                endScrub(e)
              }}
              onPointerDown={(e) => {
                lastPointerTypeRef.current = e.pointerType
                touchPickedRef.current = false
                pressedCardRef.current = { pointerId: e.pointerId, id }
                // [Hand-discard hookup] A touch pick must not ALSO toggle the cluster lift on this
                // press's `pointerup` — the same reasoning, and the same call, the long-press select
                // already uses (05 §4.1's "and no long-press select fired on this pointer"). Only
                // while a discard is owed; the mouse path never reached `onTap` anyway.
                if (discard.active) clusterLift.cancelTap()
                longPressSelect.onPointerDown(e)
              }}
              onPointerMove={handleCardPointerMove}
              onPointerUp={(e) => {
                longPressSelect.onPointerUp(e)
                endScrub(e)
                pickReleasedCard(e)
              }}
              onPointerCancel={(e) => {
                longPressSelect.onPointerCancel(e)
                endScrub(e)
              }}
              onClick={() => {
                // [Issue #105] This gesture's pick already happened on `pointerup`, against the card
                // the finger lifted off — see `pickReleasedCard`.
                if (touchPickedRef.current) {
                  touchPickedRef.current = false
                  return
                }
                // [Hand-discard hookup] While the server is asking this seat to discard, a click
                // PICKS. Checked before H5's pointer-type gate, deliberately: picking is the only
                // way to finish the step, so it cannot be mouse-only (see this file's header on the
                // two divergences). `toggleHandDiscardPick` re-checks liveness itself and answers
                // `false` when the step has closed under a stale render, in which case this falls
                // straight through to the pre-existing behaviour below.
                if (toggleHandDiscardPick(id)) return
                // H5 / 05 §4.3: `onClick` fires for touch too, and on touch a tap must lift the
                // cluster (it already did, on the container's `pointerup`), NOT select. Only a
                // mouse click — or a synthetic/keyboard one, hence the `'mouse'` default — selects.
                if (lastPointerTypeRef.current === 'mouse') clickCard(id)
              }}
            >
              <Card
                id={id}
                width={cfg.cardWidth}
                enlargeOnHover={false}
                forceEnlarged={isSelected}
                enlargeAnchor="prompt"
                className="hud-hand__card-inner"
              />
            </div>
          )
        })}
      </div>
    </div>
  )
}

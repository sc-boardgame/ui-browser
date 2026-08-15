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
 *  - `'cardHover'` — 1.0 visible. *"The individual card that is hovered over should appear even
 *    higher so it is fully visible (no overflow)."*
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
 * pushed DOWN off the screen by `hiddenPx(cardHeight, HAND_OVERFLOW, state)`, so `translateY` is
 * literally "how much of this card is hidden right now" and lifting is just a smaller number.
 *
 * The hovered fan is wider than that resting footprint; `handHoverOvershootPx` says by how much
 * per side, and the hand applies it as its own `margin-right` so the widest hover spread still
 * clears `<DrawDiscardPiles>` (04 §4.3). That derived margin **replaces `--hand-shift-left`**, the
 * static 28px nudge tuned against an 84px card and a 0.68 hover overlap — deleted from `index.css`
 * and from `BottomHud.css` by this milestone (M6 done-when 3, hazard H1: the sizes live in TS and
 * are not mirrored into CSS). The LEFTWARD overshoot stays unmanaged, deliberately: it reaches
 * over the centre cluster, which is behind it in DOM order and is a display-only strip.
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
 *    disappear; it moved from the container to the card, and got longer so the two are
 *    distinguishable on the same element.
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
 * TODO(future): dragging a card from the hand onto the map is the DnD seam described in
 * docs .../04-main-viewport.md §5.4 — intentionally NOT built this iteration.
 */
import { useEffect, useMemo, useRef, useState } from 'react'
import type { PointerEvent as ReactPointerEvent } from 'react'
import type { CardId } from '../../engine/types'
import { useGameStore } from '../../state/gameStore'
import { useUiScale } from '../../state/uiScale'
import { Card } from '../common/Card'
import { useCardSelection } from '../common/useCardSelection'
import { useClusterLift } from '../common/useClusterLift'
import { useHoverCapable } from '../common/useHoverCapable'
import { SELECT_PRESS_MS, useLongPressHover } from '../common/useLongPressHover'
import { handCardWidthPx } from '../common/bottomCardSizes'
import { HAND_OVERFLOW, hiddenPx, visiblePx } from '../common/bottomOverflow'
import type { OverflowState } from '../common/bottomOverflow'
import {
  DEFAULT_HAND_CONFIG,
  computeHandLayout,
  handCardHeight,
  handContainerWidth,
  handHoverOvershootPx,
  handHoverStep,
  handMaxFanWidthPx,
  handRestStep,
} from '../common/handLayout'
import type { HandLayoutConfig } from '../common/handLayout'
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
  const { selectedCardId, toggle: clickCard } = useCardSelection(containerRef)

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
  const longPressSelect = useLongPressHover<ReactPointerEvent<HTMLDivElement>>({
    pressMs: SELECT_PRESS_MS,
    onHoverStart: (e) => {
      const pressed = pressedCardRef.current
      if (pressed === null || pressed.pointerId !== e.pointerId) return
      clickCard(pressed.id)
      // This press opened a card; the `pointerup` that ends it must not ALSO toggle the cluster
      // lift (05 §4.1's "and no long-press select fired on this pointer").
      clusterLift.cancelTap()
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
  // Any hover tier spreads the fan; only the VERTICAL lift distinguishes `'clusterHover'` from
  // `'cardHover'` (04 §4.4: "no per-card scale-on-hover", and by the same argument no per-card
  // re-spread — a fan that reflows under the pointer is how a hover becomes jittery).
  const step = hovered !== null ? hoverStep : restStep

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

  // How far past that footprint the WIDEST (hovered) fan reaches, per side — applied as the hand's
  // own right margin so the spread clears `<DrawDiscardPiles>` (04 §4.3, M6 done-when 2). Derived,
  // not the old hand-tuned `--hand-shift-left: 28px`.
  const hoverOvershootPx = handHoverOvershootPx(hand.length, cfg)

  return (
    <div
      ref={containerRef}
      className="hud-hand"
      role="group"
      aria-label={`Hand (${hand.length} cards)`}
      style={{
        width: containerWidth,
        height: restVisibleHeightPx,
        marginRight: hoverOvershootPx,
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

          // 04 §4.2's expression, verbatim. `perCardHoverEnabled` is the ONLY thing standing
          // between a touch device and the `'cardHover'` tier (M6 done-when 1).
          const state: OverflowState =
            hovered === id && perCardHoverEnabled
              ? 'cardHover'
              : hovered !== null
                ? 'clusterHover'
                : 'rest'

          // Positive = pushed DOWN past the safe-area line, i.e. hidden. The card is anchored
          // `bottom: 0` inside the fan, so `translateY(0)` is "fully visible, flush with the
          // bottom edge" and every state is just how much of it to hide.
          const translateYPx = hiddenPx(cardHeightPx, HAND_OVERFLOW, state)

          return (
            <div
              key={id}
              className={`hud-hand__card${isSelected ? ' hud-hand__card--selected' : ''}`}
              style={{
                // ⚠ PINNED TERM ORDER — translate, then rotate (M6 done-when 4, pinned in
                // `CardHand.test.tsx`). Reversing them rotates the fan's spread instead of
                // spreading the fan's rotation, which looks nearly identical until it doesn't.
                transform: `translate(calc(-50% + ${layout.translateX}px), ${translateYPx}px) rotate(${layout.rotateDeg}deg)`,
                zIndex: layout.zIndex + (state === 'cardHover' ? CARD_HOVER_Z_BUMP : 0),
              }}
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
              }}
              onPointerDown={(e) => {
                lastPointerTypeRef.current = e.pointerType
                pressedCardRef.current = { pointerId: e.pointerId, id }
                longPressSelect.onPointerDown(e)
              }}
              onPointerMove={longPressSelect.onPointerMove}
              onPointerUp={longPressSelect.onPointerUp}
              onPointerCancel={longPressSelect.onPointerCancel}
              onClick={() => {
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

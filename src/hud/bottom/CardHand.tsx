/** The local player's hand. */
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
import { onEnter } from '../common/pressable'
import { handCardWidthPx } from '../common/bottomCardSizes'
import {
  HAND_OVERFLOW,
  cardLiftPx,
  overflowTranslateYPx,
  visiblePx,
} from '../common/bottomOverflow'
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
// The hand's ONE live-mode behaviour, reached over the permitted `hud/ → live/` edge through the
// two canonical modules — never `sc-console/core`, never a store in `live/` directly.
import { useHandDiscardSelection } from '../../live/liveReact'
import { clearHandDiscardPicks, toggleHandDiscardPick } from '../../live/liveGestures'
import './CardHand.css'
import './cardMotion.css'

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
      /*
       * The `cardWidth` in `DEFAULT_HAND_CONFIG` survives as documentation of "what this
       * resolves to at 1280×720, `--ui-scale: 1`" (101px, re-tuned down from 112 on live
       * feedback) — and `handCardWidthPx(1280, 720, 1)` is 100.8, i.e. they agree, which
       * `handLayout.test.ts` now asserts.
       */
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

  // `uiStore.selectedCardId` is still the single global slot it always was; this component's own
  // behaviour is unchanged. `select` (set, never toggle) is the scrub's writer — see
  // `useCardSelection.ts`'s own comment on it for why a scrub must not go through `toggle`.
  const {
    selectedCardId,
    toggle: clickCard,
    select: selectCard,
    clear: clearCardSelection,
  } = useCardSelection(containerRef)

  // Whether a click means "pick for the discard pile" right now, and which cards are already
  // picked. `active` is `false` in mock mode and whenever no discard is owed, so everything
  // below this line is a no-op on the pre-existing paths.
  const discard = useHandDiscardSelection()

  // The step's two lifecycle edges, in one effect because they are one transition.
  useEffect(() => {
    if (discard.active) clearCardSelection()
    else clearHandDiscardPicks()
  }, [discard.active, clearCardSelection])

  // This REPLACES iteration 13's `useLongPressHover` on the container (a 400ms hold to lift) —
  // the hold gesture is not gone, it moved to the individual card below, where it now opens the
  // prominent display. `useClusterLift` is a complete no-op for a mouse, so the enter/leave
  // handlers below are still the whole desktop story.
  const clusterLift = useClusterLift<ReactPointerEvent<HTMLDivElement>>({
    containerRef,
    onTap: () => setHovered((prev) => (prev === null ? 'cluster' : null)),
    onDismiss: () => setHovered(null),
  })

  // HOLD a card for `SELECT_PRESS_MS` to open the prominent display. One hook instance for the
  // whole hand rather than one per card: `useLongPressHover` tracks a single pointer at a time
  // anyway, and a hook cannot be called inside `hand.map` (rules of hooks — the hand's length
  // changes).
  const pressedCardRef = useRef<{ pointerId: number; id: CardId } | null>(null)

  /**
   * *"once held for 0.25 seconds on one card, I want to be able to swipe my thumb left and right
   * on the card hand to immediately swap between the card that is shown prominently."* — the
   * SCRUB.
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
      // …and from here until this finger lifts, it scrubs.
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

  // The pointer type of the gesture that produced a click, so a touch TAP cannot select. A ref,
  // not state: it must not re-render, and it is read only inside an event handler.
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
   * *"The discard combat card 'click to select' overlaps with the click to enlarge on mobile.
   *
   * Derived, never written to `hovered`: the lock is a RENDERING override composed at read time,
   * so the tap handler and `useClusterLift` keep their existing state machine untouched and the
   * lock cannot get stuck — it disappears with the offer that created it, in the same frame.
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
   * Every card's `onPointerMove`, in one place: the long-press hook's own move handler, followed
   * by the scrub.
   */
  const handleCardPointerMove = (e: ReactPointerEvent<HTMLDivElement>) => {
    longPressSelect.onPointerMove(e)
    const scrub = scrubRef.current
    if (scrub === null || scrub.pointerId !== e.pointerId) return
    // Read from the render, like `step`, so the geometry the finger is judged against is the
    // geometry on screen — a tap-lift moves BOTH terms at once, and a scrub that corrected only
    // the step would be off by a card near the ends.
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
   * *"When discarding combat cards, on mobile, when swiping the thumb left and right on the card
   * hand and then releasing, not the card where the thumb left is selected, but the card where
   * it first started."*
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

  // The hand's RESTING on-screen footprint: width from `handContainerWidth`, height from the
  // resting visible fraction. Both are constant across every interaction state; only the
  // per-card `transform` moves.
  const containerWidth = handContainerWidth(hand.length, cfg)
  const restVisibleHeightPx = visiblePx(cardHeightPx, HAND_OVERFLOW, 'rest')

  // The hovered fan is SHIFTED LEFT by exactly that overshoot instead — `handHoverShiftPx`,
  // applied to every card's `translateX` below — which pins its right edge to the resting
  // footprint's right edge and sends the whole `2 ×` overshoot leftward into the map space.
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
        // Mouse-gated: `pointerenter` fires at the instant of CONTACT for a touch pointer, so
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
          // between a touch device and the `'cardHover'` tier.
          const state: OverflowState =
            effectiveHovered === id && perCardHoverEnabled
              ? 'cardHover'
              : effectiveHovered !== null
                ? 'clusterHover'
                : 'rest'

          // Positive = pushed DOWN past the safe-area line, i.e. hidden; NEGATIVE = lifted clear
          // of it. The card is anchored `bottom: 0` inside the fan, so `translateY(0)` is "fully
          // visible, flush with the bottom edge".
          const translateYPx = overflowTranslateYPx(cardHeightPx, HAND_OVERFLOW, state)
          // …and how far the card floats above where it would sit at `cardHover` WITHOUT the
          // lift, i.e. exactly the height of the gap the lift opens underneath it. 0 in every
          // other state.
          const liftPx = cardLiftPx(cardHeightPx, HAND_OVERFLOW, state)
          const fanX = layout.translateX + hoverShiftXPx

          const cardStyle = {
            // ⚠ PINNED TERM ORDER — translate, then rotate. Reversing them rotates the fan's
            // spread instead of spreading the fan's rotation, which looks nearly identical until
            // it doesn't.
            transform: `translate(calc(-50% + ${fanX}px), ${translateYPx}px) rotate(${layout.rotateDeg}deg)`,
            zIndex: layout.zIndex + (state === 'cardHover' ? CARD_HOVER_Z_BUMP : 0),
            // The stylesheet only decides the SHAPE of the box this number describes (`::after`,
            // `top: 100%`, full width); it never invents a dimension. Set only while lifted, so
            // a resting card carries no extended hit area at all.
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
                // While the server is asking this seat to discard, a click PICKS.
                // `toggleHandDiscardPick` re-checks liveness itself and answers `false` when the
                // step has closed under a stale render, in which case this falls straight
                // through to the pre-existing behaviour below.
                if (toggleHandDiscardPick(id)) return
                // Only a mouse click — or a synthetic/keyboard one, hence the `'mouse'` default
                // — selects.
                if (lastPointerTypeRef.current === 'mouse') clickCard(id)
              }}
              onKeyDown={onEnter(() => {
                if (!toggleHandDiscardPick(id)) clickCard(id)
              })}
            >
              <div className="hud-hand__deal">
                <Card
                  id={id}
                  width={cfg.cardWidth}
                  enlargeOnHover={false}
                  forceEnlarged={isSelected}
                  enlargeAnchor="prompt"
                  className="hud-hand__card-inner"
                />
              </div>
            </div>
          )
        })}
      </div>
    </div>
  )
}

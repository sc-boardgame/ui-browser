/**
 * The centre cluster's event-card strip: event cards currently in play (docs
 * .../05-component-specs.md §2.5). Read-only display, driven through the shared bottom-HUD
 * overflow mechanism every card cluster in this iteration uses
 * (`../common/bottomOverflow.ts` — docs .../iteration14/02-architecture.md §3).
 *
 * [Iteration 14, M4] Width source: `inPlayCardWidthPx` (`bottomCardSizes.ts`), the pre-existing
 * `window.innerWidth`/`innerHeight` read with no resize listener (this component never re-measured
 * on resize, before or after this iteration).
 *
 * [Iteration 14, M7 — docs .../iteration14/04-cards-piles-hand.md §5, 06-milestones.md M7] The
 * overflow/hover/click rework item 5 of the ask asks for:
 *  - At rest the strip overflows the bottom edge by `IN_PLAY_OVERFLOW.rest` (30% hidden); hovering
 *    ANYWHERE in the strip's own hit area lifts every card to `IN_PLAY_OVERFLOW.clusterHover` (10%
 *    hidden) — "slightly moved up". There is no third (per-card) tier: item 5 routes an individual
 *    card to the prominent display by CLICK, not by hover (`bottomOverflow.ts`'s own comment on
 *    `IN_PLAY_OVERFLOW`), so `cardHover === clusterHover` and only two states are ever driven here.
 *  - `enlargeOnHover` is now `false` — hovering a card no longer pops `<Card>`'s own built-in
 *    130ms portal-enlarge (docs .../04 §5.2, a DELIBERATE behaviour change, scoped to exactly the
 *    three bottom-HUD surfaces the ask names; `<Card>`'s own default stays `true` and every other
 *    call site — `ResourceModal`, `EventCardTray`, `CommonPlayArea`, the combat surfaces,
 *    `DrawDiscardPiles`'s discard card — is untouched).
 *  - Clicking a card opens the same fixed prompt-anchored "prominent display" a hand card does
 *    (`enlargeAnchor="prompt"`, M8's `promptEnlargedRect`) via the shared `useCardSelection` hook
 *    (M8) — ONE global `uiStore.selectedCardId` slot, ONE document-level click-away listener, so
 *    selecting a card here clears a hand (or `TechnologiesInPlay`) selection and vice versa. This
 *    component does not own or reimplement any of that; it only registers its container.
 *
 * [Iteration 14, M9 — docs .../05-prominent-display-and-touch.md §4] The touch equivalents of both
 * of those, from the two hooks all three card clusters share: a TAP on the strip lifts it
 * (`useClusterLift`, §4.1 — the same gesture and the same code the hand uses), and a HOLD of
 * `SELECT_PRESS_MS` on a card opens the prominent display (§4.2), which is the ask's *"press+hold
 * on mobile"* for item 5. `onClick` is gated on the gesture's pointer type so a tap cannot also
 * select (§4.3, hazard H5), and the mouse `onPointerEnter`/`onPointerLeave` are now
 * `pointerType === 'mouse'`-gated so a finger's contact-time `pointerenter` cannot fight the tap.
 *
 * Hazard H3 (`.../04 §5.3`): `.hud-event-cards` is this centre cluster's own horizontal scroll
 * container (`overflow-x: auto`, moved here from the old bar's `.hud-bottom-bar` — the ONLY cluster
 * member that can grow without bound, unlike the hand/piles' fixed counts). `overflow-x: auto`
 * forces `overflow-y` to compute non-`visible` too (CSS Overflow), which would CLIP the deliberate
 * bottom overflow if the container's box were sized to only its resting-visible height. The fix
 * (§5.3's option 2, not the poorly-supported `overflow: clip visible`): the container's inline
 * `height` stays pinned to the RESTING visible height (so `07-testing.md §3.1`'s fit invariant is
 * unaffected — that is the footprint other layout accounts for), and a `padding` pads the SCROLLPORT
 * (padding IS inside the padding edge, which is what `overflow != visible` uses as its clip/scroll
 * boundary) out far enough that nothing this strip ever paints falls outside it. Nothing is
 * clipped; the horizontal scroll still works.
 *
 * [Fix, "in-play strips under-visible"] Each card is now bottom-anchored — the same `frame` +
 * `shift` split `DrawDiscardPiles.tsx`/`.css` use for the piles (`bottomOverflow.ts`'s own
 * contract: `translateY(0)` = fully visible, flush with the anchor line; `translateY(hiddenPx)`
 * hides exactly that much). `.hud-event-cards__card` is the FRAME — a flex item pinned to
 * `frameHeight` (the resting footprint, `overflow: visible`) so the row's own layout height keeps
 * matching the container's declared `height`. `.hud-event-cards__card-shift` is the SHIFT —
 * `position: absolute; bottom: 0` inside the frame, carrying the `translateY`, exactly like
 * `.hud-draw-discard__shift`.
 *
 * The padding twist: unlike the piles (no scroll wrapper, `overflow: visible` all the way),
 * `clusterHover` here needs to show MORE of the card than `rest` — the frame's bottom-anchored
 * clip window has to extend upward, past the frame's own (rest-sized) top edge, or the extra
 * sliver `clusterHover` reveals gets clipped by the container's own box. That is `padding-TOP`,
 * not `padding-bottom` — the old top-anchored code's `padding-bottom` accommodated a downward
 * push that no longer happens once the card is bottom-anchored (anything past the anchor line is
 * off-screen either way, clipped or not — nothing needs protecting there). The amount is exactly
 * the extra visible height `clusterHover` needs over `rest`:
 * `visiblePx(h, IN_PLAY_OVERFLOW, 'clusterHover') - frameHeight`.
 */
import { useRef, useState } from 'react'
import type { PointerEvent as ReactPointerEvent } from 'react'
import type { CardId } from '../../engine/types'
import { useGameStore } from '../../state/gameStore'
import { useUiScale } from '../../state/uiScale'
import { Card } from '../common/Card'
import { inPlayCardWidthPx } from '../common/bottomCardSizes'
import { CARD_ASPECT } from '../common/cardGeometry'
import { IN_PLAY_OVERFLOW, hiddenPx, visiblePx } from '../common/bottomOverflow'
import type { OverflowState } from '../common/bottomOverflow'
import { useCardSelection } from '../common/useCardSelection'
import { useClusterLift } from '../common/useClusterLift'
import { SELECT_PRESS_MS, useLongPressHover } from '../common/useLongPressHover'
import './EventCardsInPlay.css'

export function EventCardsInPlay() {
  const eventCardsInPlay = useGameStore((s) => s.localPlayer.eventCardsInPlay)
  const uiScale = useUiScale()
  const cardWidth = inPlayCardWidthPx(
    typeof window === 'undefined' ? 1280 : window.innerWidth,
    typeof window === 'undefined' ? 720 : window.innerHeight,
    uiScale,
  )
  const cardHeight = Math.round(cardWidth * CARD_ASPECT)

  const containerRef = useRef<HTMLDivElement | null>(null)
  const [hovered, setHovered] = useState(false)
  const { toggle, isSelected } = useCardSelection(containerRef)

  // [Iteration 14, M9 — 05 §4] Touch, from the same three shared pieces the hand uses, so the ask's
  // *"press+hold on mobile"* for an in-play card is literally the same code path as for a hand
  // card (README commitment 3). Tap the strip to lift it, tap again or outside to drop it; hold a
  // card for `SELECT_PRESS_MS` to open the prominent display; a tap on a card selects nothing
  // (hazard H5). None of it is reachable for `pointerType === 'mouse'`.
  const clusterLift = useClusterLift<ReactPointerEvent<HTMLDivElement>>({
    containerRef,
    onTap: () => setHovered((prev) => !prev),
    onDismiss: () => setHovered(false),
  })
  const pressedCardRef = useRef<{ pointerId: number; id: CardId } | null>(null)
  const longPressSelect = useLongPressHover<ReactPointerEvent<HTMLDivElement>>({
    pressMs: SELECT_PRESS_MS,
    onHoverStart: (e) => {
      const pressed = pressedCardRef.current
      if (pressed === null || pressed.pointerId !== e.pointerId) return
      toggle(pressed.id)
      clusterLift.cancelTap()
    },
    // ⚠ Deliberate no-op — a selection must persist past the pointerup this hook retracts on. See
    // `CardHand`'s copy of this comment and 05 §4.2; do not "fix" the hook.
    onHoverEnd: () => {},
  })
  const lastPointerTypeRef = useRef<string>('mouse')

  const state: OverflowState = hovered ? 'clusterHover' : 'rest'
  // The strip's own on-screen footprint — fixed at the RESTING visible height regardless of hover
  // state, exactly like every other bottom-HUD cluster (02-architecture.md §3.3): the layout this
  // contributes to is never sized from the transient, hover-only `clusterHover` amount.
  const frameHeight = visiblePx(cardHeight, IN_PLAY_OVERFLOW, 'rest')
  // Hazard H3's fix, bottom-anchored variant — see this file's header. `clusterHover` reveals MORE
  // of the card than `rest`, so the room it needs sits ABOVE the frame's fixed footprint: the extra
  // visible height `clusterHover` needs beyond `rest`.
  const topPad = visiblePx(cardHeight, IN_PLAY_OVERFLOW, 'clusterHover') - frameHeight

  return (
    <div
      ref={containerRef}
      className="hud-event-cards"
      aria-label="Event cards in play"
      style={{ height: frameHeight, paddingTop: topPad }}
      onPointerEnter={(e) => {
        // Mouse-gated (H6): a touch `pointerenter` fires at the instant of contact, which would
        // lift on finger-down and drop on finger-up, cancelling out the tap toggle below.
        if (e.pointerType === 'mouse') setHovered(true)
      }}
      onPointerLeave={(e) => {
        if (e.pointerType === 'mouse') setHovered(false)
        clusterLift.onPointerLeave(e)
      }}
      onPointerDown={clusterLift.onPointerDown}
      onPointerMove={clusterLift.onPointerMove}
      onPointerUp={clusterLift.onPointerUp}
      onPointerCancel={clusterLift.onPointerCancel}
    >
      <div className="hud-event-cards__row">
        {eventCardsInPlay.map((id) => {
          const selected = isSelected(id)
          return (
            <div
              key={id}
              className="hud-event-cards__card"
              style={{ height: frameHeight }}
              onPointerDown={(e) => {
                lastPointerTypeRef.current = e.pointerType
                pressedCardRef.current = { pointerId: e.pointerId, id }
                longPressSelect.onPointerDown(e)
              }}
              onPointerMove={longPressSelect.onPointerMove}
              onPointerUp={longPressSelect.onPointerUp}
              onPointerCancel={longPressSelect.onPointerCancel}
              onPointerLeave={longPressSelect.onPointerLeave}
              onClick={() => {
                // H5 / 05 §4.3 — a touch tap lifts the strip; it must not also select. The
                // `'mouse'` default keeps a synthetic/keyboard click selecting.
                if (lastPointerTypeRef.current === 'mouse') toggle(id)
              }}
            >
              <div
                className="hud-event-cards__card-shift"
                style={{ transform: `translateY(${hiddenPx(cardHeight, IN_PLAY_OVERFLOW, state)}px)` }}
              >
                <Card
                  id={id}
                  width={cardWidth}
                  enlargeOnHover={false}
                  forceEnlarged={selected}
                  enlargeAnchor="prompt"
                />
              </div>
            </div>
          )
        })}
      </div>
    </div>
  )
}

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
 * Hazard H3 (`.../04 §5.3`): `.hud-event-cards` is this centre cluster's own horizontal scroll
 * container (`overflow-x: auto`, moved here from the old bar's `.hud-bottom-bar` — the ONLY cluster
 * member that can grow without bound, unlike the hand/piles' fixed counts). `overflow-x: auto`
 * forces `overflow-y` to compute non-`visible` too (CSS Overflow), which would CLIP the deliberate
 * bottom overflow if the container's box were sized to only its resting-visible height. The fix
 * (§5.3's option 2, not the poorly-supported `overflow: clip visible`): the container's inline
 * `height` stays pinned to the RESTING visible height (so `07-testing.md §3.1`'s fit invariant is
 * unaffected — that is the footprint other layout accounts for), and a `padding-bottom` equal to
 * `hiddenPx(h, IN_PLAY_OVERFLOW, 'clusterHover')` — the largest hidden amount any state in this
 * strip actually produces — pads the SCROLLPORT (padding IS inside the padding edge, which is what
 * `overflow != visible` uses as its clip/scroll boundary) out far enough that nothing this strip
 * ever paints falls outside it. Nothing is clipped; the horizontal scroll still works.
 */
import { useRef, useState } from 'react'
import { useGameStore } from '../../state/gameStore'
import { useUiScale } from '../../state/uiScale'
import { Card } from '../common/Card'
import { inPlayCardWidthPx } from '../common/bottomCardSizes'
import { CARD_ASPECT } from '../common/cardGeometry'
import { IN_PLAY_OVERFLOW, hiddenPx, visiblePx } from '../common/bottomOverflow'
import type { OverflowState } from '../common/bottomOverflow'
import { useCardSelection } from '../common/useCardSelection'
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

  const state: OverflowState = hovered ? 'clusterHover' : 'rest'
  // The strip's own on-screen footprint — fixed at the RESTING visible height regardless of hover
  // state, exactly like every other bottom-HUD cluster (02-architecture.md §3.3): the layout this
  // contributes to is never sized from the transient, hover-only `clusterHover` amount.
  const frameHeight = visiblePx(cardHeight, IN_PLAY_OVERFLOW, 'rest')
  // Hazard H3's fix — see this file's header. `clusterHover` produces the largest hidden amount
  // this strip's `translateY` ever needs room for, so it — not `rest` — sizes the pad.
  const scrollPad = hiddenPx(cardHeight, IN_PLAY_OVERFLOW, 'clusterHover')

  return (
    <div
      ref={containerRef}
      className="hud-event-cards"
      aria-label="Event cards in play"
      style={{ height: frameHeight, paddingBottom: scrollPad }}
      onPointerEnter={() => setHovered(true)}
      onPointerLeave={() => setHovered(false)}
    >
      <div className="hud-event-cards__row">
        {eventCardsInPlay.map((id) => {
          const selected = isSelected(id)
          return (
            <div
              key={id}
              className="hud-event-cards__card"
              style={{ transform: `translateY(${hiddenPx(cardHeight, IN_PLAY_OVERFLOW, state)}px)` }}
              onClick={() => toggle(id)}
            >
              <Card
                id={id}
                width={cardWidth}
                enlargeOnHover={false}
                forceEnlarged={selected}
                enlargeAnchor="prompt"
              />
            </div>
          )
        })}
      </div>
    </div>
  )
}

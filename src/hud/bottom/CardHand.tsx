/**
 * The local player's hand (docs .../iteration2/03-cards-and-hand.md §3, reworked). No
 * longer a screen-centered MTG-Arena overlay — the hand now lives INLINE in
 * `BottomBar`'s right cluster, its own dedicated slot between `<EventCardsInPlay>` and
 * `<DrawDiscardPiles>` (see `BottomBar.tsx`). It is compact and heavily overlapped, not
 * meant to be readable at rest or on hover.
 *
 * Two discrete geometry states, driven by CSS transitions on `transform` (no
 * per-frame React), computed by the pure `../common/handLayout.ts`:
 *  - Rest: cards heavily overlap (`handRestStep`), fan capped to ~8vw
 *    (`handMaxFanWidthPx`) — only a thin sliver of each card shows.
 *  - Hand-hovered (pointer anywhere in the hand region): a LITTLE more spread
 *    (`handHoverStep`) — still overlapping, not a full reveal.
 *
 * Iteration 3 (docs .../iteration3/04-cards-and-hand.md D2): both `.hud-hand` (the
 * flex slot in BottomBar's right cluster) and `.hud-hand__fan` are sized from
 * `handContainerWidth` — the REST step only, regardless of hover — so this hand's flex
 * footprint never changes and never reflows `<EventCardsInPlay>`/`<DrawDiscardPiles>`.
 * On hover, only the per-card `translateX` (fed by `handHoverStep`) grows, spreading
 * the fan symmetrically about its own center and overflowing the fixed box (CSS
 * `overflow: visible`) rather than growing it.
 *
 * Enlarging is no longer hover-driven at all. Clicking a card sets
 * `uiStore.selectedCardId`, which renders PERSISTENTLY (until a different card is
 * clicked, or the user clicks away) via `<Card forceEnlarged>` — reusing `<Card>`'s
 * existing portal-enlarge presentation rather than building a second one. Clicking the
 * same card again, or anywhere outside the hand (and outside the enlarged portal
 * itself), clears the selection.
 *
 * TODO(future): dragging a card from the hand onto the map is the DnD seam described in
 * docs .../04-main-viewport.md §5.4 — intentionally NOT built this iteration.
 */
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import type { PointerEvent as ReactPointerEvent } from 'react'
import type { CardId } from '../../engine/types'
import { useGameStore } from '../../state/gameStore'
import { useUiStore } from '../../state/uiStore'
import { useUiScale, scaledPx } from '../../state/uiScale'
import { Card } from '../common/Card'
import { useLongPressHover } from '../common/useLongPressHover'
import {
  DEFAULT_HAND_CONFIG,
  computeHandLayout,
  handCardHeight,
  handContainerWidth,
  handHoverStep,
  handMaxFanWidthPx,
  handRestStep,
} from '../common/handLayout'
import type { HandLayoutConfig } from '../common/handLayout'
import './CardHand.css'

function useHandConfig(): HandLayoutConfig {
  const [viewportWidth, setViewportWidth] = useState(() =>
    typeof window === 'undefined' ? 1280 : window.innerWidth,
  )
  const uiScale = useUiScale()

  useEffect(() => {
    const onResize = () => setViewportWidth(window.innerWidth)
    window.addEventListener('resize', onResize)
    return () => window.removeEventListener('resize', onResize)
  }, [])

  return useMemo(
    () => ({
      ...DEFAULT_HAND_CONFIG,
      /* Iteration 13, M7 (doc 03 §2.5): scale the hand card width at the point of use, leaving
         the constant unchanged so its documentation value ("what it is at 1×") is preserved. */
      cardWidth: scaledPx(DEFAULT_HAND_CONFIG.cardWidth, uiScale),
      maxFanWidthPx: handMaxFanWidthPx(viewportWidth),
    }),
    [viewportWidth, uiScale],
  )
}

export function CardHand() {
  const hand = useGameStore((s) => s.localPlayer.hand)
  const cfg = useHandConfig()

  const selectedCardId = useUiStore((s) => s.selectedCardId)
  const setSelectedCardId = useUiStore((s) => s.setSelectedCardId)

  const [handHovered, setHandHovered] = useState(false)
  const containerRef = useRef<HTMLDivElement | null>(null)

  // [Iteration 13, M5] The fan's hover state, above, already fires natively on
  // `onPointerEnter`/`onPointerLeave` for a mouse — unchanged. This hook adds the gated
  // touch/pen trigger (long press, cancelled by a drag past `CLICK_TRAVEL_THRESHOLD_PX` — H5)
  // that calls the SAME `setHandHovered` callback the container already has.
  const longPressHover = useLongPressHover<ReactPointerEvent<HTMLDivElement>>({
    onHoverStart: () => setHandHovered(true),
    onHoverEnd: () => setHandHovered(false),
  })
  const handleHandPointerLeave = (e: ReactPointerEvent<HTMLDivElement>) => {
    setHandHovered(false)
    longPressHover.onPointerLeave(e)
  }

  const restStep = handRestStep(hand.length, cfg)
  const hoverStep = handHoverStep(hand.length, cfg)
  const step = handHovered ? hoverStep : restStep
  const cardHeightPx = handCardHeight(cfg)

  // Container/slot width: derived from the REST step only (handContainerWidth never
  // takes hover state as input) — the fan span plus one card width so the outermost
  // cards' halves aren't clipped. Applied to BOTH `.hud-hand` (the fixed flex slot) and
  // `.hud-hand__fan` below, in EVERY interaction state, so this never changes on
  // hover. The hovered fan's larger per-card `translateX` (from `step` above) then
  // overflows this fixed box symmetrically instead of growing it — fixing the bug
  // where hovering the hand used to reflow BottomBar's EventCardsInPlay/
  // DrawDiscardPiles siblings sideways (Iteration 3 D2).
  const containerWidth = handContainerWidth(hand.length, cfg)

  const clickCard = useCallback(
    (id: CardId) => {
      setSelectedCardId(selectedCardId === id ? null : id)
    },
    [selectedCardId, setSelectedCardId],
  )

  // Click-away dismiss: a pointerdown anywhere outside this hand's own container AND
  // outside the (portaled, elsewhere-in-the-DOM) enlarged card clears the selection.
  useEffect(() => {
    if (selectedCardId === null) return
    const onPointerDown = (e: PointerEvent) => {
      const target = e.target as Node | null
      if (!target) return
      if (containerRef.current?.contains(target)) return
      if (target instanceof Element && target.closest('.hud-card-enlarged')) return
      setSelectedCardId(null)
    }
    document.addEventListener('pointerdown', onPointerDown)
    return () => document.removeEventListener('pointerdown', onPointerDown)
  }, [selectedCardId, setSelectedCardId])

  return (
    <div
      ref={containerRef}
      className="hud-hand"
      role="group"
      aria-label={`Hand (${hand.length} cards)`}
      style={{ width: containerWidth }}
      onPointerEnter={() => setHandHovered(true)}
      onPointerLeave={handleHandPointerLeave}
      onPointerDown={longPressHover.onPointerDown}
      onPointerMove={longPressHover.onPointerMove}
      onPointerUp={longPressHover.onPointerUp}
      onPointerCancel={longPressHover.onPointerCancel}
    >
      <div
        className="hud-hand__fan"
        style={{ width: containerWidth, height: Math.round(cardHeightPx) }}
      >
        {hand.map((id, i) => {
          const layout = computeHandLayout(hand.length, i, cfg, step)
          const isSelected = selectedCardId === id

          return (
            <div
              key={id}
              className={`hud-hand__card${isSelected ? ' hud-hand__card--selected' : ''}`}
              style={{
                transform: `translate(calc(-50% + ${layout.translateX}px), -50%) rotate(${layout.rotateDeg}deg)`,
                zIndex: layout.zIndex,
              }}
              onClick={() => clickCard(id)}
            >
              <Card
                id={id}
                width={cfg.cardWidth}
                enlargeOnHover={false}
                forceEnlarged={isSelected}
                className="hud-hand__card-inner"
              />
            </div>
          )
        })}
      </div>
    </div>
  )
}

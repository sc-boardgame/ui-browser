/**
 * The general card component (docs .../05-component-specs.md §4.1): renders a small
 * in-context PREVIEW and, on hover/focus, an ENLARGED overlay at full quality
 * positioned to stay on-screen. This is the ONE place that owns preview + enlarge +
 * on-demand load — the hand, event-cards-in-play, and discard all reuse it.
 *
 * - Preview: small `<img>`, `loading="lazy"` + `decoding="async"`, gated by
 *   useCardImage's IntersectionObserver so off-screen/collapsed-hand cards don't load.
 * - Enlarge: on `pointerenter` (short delay) or `focus` (immediate, for a11y), prefetch
 *   the full-res asset and portal a full-quality `<img>` into the shared z-hud-pop
 *   layer, clamped on-screen via cardPosition.ts. Collapses on `pointerleave`
 *   (short delay, cancelled if the pointer moves onto the enlarged overlay itself) or
 *   `blur`.
 * - Hover/enlarge state is driven through uiStore (`hoveredCardId`/`enlargedCardId`)
 *   per the frozen contract.
 * - `enlargeOnHover={false}` (default true) suppresses ONLY this built-in portal-enlarge
 *   — for callers (CardHand, see .../iteration2/03-cards-and-hand.md §3.3) that drive
 *   their own larger-in-place presentation instead, so a card is never double-enlarged
 *   (once via this portal, once via the caller's own transform). `hoveredCardId` is
 *   still tracked either way.
 * - `forceEnlarged` (Iteration 2 rework): an externally-driven enlarge, independent of
 *   the shared `enlargedCardId` store field — CardHand passes this (rather than relying
 *   on hover) so a CLICKED hand card gets the same portal presentation, but persistent
 *   (stays open until the caller flips the prop back), and without stealing the global
 *   hover-enlarge slot from every other `<Card>` on screen. Still the ONE preview/
 *   enlarge/load path — this just adds a second trigger for the same portal.
 */
import { useCallback, useEffect, useRef, useState } from 'react'
import { cardImageSizing } from './cardSrcSet'
import type { PointerEvent as ReactPointerEvent } from 'react'
import type { CardId } from '../../engine/types'
import { useGameStore } from '../../state/gameStore'
import { useUiStore } from '../../state/uiStore'
import { useCardImage } from './useCardImage'
import { CardEnlargedOverlay } from './CardEnlargedOverlay'
import type { CardEnlargeAnchor } from './CardEnlargedOverlay'
import { CARD_ASPECT } from './cardGeometry'
import { cardFace } from './cardFace'
import { CardPlaceholderFace } from './CardPlaceholderFace'
import { useLongPressHover } from './useLongPressHover'
import './Card.css'

export interface CardProps {
  id: CardId
  /** Preview width in px; height is derived from the card's native aspect ratio. */
  width?: number
  className?: string
  /** Set false to suppress this component's own built-in hover/focus portal-enlarge —
   * see the header comment. Default true. */
  enlargeOnHover?: boolean
  /** Externally-driven enlarge (e.g. CardHand's click-to-select) — see the header
   * comment. Default false. Independent of hover/focus and of `enlargedCardId`. */
  forceEnlarged?: boolean
  /**
   * Where the enlarged overlay goes. `'preview'` (default) is the pre-existing behaviour every
   * shipped call site has — centred on this preview, biased to the top of the viewport, clamped
   * on-screen. `'stagingBelow'` pins it into the free band left of and below the Staging panel
   * instead, and sizes it to that band — for a card previewed inside the right-hand Inventory
   * panel, where the top anchor covers the very grid being browsed (reported live). `'prompt'`
   * (iteration 14, M8) is a FIXED rect, independent of this preview entirely — for the hand and
   * the in-play strips, where the "prominent display" must land in the same place regardless of
   * which card was clicked (previously it slid a little with the preview it grew from). See
   * `cardEnlargeAnchor.ts` for all three.
   */
  enlargeAnchor?: CardEnlargeAnchor
}

const ENLARGE_DELAY_MS = 130
const COLLAPSE_DELAY_MS = 100

export function Card({
  id,
  width = 64,
  className,
  enlargeOnHover = true,
  forceEnlarged = false,
  enlargeAnchor = 'preview',
}: CardProps) {
  const cardDef = useGameStore((s) => s.catalog.cards[id])
  const setHoveredCardId = useUiStore((s) => s.setHoveredCardId)
  const enlargedCardId = useUiStore((s) => s.enlargedCardId)
  const setEnlargedCardId = useUiStore((s) => s.setEnlargedCardId)

  const previewRef = useRef<HTMLDivElement | null>(null)
  const [rect, setRect] = useState<{
    left: number
    top: number
    width: number
    height: number
  } | null>(null)
  const enlargeTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined)
  const collapseTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined)

  const { setRef: setImgRef, loaded, prefetch } = useCardImage(cardDef?.art)

  const isEnlarged = forceEnlarged || enlargedCardId === id

  const openEnlarge = useCallback(() => {
    const el = previewRef.current
    if (!el) return
    const r = el.getBoundingClientRect()
    setRect({ left: r.left, top: r.top, width: r.width, height: r.height })
    setEnlargedCardId(id)
  }, [id, setEnlargedCardId])

  const clearHoveredIfMine = useCallback(() => {
    if (useUiStore.getState().hoveredCardId === id) setHoveredCardId(null)
  }, [id, setHoveredCardId])

  const closeEnlargeIfMine = useCallback(() => {
    if (useUiStore.getState().enlargedCardId === id) setEnlargedCardId(null)
  }, [id, setEnlargedCardId])

  const cancelTimers = () => {
    clearTimeout(enlargeTimer.current)
    clearTimeout(collapseTimer.current)
  }

  const handlePointerEnter = () => {
    setHoveredCardId(id)
    prefetch()
    if (!enlargeOnHover) return
    clearTimeout(collapseTimer.current)
    enlargeTimer.current = setTimeout(openEnlarge, ENLARGE_DELAY_MS)
  }

  const handlePointerLeave = () => {
    clearTimeout(enlargeTimer.current)
    collapseTimer.current = setTimeout(() => {
      clearHoveredIfMine()
      closeEnlargeIfMine()
    }, COLLAPSE_DELAY_MS)
  }

  // The portaled overlay sits elsewhere in the DOM; re-entering it should cancel a
  // pending collapse the same way re-entering the preview would.
  const handleOverlayPointerEnter = () => {
    clearTimeout(collapseTimer.current)
  }

  const handleFocus = () => {
    setHoveredCardId(id)
    prefetch()
    cancelTimers()
    if (enlargeOnHover) openEnlarge()
  }
  const handleBlur = () => {
    clearHoveredIfMine()
    closeEnlargeIfMine()
  }

  useEffect(() => cancelTimers, [])

  // [Iteration 13, M5] Touch/pen has no hover — `handlePointerEnter`/`handlePointerLeave` above
  // already fire natively on `onPointerEnter`/`onPointerLeave` for a mouse, unchanged. This hook
  // adds a SECOND, gated trigger for `pointerType !== 'mouse'`: after a long press (not a quick
  // tap, and not a drag past `CLICK_TRAVEL_THRESHOLD_PX` — H5), it calls the SAME two callbacks.
  const longPressHover = useLongPressHover<ReactPointerEvent<HTMLDivElement>>({
    onHoverStart: handlePointerEnter,
    onHoverEnd: handlePointerLeave,
  })
  // `onPointerLeave` already exists below for the native (mouse, and touch's own trailing-leave)
  // path — composed rather than replaced, so a `pointercancel` with no trailing leave (the
  // reliability gap this milestone exists for) still retracts via the hook's own `onPointerLeave`.
  const handlePointerLeaveCombined = (e: ReactPointerEvent<HTMLDivElement>) => {
    handlePointerLeave()
    longPressHover.onPointerLeave(e)
  }

  // `forceEnlarged` bypasses the hover/focus timers entirely — capture the preview's
  // rect the moment it flips on (mirrors `openEnlarge`'s own rect capture) so the
  // portal has something to position against. No cleanup needed on the way back to
  // false: `isEnlarged` going false just stops rendering the portal.
  useEffect(() => {
    if (!forceEnlarged) return
    const el = previewRef.current
    if (!el) return
    const r = el.getBoundingClientRect()
    setRect({ left: r.left, top: r.top, width: r.width, height: r.height })
  }, [forceEnlarged, id])

  if (!cardDef) return null

  // A card with no art (live projection, doc 01 §1.6) renders a data-driven placeholder face
  // instead of an <img> — and, crucially, never enqueues an image load (useCardImage is a no-op
  // when its src is undefined, and the loading <img> below is simply not rendered).
  const face = cardFace(cardDef)

  const heightPx = Math.round(width * CARD_ASPECT)

  return (
    <div
      ref={previewRef}
      className={`hud-card${className ? ` ${className}` : ''}`}
      style={{ width, height: heightPx }}
      tabIndex={0}
      role="img"
      aria-label={cardDef.name}
      onPointerEnter={handlePointerEnter}
      onPointerLeave={handlePointerLeaveCombined}
      onPointerDown={longPressHover.onPointerDown}
      onPointerMove={longPressHover.onPointerMove}
      onPointerUp={longPressHover.onPointerUp}
      onPointerCancel={longPressHover.onPointerCancel}
      onFocus={handleFocus}
      onBlur={handleBlur}
    >
      {face.kind === 'art' ? (
        <>
          {/* Lightweight placeholder while the on-demand full asset loads/decodes. */}
          <div
            className={`hud-card__placeholder${loaded ? ' hud-card__placeholder--hidden' : ''}`}
          />
          <img
            ref={setImgRef}
            src={loaded ? face.src : undefined}
            // The preview is the small end of the range: a 40-100px box drawing a card committed at
            // print resolution. `srcset` + a `sizes` equal to this card's OWN rendered width lets
            // the browser take the 256w or 512w variant instead — see `cardSrcSet.ts`. Omitted
            // entirely (both attributes) for anything that is not a card asset, so a placeholder or
            // an art override outside `/assets/cards` behaves exactly as before.
            {...(loaded ? cardImageSizing(face.src, width) : {})}
            alt={face.name}
            loading="lazy"
            decoding="async"
            className={`hud-card__img${loaded ? ' hud-card__img--loaded' : ''}`}
          />
        </>
      ) : (
        <CardPlaceholderFace face={face} />
      )}
      {isEnlarged && (
        <CardEnlargedOverlay
          id={id}
          anchor={enlargeAnchor}
          previewRect={rect}
          onPointerEnter={handleOverlayPointerEnter}
          onPointerLeave={handlePointerLeave}
        />
      )}
    </div>
  )
}

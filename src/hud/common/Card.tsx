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
import { createPortal } from 'react-dom'
import type { CardId } from '../../engine/types'
import { useGameStore } from '../../state/gameStore'
import { useUiStore } from '../../state/uiStore'
import { usePopLayer } from './popLayerContext'
import { useCardImage } from './useCardImage'
import { computeEnlargedPosition } from './cardPosition'
import { CARD_ASPECT } from './cardGeometry'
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
}

const ENLARGE_DELAY_MS = 130
const COLLAPSE_DELAY_MS = 100
const ENLARGED_WIDTH_FRACTION = 0.24
const ENLARGED_MAX_WIDTH = 340
const ENLARGED_MIN_WIDTH = 220
/**
 * Upward bias (Iteration 3, docs .../iteration3/04-cards-and-hand.md D1) applied to
 * EVERY enlarged overlay — both the hover-enlarge and the click `forceEnlarged` (hand)
 * trigger, since both render through the same `computeEnlargedStyle` call below — so
 * the big card floats clear of the bottom bar / lower play area instead of centering
 * directly over a preview that often sits low on screen (hand, event cards, discard).
 * Expressed as a fraction of the enlarged card's own (responsive) height, fed into
 * `cardPosition.ts`'s `liftPx` param, rather than a fixed px literal, so it scales with
 * `ENLARGED_WIDTH_FRACTION` instead of drifting out of proportion at other viewport
 * sizes. `computeEnlargedPosition` still clamps fully on-screen, so this only biases
 * the box upward within that range — a card near the top never gets pushed off-screen.
 */
const ENLARGED_LIFT_FRACTION = 0.35

export function Card({
  id,
  width = 64,
  className,
  enlargeOnHover = true,
  forceEnlarged = false,
}: CardProps) {
  const cardDef = useGameStore((s) => s.catalog.cards[id])
  const setHoveredCardId = useUiStore((s) => s.setHoveredCardId)
  const enlargedCardId = useUiStore((s) => s.enlargedCardId)
  const setEnlargedCardId = useUiStore((s) => s.setEnlargedCardId)
  const popLayer = usePopLayer()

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

  const heightPx = Math.round(width * CARD_ASPECT)
  const enlargedWidth = clamp(
    window.innerWidth * ENLARGED_WIDTH_FRACTION,
    ENLARGED_MIN_WIDTH,
    ENLARGED_MAX_WIDTH,
  )
  const enlargedHeight = Math.round(enlargedWidth * CARD_ASPECT)

  return (
    <div
      ref={previewRef}
      className={`hud-card${className ? ` ${className}` : ''}`}
      style={{ width, height: heightPx }}
      tabIndex={0}
      role="img"
      aria-label={cardDef.name}
      onPointerEnter={handlePointerEnter}
      onPointerLeave={handlePointerLeave}
      onFocus={handleFocus}
      onBlur={handleBlur}
    >
      {/* Lightweight placeholder while the on-demand full asset loads/decodes. */}
      <div className={`hud-card__placeholder${loaded ? ' hud-card__placeholder--hidden' : ''}`} />
      <img
        ref={setImgRef}
        src={loaded ? cardDef.art : undefined}
        alt={cardDef.name}
        loading="lazy"
        decoding="async"
        className={`hud-card__img${loaded ? ' hud-card__img--loaded' : ''}`}
      />
      {isEnlarged &&
        rect &&
        popLayer &&
        createPortal(
          <div
            className="hud-card-enlarged"
            style={computeEnlargedStyle(rect, enlargedWidth, enlargedHeight)}
            onPointerEnter={handleOverlayPointerEnter}
            onPointerLeave={handlePointerLeave}
          >
            <img src={cardDef.art} alt={cardDef.name} decoding="async" />
          </div>,
          popLayer,
        )}
    </div>
  )
}

function computeEnlargedStyle(
  rect: { left: number; top: number; width: number; height: number },
  width: number,
  height: number,
) {
  const pos = computeEnlargedPosition(
    rect,
    { width: window.innerWidth, height: window.innerHeight },
    { width, height },
    undefined,
    height * ENLARGED_LIFT_FRACTION,
  )
  return { left: pos.left, top: pos.top, width, height }
}

function clamp(value: number, min: number, max: number): number {
  return Math.min(Math.max(value, min), max)
}

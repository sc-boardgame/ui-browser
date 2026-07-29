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
import { stagingBelowEnlargedRect } from './cardEnlargeAnchor'
import { CARD_ASPECT } from './cardGeometry'
import { cardFace } from './cardFace'
import type { CardFacePlaceholder } from './cardFace'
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
   * panel, where the top anchor covers the very grid being browsed (reported live). See
   * `cardEnlargeAnchor.ts` for both.
   */
  enlargeAnchor?: 'preview' | 'stagingBelow'
}

const ENLARGE_DELAY_MS = 130
const COLLAPSE_DELAY_MS = 100
const ENLARGED_WIDTH_FRACTION = 0.24
const ENLARGED_MAX_WIDTH = 340
const ENLARGED_MIN_WIDTH = 220
/**
 * Top-anchor bias (Iteration 3.1, docs .../iteration3.1/README.md Stream D2) applied to
 * EVERY enlarged overlay — both the hover-enlarge and the click `forceEnlarged` (hand)
 * trigger, since both render through the same `computeEnlargedStyle` call below — so
 * the big card floats near the TOP of the viewport instead of centering directly over
 * a preview that usually sits low on screen (hand, event cards, discard), which was
 * covering the lower play-area UI beneath it.
 *
 * The Iteration-3 attempt (D1) lifted by a fraction of the enlarged card's OWN height
 * (~0.35 * ~470px ~= 165px) and was visibly ineffective: for a preview near the bottom
 * of the screen, `computeEnlargedPosition`'s un-lifted "ideal" (preview-centered) top
 * already lands well past the clamp's bottom-anchored max, and a lift of that modest,
 * card-relative size still isn't enough to pull the ideal top back under that max — so
 * the clamp keeps winning and the box stays pinned low, unchanged in practice.
 *
 * Scaling the lift by the VIEWPORT height instead (rather than a bigger card-relative
 * magic number) is robust regardless of card size, preview position, or viewport size:
 * subtracting `window.innerHeight * ENLARGED_TOP_ANCHOR_FRACTION` (1 = the full
 * viewport height) from the ideal top always drives it below the clamp's `margin`
 * floor — since the ideal top is at most `viewport.height`, and a full-viewport-height
 * lift always pushes it to <= 0 < margin — so `computeEnlargedPosition`'s existing
 * clamp reliably pins the enlarged card to the TOP margin. A card whose preview is
 * already near the top clamps to the same margin either way (no regression there), and
 * the clamp still guarantees the box never leaves the viewport.
 */
const ENLARGED_TOP_ANCHOR_FRACTION = 1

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

  // A card with no art (live projection, doc 01 §1.6) renders a data-driven placeholder face
  // instead of an <img> — and, crucially, never enqueues an image load (useCardImage is a no-op
  // when its src is undefined, and the loading <img> below is simply not rendered).
  const face = cardFace(cardDef)

  const heightPx = Math.round(width * CARD_ASPECT)
  const enlargedStyle = computeEnlargedStyle(rect, enlargeAnchor)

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
      {face.kind === 'art' ? (
        <>
          {/* Lightweight placeholder while the on-demand full asset loads/decodes. */}
          <div className={`hud-card__placeholder${loaded ? ' hud-card__placeholder--hidden' : ''}`} />
          <img
            ref={setImgRef}
            src={loaded ? face.src : undefined}
            alt={face.name}
            loading="lazy"
            decoding="async"
            className={`hud-card__img${loaded ? ' hud-card__img--loaded' : ''}`}
          />
        </>
      ) : (
        <CardPlaceholderFace face={face} />
      )}
      {isEnlarged &&
        enlargedStyle &&
        popLayer &&
        createPortal(
          <div
            className="hud-card-enlarged"
            style={enlargedStyle}
            onPointerEnter={handleOverlayPointerEnter}
            onPointerLeave={handlePointerLeave}
          >
            {face.kind === 'art' ? (
              <img src={face.src} alt={face.name} decoding="async" />
            ) : (
              <CardPlaceholderFace face={face} />
            )}
          </div>,
          popLayer,
        )}
    </div>
  )
}

/**
 * [PLACEHOLDER] data-driven card face for a `CardDef` with no verified art (live projection,
 * doc 01 §1.6): a card frame showing the printed name and, when present, the printed attack/
 * defense values. Consistent with the repo's `[PLACEHOLDER]` idiom (SlotBox/IconStub). Fills its
 * container so it scales for both the preview and the enlarged portal without its own <img>.
 */
function CardPlaceholderFace({ face }: { face: CardFacePlaceholder }) {
  const hasStats = face.attack != null || face.defense != null
  return (
    <div className="hud-card__face-placeholder" aria-hidden="true">
      <span className="hud-card__face-name">{face.name}</span>
      {hasStats && (
        <span className="hud-card__face-stats">
          {face.attack != null && (
            <span className="hud-card__face-stat hud-card__face-stat--attack">{face.attack}</span>
          )}
          {face.defense != null && (
            <span className="hud-card__face-stat hud-card__face-stat--defense">{face.defense}</span>
          )}
        </span>
      )}
    </div>
  )
}

/**
 * The enlarged overlay's full `{left, top, width, height}`, per anchor — `null` when there is no
 * captured preview rect to position against and the anchor needs one.
 *
 * `'stagingBelow'` needs no preview rect at all (it is pinned to the build layout's own free band,
 * not to the tile it grew from), which is exactly why it is a separate branch rather than another
 * `liftPx`-style bias fed into `computeEnlargedPosition`: the size is part of what it decides, and
 * "put it where the free space is" is not a nudge of "put it over the preview".
 */
function computeEnlargedStyle(
  rect: { left: number; top: number; width: number; height: number } | null,
  anchor: 'preview' | 'stagingBelow',
) {
  if (anchor === 'stagingBelow') {
    return stagingBelowEnlargedRect(window.innerWidth, window.innerHeight)
  }
  if (!rect) return null
  const width = clamp(window.innerWidth * ENLARGED_WIDTH_FRACTION, ENLARGED_MIN_WIDTH, ENLARGED_MAX_WIDTH)
  const height = Math.round(width * CARD_ASPECT)
  const pos = computeEnlargedPosition(
    rect,
    { width: window.innerWidth, height: window.innerHeight },
    { width, height },
    undefined,
    window.innerHeight * ENLARGED_TOP_ANCHOR_FRACTION,
  )
  return { left: pos.left, top: pos.top, width, height }
}

function clamp(value: number, min: number, max: number): number {
  return Math.min(Math.max(value, min), max)
}

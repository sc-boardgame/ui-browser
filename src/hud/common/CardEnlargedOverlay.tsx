/**
 * The enlarged card overlay, on its own — the full-quality card face portalled into the shared
 * `z-hud-pop` layer at a position decided by its `anchor`.
 */
import { createPortal } from 'react-dom'
import { cardImageSizing } from './cardSrcSet'
import type { CardId } from '../../engine/types'
import { useGameStore } from '../../state/gameStore'
import { useUiScaleStore } from '../../state/uiScale'
import { cardFace } from './cardFace'
import { CardPlaceholderFace } from './CardPlaceholderFace'
import { computeEnlargedPosition } from './cardPosition'
import {
  inPlayEnlargedRect,
  promptEnlargedRect,
  stagingBelowEnlargedRect,
} from './cardEnlargeAnchor'
import type { EnlargedRect } from './cardEnlargeAnchor'
import { CARD_ASPECT } from './cardGeometry'
import { previewEnlargedWidth } from './previewEnlargeSize'
import { usePopLayer } from './popLayerContext'
import './Card.css'

/**
 * Where the overlay goes. `'preview'` centres it on the preview it grew from, biased to the top
 * of the viewport and clamped on-screen (`cardPosition.ts`) — right for previews that sit LOW
 * (the discard, `ResourceModal`, `EventCardTray`, the combat surfaces).
 */
export type CardEnlargeAnchor = 'preview' | 'stagingBelow' | 'prompt' | 'inPlay' | 'eventTray'

/** A preview's on-screen rect, the `'preview'` anchor's input. */
export interface PreviewRect {
  left: number
  top: number
  width: number
  height: number
}

/**
 * Top-anchor bias applied to every `'preview'`-anchored overlay — both the hover-enlarge and the
 * click `forceEnlarged` (hand) trigger — so the big card floats near the TOP of the viewport
 * instead of centring directly over a preview that usually sits low on screen, which was
 * covering the lower play-area UI beneath it.
 */
const ENLARGED_TOP_ANCHOR_FRACTION = 1

/**
 * The overlay's full `{left, top, width, height}` for an anchor — `null` when the `'preview'`
 * anchor has no captured rect to position against yet.
 */
const EVENT_TRAY_STYLE: { width?: number } = {}

function enlargedStyleFor(anchor: CardEnlargeAnchor, previewRect: PreviewRect | null | undefined) {
  if (anchor === 'stagingBelow')
    return stagingBelowEnlargedRect(window.innerWidth, window.innerHeight)
  if (anchor === 'prompt' || anchor === 'inPlay') {
    return (anchor === 'prompt' ? promptEnlargedRect : inPlayEnlargedRect)(
      window.innerWidth,
      window.innerHeight,
      useUiScaleStore.getState().scale,
    )
  }
  // Placed by Card.css, which knows how much room the phase strip and the action bar leave.
  if (anchor === 'eventTray') return EVENT_TRAY_STYLE
  if (!previewRect) return null
  const width = previewEnlargedWidth(window.innerWidth, window.innerHeight)
  const height = Math.round(width * CARD_ASPECT)
  const pos = computeEnlargedPosition(
    previewRect,
    { width: window.innerWidth, height: window.innerHeight },
    { width, height },
    undefined,
    window.innerHeight * ENLARGED_TOP_ANCHOR_FRACTION,
  )
  return { left: pos.left, top: pos.top, width, height }
}

/* `clamp` lived here for the `'preview'` width computation only; it moved to
   `previewEnlargeSize.ts` along with that computation and has no other caller in this file. */

/**
 * Renders nothing (not an empty portal) when the card isn't in the catalog, when there is no pop
 * layer mounted, or when a `'preview'`-anchored call has no rect yet — every one of those is a
 * "there is honestly nothing to show" case, not an error.
 */
export function CardEnlargedOverlay({
  id,
  anchor = 'preview',
  previewRect,
  rect,
  onPointerEnter,
  onPointerLeave,
  onClick,
  passThrough = false,
}: {
  id: CardId
  anchor?: CardEnlargeAnchor
  /** Required by the `'preview'` anchor; ignored by `'stagingBelow'`. */
  previewRect?: PreviewRect | null
  /**
   * An explicit rect, in px. When provided it WINS over `anchor`/ `previewRect` — neither is
   * consulted.
   */
  rect?: EnlargedRect
  onPointerEnter?: () => void
  onPointerLeave?: () => void
  /**
   * Clicking the enlarged card itself. `undefined` (the default) leaves the overlay inert to
   * clicks, which is what every caller that opens it from a hover wants. A caller whose display
   * is opened by a CLICK passes one, because a thing you opened by tapping has to close by
   * tapping it again — `hud/combat/CombatCardPreview.tsx` is the first (issue #66).
   */
  onClick?: () => void
  /** Lets the pointer reach what lies under the card, for a hover that must outlive being covered. */
  passThrough?: boolean
}) {
  const cardDef = useGameStore((s) => s.catalog.cards[id])
  const popLayer = usePopLayer()

  if (!cardDef || !popLayer) return null
  const style = rect ?? enlargedStyleFor(anchor, previewRect)
  if (!style) return null

  // The `--prompt` modifier drives Card.css's `margin-top: var(--hud-safe-top)` — only when the
  // rect actually came from `promptEnlargedRect` (top-bar clearance is part of THAT anchor's
  // contract). An explicit `rect` prop wins outright and is never nudged by it, matching the doc
  // comment above: `rect` "consults neither" `anchor` nor `previewRect`.
  const isPromptAnchor = !rect && (anchor === 'prompt' || anchor === 'inPlay')

  const isEventTrayAnchor = !rect && anchor === 'eventTray'

  const face = cardFace(cardDef)
  return createPortal(
    <div
      className={`hud-card-enlarged${isPromptAnchor ? ' hud-card-enlarged--prompt' : ''}${isEventTrayAnchor ? ' hud-card-enlarged--event-tray' : ''}`}
      style={passThrough ? { ...style, pointerEvents: 'none' } : style}
      onPointerEnter={onPointerEnter}
      onPointerLeave={onPointerLeave}
      onClick={onClick}
    >
      {face.kind === 'art' ? (
        // The enlarge is the LARGE end of the range and the one surface the card scans are sized
        // for, so its `sizes` is the overlay's own rect width — the browser then takes the 1024w
        // primary on any desktop and a variant only where the box is genuinely small (a phone's
        // enlarge is height-bound to ~212px).
        <img
          src={face.src}
          {...cardImageSizing(face.src, style.width ?? 360)}
          alt={face.name}
          decoding="async"
        />
      ) : (
        <CardPlaceholderFace face={face} />
      )}
    </div>,
    popLayer,
  )
}

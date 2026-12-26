/**
 * The enlarged card overlay, on its own — the full-quality card face portalled into the shared
 * `z-hud-pop` layer at a position decided by its `anchor`.
 *
 * ## Why this is its own component
 *
 * It was inline in `Card.tsx` and reachable only by hovering a `<Card>`. The Staging canvas needs
 * the same popup for a parked technology (*"I also want to see the technology card pop up when
 * hovering over it in the staging area"*) — and a parked technology is an R3F mesh inside a
 * `<Canvas>`, not a `<Card>`: there is no card DOM element to hover, no preview rect to grow from,
 * and no way to render a DOM portal from inside that reconciler's tree. Extracting the overlay is
 * what lets the DOM-side `StagingModal` show the identical popup without a second preview/enlarge/
 * load path, which the hookup guide §1.5 explicitly forbids (*"any card-shaped surface reuses
 * `<Card>` — do not build a second preview/enlarge/load path"*). `Card.tsx` renders this same
 * component for its own hover/focus/`forceEnlarged` enlarge, so there is still exactly one.
 *
 * ## What it does NOT do
 *
 * No hover state, no timers, no `uiStore` reads: whether the overlay is open is entirely the
 * caller's business. `Card` drives it from its own hover/focus timers and the shared
 * `enlargedCardId` slot; `StagingModal` drives it from the R3F canvas's own `onHoverItem`. That
 * split is deliberate — the two surfaces have genuinely different open/close rules (a parked card
 * must also close when a placement drag starts, since the mesh unmounts mid-drag and may never
 * emit a pointer-out), and folding both into one component would mean this file knowing about
 * `placementStore`.
 */
import { createPortal } from 'react-dom'
import { cardImageSizing } from './cardSrcSet'
import type { CardId } from '../../engine/types'
import { useGameStore } from '../../state/gameStore'
import { useUiScaleStore } from '../../state/uiScale'
import { cardFace } from './cardFace'
import { CardPlaceholderFace } from './CardPlaceholderFace'
import { computeEnlargedPosition } from './cardPosition'
import { inPlayEnlargedRect, promptEnlargedRect, stagingBelowEnlargedRect } from './cardEnlargeAnchor'
import type { EnlargedRect } from './cardEnlargeAnchor'
import { CARD_ASPECT } from './cardGeometry'
import { previewEnlargedWidth } from './previewEnlargeSize'
import { usePopLayer } from './popLayerContext'
import './Card.css'

/** Where the overlay goes. `'preview'` centres it on the preview it grew from, biased to the top
 *  of the viewport and clamped on-screen (`cardPosition.ts`) — right for previews that sit LOW
 *  (the discard, `ResourceModal`, `EventCardTray`, the combat surfaces). `'stagingBelow'` pins it
 *  into the free band left of and below the Staging panel, sized to that band
 *  (`cardEnlargeAnchor.ts`) — right for anything shown inside the right-hand Inventory/Staging
 *  column, where the top anchor covers what is being browsed. `'prompt'` (iteration 14, M8) is a
 *  FIXED rect, independent of any preview at all — right for the hand, event cards in play, and
 *  technologies in play, where the "prominent display" must land in the same place regardless of
 *  which card, or where in the fan, was clicked. `'inPlay'` is `'prompt'` kept on the RIGHT edge on a
 *  phone too — the in-play panels (`hud/inplay/`). See `cardEnlargeAnchor.ts` for all four. */
export type CardEnlargeAnchor = 'preview' | 'stagingBelow' | 'prompt' | 'inPlay' | 'eventTray'

/** A preview's on-screen rect, the `'preview'` anchor's input. */
export interface PreviewRect {
  left: number
  top: number
  width: number
  height: number
}

/**
 * Top-anchor bias (Iteration 3.1, docs .../iteration3.1/README.md Stream D2) applied to every
 * `'preview'`-anchored overlay — both the hover-enlarge and the click `forceEnlarged` (hand)
 * trigger — so the big card floats near the TOP of the viewport instead of centring directly over
 * a preview that usually sits low on screen, which was covering the lower play-area UI beneath it.
 *
 * The Iteration-3 attempt (D1) lifted by a fraction of the enlarged card's OWN height (~165px) and
 * was visibly ineffective: for a preview near the bottom of the screen, `computeEnlargedPosition`'s
 * un-lifted "ideal" top already lands well past the clamp's bottom-anchored max, so a lift of that
 * modest, card-relative size still isn't enough to pull it back under that max. Scaling the lift by
 * the VIEWPORT height instead is robust regardless of card size, preview position or viewport size:
 * the ideal top is at most `viewport.height`, so a full-viewport-height lift always drives it to
 * <= 0 < margin, and the existing clamp reliably pins the card to the TOP margin.
 */
const ENLARGED_TOP_ANCHOR_FRACTION = 1

/**
 * The overlay's full `{left, top, width, height}` for an anchor — `null` when the `'preview'`
 * anchor has no captured rect to position against yet.
 *
 * `'stagingBelow'` and `'prompt'` need no preview rect at all (both are pinned to a fixed
 * viewport-derived region rather than to whatever they grew from), which is exactly why each is a
 * separate branch rather than another `liftPx`-style bias fed into `computeEnlargedPosition`: the
 * SIZE is part of what they decide, and "put it in a fixed spot" is not a nudge of "put it over the
 * preview" — it's the same instinct behind `'stagingBelow'`, applied to the hand/in-play surfaces
 * `'preview'` used to serve (see `cardEnlargeAnchor.ts`'s `promptEnlargedRect`).
 *
 * `useUiScaleStore.getState()` (not the `useUiScale()` hook) — this function is a plain helper
 * called from render, not a hook itself, and the same non-reactive read `window.innerWidth` right
 * below it already relies on: the overlay's position is captured once when it opens, not kept in
 * sync with a live resize while open, exactly as every other anchor here already behaves.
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
 *
 * The full-quality `<img>` is rendered directly rather than through `useCardImage`'s
 * IntersectionObserver gate: by the time this mounts the caller has already decided the card is
 * being looked at, and the preview-side prefetch (`Card`'s own `prefetch()`) has usually warmed the
 * cache. A card with no verified art renders its data-driven placeholder face instead, and never
 * enqueues an image load at all.
 */
export function CardEnlargedOverlay({
  id,
  anchor = 'preview',
  previewRect,
  rect,
  onPointerEnter,
  onPointerLeave,
  onClick,
}: {
  id: CardId
  anchor?: CardEnlargeAnchor
  /** Required by the `'preview'` anchor; ignored by `'stagingBelow'`. */
  previewRect?: PreviewRect | null
  /** [Iteration 8 wave 2] An explicit rect, in px. When provided it WINS over `anchor`/
   *  `previewRect` — neither is consulted. `undefined` (the default) is byte-identical to today for
   *  every existing call site (`Card.tsx`, `StagingModal.tsx`). Same add-a-prop-with-today's-default
   *  contract `CardMarker`'s `rotationY`/`width` already follow. Combat's `CombatCardPreview` (G.5)
   *  is the first and, as of this wave, only caller that passes it — its rect comes from
   *  `combatCardPreviewLayout.ts`'s `combatCardPreviewRect`, pinned below the staging band rather
   *  than grown from a preview or the build layout's staging band. */
  rect?: EnlargedRect
  onPointerEnter?: () => void
  onPointerLeave?: () => void
  /** Clicking the enlarged card itself. `undefined` (the default) leaves the overlay inert to
   *  clicks, which is what every caller that opens it from a hover wants. A caller whose display is
   *  opened by a CLICK passes one, because a thing you opened by tapping has to close by tapping it
   *  again — `hud/combat/CombatCardPreview.tsx` is the first (issue #66). The overlay stays
   *  presentation-only: it neither knows nor decides what closing means, it only forwards the
   *  press. */
  onClick?: () => void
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
      style={style}
      onPointerEnter={onPointerEnter}
      onPointerLeave={onPointerLeave}
      onClick={onClick}
    >
      {face.kind === 'art' ? (
        // The enlarge is the LARGE end of the range and the one surface the card scans are sized
        // for, so its `sizes` is the overlay's own rect width — the browser then takes the 1024w
        // primary on any desktop and a variant only where the box is genuinely small (a phone's
        // enlarge is height-bound to ~212px). See `cardSrcSet.ts`; this is the row that keeps
        // "no visible quality loss" true.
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

/**
 * Draw + discard piles, far right.
 *
 * Resolved from `localPlayerId`/`players` (the same `heroArt` -> leader-slug path
 * `src/state/factions.ts` already establishes), falling back to the shared `catalog.cardBackArt`
 * only when the local player can't be found in `players` at all (e.g. before the store finishes
 * seeding) — `<CardBack>` itself does that fallback whenever `artOverride` is undefined.
 */
import { useGameStore } from '../../state/gameStore'
import { useUiScale } from '../../state/uiScale'
import { cardBackArtFromHeroArt } from '../../state/cardBackArt'
import { CardBack } from '../common/CardBack'
import { Card } from '../common/Card'
import { pileCardWidthPx } from '../common/bottomCardSizes'
import { useHoverCapable } from '../common/useHoverCapable'
import { PileArrow } from '../piles/PileArrow'
import { pressable } from '../common/pressable'
import { useDiscardPileStore } from '../../state/discardPileStore'
import { CARD_ASPECT } from '../common/cardGeometry'
import { PILE_OVERFLOW, hiddenPx, visiblePx } from '../common/bottomOverflow'
import './DrawDiscardPiles.css'
import './cardMotion.css'
import '../piles/piles.css'

export function DrawDiscardPiles() {
  const drawCount = useGameStore((s) => s.localPlayer.drawCount)
  const discardCount = useGameStore((s) => s.localPlayer.discardCount)
  const discardTopId = useGameStore((s) => s.localPlayer.discardTopId)
  const localPlayerId = useGameStore((s) => s.localPlayerId)
  const players = useGameStore((s) => s.players)
  const openDiscardPile = useDiscardPileStore((s) => s.openPile)
  // Without a mouse the card would enlarge on the same tap that opens the pile.
  const hoverCapable = useHoverCapable()
  const uiScale = useUiScale()
  const pileWidth = pileCardWidthPx(
    typeof window === 'undefined' ? 1280 : window.innerWidth,
    typeof window === 'undefined' ? 720 : window.innerHeight,
    uiScale,
  )
  const pileHeight = Math.round(pileWidth * CARD_ASPECT)
  const frameHeight = visiblePx(pileHeight, PILE_OVERFLOW, 'rest')
  const shiftY = hiddenPx(pileHeight, PILE_OVERFLOW, 'rest')

  const localPlayer = players.find((p) => p.id === localPlayerId)
  // `undefined` (not the generic shared back) when the local player isn't resolvable yet —
  // `<CardBack>` falls back to `catalog.cardBackArt` itself in that case.
  const drawBackArt = localPlayer ? cardBackArtFromHeroArt(localPlayer.heroArt) : undefined

  return (
    <div className="hud-draw-discard" aria-label="Draw and discard piles">
      <div className="hud-draw-discard__pile">
        <span className="hud-draw-discard__label">
          Draw{' '}
          <b key={drawCount} className="hud-draw-discard__count">
            {drawCount}
          </b>
        </span>
        <div className="hud-draw-discard__frame" style={{ width: pileWidth, height: frameHeight }}>
          <div className="hud-draw-discard__shift" style={{ transform: `translateY(${shiftY}px)` }}>
            <CardBack width={pileWidth} artOverride={drawBackArt} />
          </div>
        </div>
      </div>
      <div
        className="hud-draw-discard__pile hud-draw-discard__pile--open"
        aria-label={`Your discard pile, ${discardCount} cards. Press to look through it.`}
        title="Look through your discard pile"
        {...pressable(() => localPlayerId && openDiscardPile(localPlayerId))}
      >
        <span className="hud-draw-discard__label">
          Discard{' '}
          <b key={discardCount} className="hud-draw-discard__count">
            {discardCount}
          </b>
          <PileArrow />
        </span>
        <div className="hud-draw-discard__frame" style={{ width: pileWidth, height: frameHeight }}>
          <div className="hud-draw-discard__shift" style={{ transform: `translateY(${shiftY}px)` }}>
            {discardTopId !== undefined ? (
              <div key={discardTopId} className="hud-draw-discard__top">
                <Card id={discardTopId} width={pileWidth} enlargeOnHover={hoverCapable} />
              </div>
            ) : (
              <DiscardEmptySlot count={discardCount} width={pileWidth} />
            )}
          </div>
        </div>
      </div>
    </div>
  )
}

/**
 * Neutral empty/placeholder slot for the discard pile when no `discardTopId` is available.
 * Deliberately NOT `<CardBack>` — the discard is public/face-up, so an empty (or count-only)
 * discard has no card to show face-down; this renders a plain dashed slot instead, with the
 * count when it's genuinely > 0 (a non-empty pile the data layer just didn't give us an id for).
 */
function DiscardEmptySlot({ count, width }: { count: number; width: number }) {
  const heightPx = Math.round(width * CARD_ASPECT)
  return (
    <div
      className="hud-draw-discard__empty"
      style={{ width, height: heightPx }}
      role="img"
      aria-label={count > 0 ? `Discard pile, ${count} cards` : 'Discard pile, empty'}
    />
  )
}

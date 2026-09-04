/**
 * [ASSET] a card back with an optional count badge — used for the draw pile and the
 * collapsed-hand slivers (docs .../05-component-specs.md §2.6, §2.7, §4).
 *
 * Defaults to the shared `catalog.cardBackArt` (`genericcardbg`, set B) — unchanged for the
 * collapsed-hand slivers and any other caller that doesn't pass `artOverride`. `DrawDiscardPiles`
 * passes `artOverride` to show the LOCAL player's own per-leader back instead (see
 * `src/state/cardBackArt.ts`), without every other `<CardBack>` caller needing to know that
 * per-leader resolution exists.
 */
import { useGameStore } from '../../state/gameStore'
import { cardImageSizing } from './cardSrcSet'
import { CARD_ASPECT } from './cardGeometry'
import './CardBack.css'

export interface CardBackProps {
  count?: number
  width?: number
  className?: string
  /** Overrides the shared `catalog.cardBackArt` with a specific art url (e.g. a per-leader card
   *  back). Falls back to `catalog.cardBackArt` when absent/undefined — every pre-existing caller
   *  is unaffected. */
  artOverride?: string
}

export function CardBack({ count, width = 64, className, artOverride }: CardBackProps) {
  const catalogBackArt = useGameStore((s) => s.catalog.cardBackArt)
  const backArt = artOverride ?? catalogBackArt
  const heightPx = Math.round(width * CARD_ASPECT)

  return (
    <div
      className={`hud-cardback${className ? ` ${className}` : ''}`}
      style={{ width, height: heightPx }}
      role="img"
      aria-label={typeof count === 'number' ? `Card pile, ${count} cards` : 'Card back'}
    >
      {/* Same sizing contract as `<Card>`'s preview — a draw/discard pile is 68px wide and has no
          business fetching a 1024w card back. See `cardSrcSet.ts`. */}
      {backArt && (
        <img
          src={backArt}
          {...cardImageSizing(backArt, width)}
          alt=""
          loading="lazy"
          decoding="async"
        />
      )}
      {typeof count === 'number' && <span className="hud-cardback__count">{count}</span>}
    </div>
  )
}

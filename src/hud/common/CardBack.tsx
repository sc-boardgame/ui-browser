/**
 * [ASSET] the shared card back (`genericcardbg`, set B) with an optional count badge —
 * used for the draw pile and the collapsed-hand slivers (docs
 * .../05-component-specs.md §2.6, §2.7, §4).
 */
import { useGameStore } from '../../state/gameStore'
import { CARD_ASPECT } from './cardGeometry'
import './CardBack.css'

export interface CardBackProps {
  count?: number
  width?: number
  className?: string
}

export function CardBack({ count, width = 64, className }: CardBackProps) {
  const backArt = useGameStore((s) => s.catalog.cardBackArt)
  const heightPx = Math.round(width * CARD_ASPECT)

  return (
    <div
      className={`hud-cardback${className ? ` ${className}` : ''}`}
      style={{ width, height: heightPx }}
      role="img"
      aria-label={typeof count === 'number' ? `Card pile, ${count} cards` : 'Card back'}
    >
      {backArt && <img src={backArt} alt="" loading="lazy" decoding="async" />}
      {typeof count === 'number' && <span className="hud-cardback__count">{count}</span>}
    </div>
  )
}

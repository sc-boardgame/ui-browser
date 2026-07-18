/**
 * Draw + discard piles, far right (docs .../05-component-specs.md §2.7). Draw pile is
 * always the shared card back with a count. The frozen `LocalPlayerState` contract has
 * no discard-top `CardId` (only `discardCount`), so discard also renders as the shared
 * card back with a count — the spec's documented fallback ("...else a <CardBack>")
 * when no discard card id is available.
 */
import { useGameStore } from '../../state/gameStore'
import { CardBack } from '../common/CardBack'
import './DrawDiscardPiles.css'

export function DrawDiscardPiles() {
  const drawCount = useGameStore((s) => s.localPlayer.drawCount)
  const discardCount = useGameStore((s) => s.localPlayer.discardCount)

  return (
    <div className="hud-draw-discard" aria-label="Draw and discard piles">
      <div className="hud-draw-discard__pile">
        <CardBack count={drawCount} width={54} />
        <span className="hud-draw-discard__label">Draw</span>
      </div>
      <div className="hud-draw-discard__pile">
        <CardBack count={discardCount} width={54} />
        <span className="hud-draw-discard__label">Discard</span>
      </div>
    </div>
  )
}

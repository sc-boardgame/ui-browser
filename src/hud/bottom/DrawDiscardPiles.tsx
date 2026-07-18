/**
 * Draw + discard piles, far right (docs .../05-component-specs.md §2.7). Draw pile is
 * always the shared card back with a count. `LocalPlayerState.discardTopId` (Phase 7
 * addition, optional) is the id of the top discard card if the engine exposes one; when
 * present, discard renders via the shared `<Card>` (preview + hover-enlarge, §4.1) to
 * match the mockup's reference card. When absent — a legitimately empty pile, or a
 * server that only sends a count — this falls back to the shared card back with a
 * count, per the spec's documented fallback.
 */
import { useGameStore } from '../../state/gameStore'
import { CardBack } from '../common/CardBack'
import { Card } from '../common/Card'
import { CARD_W_DRAW_DISCARD } from '../common/cardSizes'
import './DrawDiscardPiles.css'

const PILE_WIDTH = CARD_W_DRAW_DISCARD

export function DrawDiscardPiles() {
  const drawCount = useGameStore((s) => s.localPlayer.drawCount)
  const discardCount = useGameStore((s) => s.localPlayer.discardCount)
  const discardTopId = useGameStore((s) => s.localPlayer.discardTopId)

  return (
    <div className="hud-draw-discard" aria-label="Draw and discard piles">
      <div className="hud-draw-discard__pile">
        <CardBack count={drawCount} width={PILE_WIDTH} />
        <span className="hud-draw-discard__label">Draw</span>
      </div>
      <div className="hud-draw-discard__pile">
        {discardTopId !== undefined ? (
          <Card id={discardTopId} width={PILE_WIDTH} />
        ) : (
          <CardBack count={discardCount} width={PILE_WIDTH} />
        )}
        <span className="hud-draw-discard__label">Discard</span>
      </div>
    </div>
  )
}

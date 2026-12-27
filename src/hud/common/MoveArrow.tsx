/**
 * Points to a move of another player that happens outside the visible map. A mark at its edge,
 * placed by `scene/fx/MoveArrowTracker.tsx`; it takes no presses.
 */
import { moveArrow, useFxStore } from '../../live/fx/fxStore'
import { useCombatStore } from '../../state/combatStore'
import { useGameStore } from '../../state/gameStore'
import './MoveArrow.css'

const setElement = (el: HTMLElement | null) => {
  moveArrow.el = el
}

export function MoveArrow() {
  const acting = useFxStore((s) => s.acting)
  const inBattle = useCombatStore((s) => s.open)
  const player = useGameStore((s) => s.players.find((p) => p.id === acting?.ownerId))
  if (!acting || !player || inBattle) return null
  return (
    <div
      ref={setElement}
      className="move-arrow"
      style={{ ['--move-arrow-color' as string]: acting.color }}
      aria-hidden="true"
    >
      <span className="move-arrow__tip" />
      <img src={player.heroArt} alt="" draggable={false} />
    </div>
  )
}

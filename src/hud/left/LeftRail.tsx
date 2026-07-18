/**
 * Area 1 — Left rail (docs .../05-component-specs.md §1.1, .../03-layout-system.md §1).
 * Pinned to the left edge, `--rail-w` wide, spanning from below the top bar to above
 * the bottom bar. Renders one <PlayerOverviewCard> per opponent (excludes the local
 * player — camera focus for opponents is out of scope this iteration, see planet
 * click in the Scene agent's code instead).
 */
import { useGameStore } from '../../state/gameStore'
import { selectOpponents } from '../common/opponents'
import { PlayerOverviewCard } from './PlayerOverviewCard'
import './LeftRail.css'

export function LeftRail() {
  const players = useGameStore((s) => s.players)
  const localPlayerId = useGameStore((s) => s.localPlayerId)
  const opponents = selectOpponents(players, localPlayerId)

  return (
    <div className="hud-left-rail" aria-label="Opponents">
      {opponents.map((player) => (
        <PlayerOverviewCard key={player.id} player={player} />
      ))}
    </div>
  )
}

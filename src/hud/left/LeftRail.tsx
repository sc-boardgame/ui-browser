/**
 * Area 1 — Left rail. Pinned to the left edge, `--rail-w` wide, spanning from below the top bar
 * to above the bottom bar.
 */
import { useBuildStore } from '../build/buildStore'
import { useSpectating } from '../../console/consoleStore'
import { useGameStore } from '../../state/gameStore'
import { selectOpponents } from '../common/opponents'
import { PlayerCard } from './PlayerCard'
import { PlayerSeat } from '../inplay/PlayerInPlayPanel'
import './LeftRail.css'

export function LeftRail() {
  const players = useGameStore((s) => s.players)
  const localPlayerId = useGameStore((s) => s.localPlayerId)
  const buildOpen = useBuildStore((s) => s.open)
  // No card of one's own below it.
  const spectating = useSpectating()
  const opponents = selectOpponents(players, localPlayerId)

  return (
    // The Build screen's Resources panel lies over the rail; hiding it keeps card edges from showing.
    <div
      className={`hud-left-rail${spectating ? ' hud-left-rail--whole' : ''}`}
      aria-label={spectating ? 'Players' : 'Opponents'}
      style={buildOpen ? { visibility: 'hidden' } : undefined}
    >
      {opponents.map((player) => (
        <PlayerSeat key={player.id} player={player}>
          <PlayerCard player={player} />
        </PlayerSeat>
      ))}
    </div>
  )
}

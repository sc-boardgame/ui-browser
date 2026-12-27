/**
 * Your own player card, bottom left, with its Inventory and cards-in-play tabs. The same card an
 * opponent gets in the rail; null until you are seated.
 */
import { useGameStore } from '../../state/gameStore'
import { PlayerCard } from '../left/PlayerCard'
import { PlayerSeat } from '../inplay/PlayerInPlayPanel'

export function LocalPlayerCard() {
  const players = useGameStore((s) => s.players)
  const localPlayerId = useGameStore((s) => s.localPlayerId)
  const local = players.find((p) => p.id === localPlayerId)

  if (!local) return null

  return (
    <PlayerSeat player={local} local>
      <PlayerCard key={local.id} player={local} variant="local" />
    </PlayerSeat>
  )
}

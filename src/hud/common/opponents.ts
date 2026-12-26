/** Pure logic: the Left rail shows every player EXCEPT the local player. */
import type { PlayerId, PlayerSummary } from '../../engine/types'

export function selectOpponents(
  players: PlayerSummary[],
  localPlayerId: PlayerId | null,
): PlayerSummary[] {
  if (!localPlayerId) return players
  return players.filter((p) => p.id !== localPlayerId)
}

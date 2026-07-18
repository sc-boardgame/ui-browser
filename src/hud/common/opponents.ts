/**
 * Pure logic: the Left rail shows every player EXCEPT the local player (see docs
 * .../05-component-specs.md §1.1, .../07-milestones-and-acceptance.md Phase 5).
 */
import type { PlayerId, PlayerSummary } from '../../engine/types'

export function selectOpponents(
  players: PlayerSummary[],
  localPlayerId: PlayerId | null,
): PlayerSummary[] {
  if (!localPlayerId) return players
  return players.filter((p) => p.id !== localPlayerId)
}

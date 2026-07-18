/**
 * Resolve a player-owned token's color from the seat's colorIndex (palette.ts).
 * Centralizes the ownerId -> color lookup used by planet tokens and the drag layer.
 */
import type { PlayerSummary } from '../../engine/types'
import { playerColor } from '../../state/palette'

export function makeColorOf(players: PlayerSummary[]): (ownerId: string) => string {
  const byId = new Map(players.map((p) => [p.id as string, p.colorIndex]))
  return (ownerId: string) => playerColor(byId.get(ownerId) ?? 0)
}

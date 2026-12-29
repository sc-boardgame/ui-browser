/** The seats this browser plays, for whoever plays more than one. */
import { useConsoleStore } from '../console/consoleStore'
import { playerNameFrom, usePlayerNamesStore } from '../state/playerNames'

export function useSeveralSeats(): boolean {
  return useConsoleStore((s) => s.seats.length > 1)
}

/** The name of the seat on screen, or null for a player who has only that one. */
export function useSeatName(): string | null {
  const seat = useConsoleStore((s) => (s.seats.length > 1 ? s.activeSeat : null))
  const names = usePlayerNamesStore((s) => s.names)
  return seat === null ? null : playerNameFrom(names, seat)
}

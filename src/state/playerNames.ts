/**
 * What the players are called. The game itself knows seats ("player2"); the names come from the
 * manager (`live/playerNamesFeed.ts`).
 *
 * Names are for the screen only. The event feed and everything a bug report is built from keep the
 * seat ids, because reports are published.
 */
import { useCallback } from 'react'
import { create } from 'zustand'

export type PlayerNames = Readonly<Record<string, string>>

export const usePlayerNamesStore = create<{ names: PlayerNames }>(() => ({ names: {} }))

/** The Zerg of the scenario Trump Card: a player without a seat (`UNPLAYED_OVERMIND` in the console). */
export const UNPLAYED_OVERMIND = 'unplayed_overmind'

/** The player's name, "Player 2" for a seat nobody has claimed, or the id of a hand-made game. */
export function playerNameFrom(names: PlayerNames, id: string): string {
  if (id === UNPLAYED_OVERMIND) return 'The Overmind'
  return names[id] ?? id.replace(/^player(\d+)$/, 'Player $1')
}

function namePlayersFrom(names: PlayerNames, text: string): string {
  return text.replace(/\b(player\d+|unplayed_overmind)\b/gi, (id) =>
    playerNameFrom(names, id.toLowerCase()),
  )
}

/** Puts names where a line from the console says "player2". */
export function namePlayers(text: string): string {
  return namePlayersFrom(usePlayerNamesStore.getState().names, text)
}

/** `namePlayers` for a component that must redraw when a name arrives. */
export function useNamePlayers(): (text: string) => string {
  const names = usePlayerNamesStore((s) => s.names)
  return useCallback((text) => namePlayersFrom(names, text), [names])
}

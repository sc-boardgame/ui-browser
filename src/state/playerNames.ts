/**
 * What the players are called. The game itself knows seats ("player2"); the names come from the
 * manager (`live/playerNamesFeed.ts`).
 *
 * Names are for the screen only. The event feed and everything a bug report is built from keep the
 * seat ids, because reports are published.
 */
import { create } from 'zustand'

export type PlayerNames = Readonly<Record<string, string>>

export const usePlayerNamesStore = create<{ names: PlayerNames }>(() => ({ names: {} }))

/** The player's name, "Player 2" for a seat nobody has claimed, or the id of a hand-made game. */
export function playerNameFrom(names: PlayerNames, id: string): string {
  return names[id] ?? id.replace(/^player(\d+)$/, 'Player $1')
}

/** Puts names where a line from the console says "player2". */
export function namePlayers(text: string): string {
  const { names } = usePlayerNamesStore.getState()
  return text.replace(/\bplayer\d+\b/gi, (id) => playerNameFrom(names, id.toLowerCase()))
}

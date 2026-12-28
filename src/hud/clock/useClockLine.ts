import { useConsoleStore } from '../../console/consoleStore'
import { shortTime, useClockStore, useTimeLeft } from '../../state/clockStore'
import { playerNameFrom, usePlayerNamesStore } from '../../state/playerNames'

/** What the timers have to say in place of whose turn it is, or null. */
export function useClockLine(): string | null {
  const clocks = useClockStore((s) => s.clocks)
  const names = usePlayerNamesStore((s) => s.names)
  const own = useConsoleStore((s) => s.seats)
  const voteLeft = useTimeLeft(clocks?.vote?.leftMs)
  if (!clocks) return null
  if (clocks.timeUp) return 'Time’s up. Nobody wins.'
  const { vote, seats } = clocks
  if (vote) return `${shortTime(voteLeft ?? 0)} to vote about ${playerNameFrom(names, vote.player)}`
  const mine = seats.filter((s) => own.includes(s.player))
  if (mine.length > 0 && mine.every((s) => s.by === 'REMOVED')) return 'You are out of the game'
  if (mine.length > 0 && mine.every((s) => s.by === 'AI_COMING')) return 'An AI plays your seat now'
  const random = seats.find((s) => s.random)
  if (random) {
    return own.includes(random.player)
      ? 'Out of time: random moves'
      : `${playerNameFrom(names, random.player)} is out of time: random moves`
  }
  // Only while nobody here has a move of their own to make.
  if (mine.some((s) => s.leftMs !== null)) return null
  const coming = seats.find((s) => s.by === 'AI_COMING' && s.leftMs !== null)
  return coming ? `An AI takes over from ${playerNameFrom(names, coming.player)}` : null
}

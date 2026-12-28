/**
 * The turn timer: a line along the top edge of the screen that runs out, with one block at its end
 * for every extension left. It lies above the build screen and the battle too, which hide the phase
 * strip.
 */
import { useState, type CSSProperties } from 'react'
import { useConsoleStore } from '../../console/consoleStore'
import { useIsLiveMode } from '../../live/liveReact'
import {
  isLow,
  runningSeat,
  shortTime,
  useClockStore,
  useTimeLeft,
  type SeatClock,
} from '../../state/clockStore'
import { factionColorFromHeroArt } from '../../state/factions'
import { useGameStore } from '../../state/gameStore'
import { playerNameFrom, usePlayerNamesStore } from '../../state/playerNames'
import './TurnTimeline.css'

/** The time left. It runs down by itself, so that it is empty at zero and not up to a second later. */
function RunningTime({ seat, at }: { seat: SeatClock; at: number }) {
  const [gone] = useState(() => seat.limitMs - (seat.leftMs ?? 0) + performance.now() - at)
  return (
    <div
      style={
        { '--clock-limit': `${seat.limitMs}ms`, '--clock-start': `${-gone}ms` } as CSSProperties
      }
    />
  )
}

export function TurnTimeline() {
  const live = useIsLiveMode()
  const seats = useConsoleStore((s) => s.seats)
  const clocks = useClockStore((s) => s.clocks)
  const at = useClockStore((s) => s.at)
  const seat = runningSeat(clocks, seats)
  const left = useTimeLeft(seat?.leftMs)
  const heroArt = useGameStore((s) => s.players.find((p) => p.id === seat?.player)?.heroArt)
  const name = usePlayerNamesStore((s) => playerNameFrom(s.names, seat?.player ?? ''))
  if (!live || !clocks?.turn || !seat) return null

  const mine = seats.includes(seat.player)
  const low = left !== null && isLow(left, seat.limitMs)
  const extensions = seat.by === 'HUMAN' ? seat.extensions : 0
  const who = mine ? 'Your turn' : name
  const label = seat.random
    ? `${who}: out of time, random moves`
    : `${who}: ${shortTime(left ?? 0)} left, ${extensions} ${extensions === 1 ? 'extension' : 'extensions'}`
  return (
    <div
      className={[
        'turn-timeline',
        mine && 'turn-timeline--mine',
        low && 'turn-timeline--low',
        seat.random && 'turn-timeline--random',
      ]
        .filter(Boolean)
        .join(' ')}
      role="timer"
      aria-label={label}
      style={{ '--clock-player': heroArt && factionColorFromHeroArt(heroArt) } as CSSProperties}
    >
      {/* A new clock starts full instead of growing back from the old one. */}
      <div key={`${seat.player}-${extensions}`} className="turn-timeline__track">
        <RunningTime key={at} seat={seat} at={at} />
      </div>
      {Array.from({ length: extensions }, (_, i) => (
        <span key={i} className="turn-timeline__extension" />
      ))}
    </div>
  )
}

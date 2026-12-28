import { useConsoleStore } from '../../console/consoleStore'
import { longTime, shortTime, useClockStore, useTimeLeft } from '../../state/clockStore'

/** The time limits in the menu: how long the game may still take, and how the turn timer works. */
export function ClockMenuEntry() {
  const clocks = useClockStore((s) => s.clocks)
  const seat = useConsoleStore((s) => s.activeSeat)
  const gameLeft = useTimeLeft(clocks?.gameLeftMs)
  if (!clocks || (gameLeft === null && !clocks.turn)) return null
  const { turn, timeUp } = clocks
  const extensions = clocks.seats.find((s) => s.player === seat)?.extensions
  return (
    <dl className="hud-topbar__clocks" aria-label="Time limits">
      {gameLeft !== null && (
        <div>
          <dt>Game ends in</dt>
          <dd>{timeUp ? 'Time’s up' : longTime(gameLeft)}</dd>
        </div>
      )}
      {turn && (
        <div>
          <dt>Time per turn</dt>
          <dd>{shortTime(turn.seconds * 1000)}</dd>
        </div>
      )}
      {turn && turn.maxExtensions > 0 && extensions !== undefined && (
        <div>
          <dt>
            Extensions
            <small>
              {turn.everyTurns === 1 ? '+1 every turn' : `+1 every ${turn.everyTurns} turns`}
            </small>
          </dt>
          <dd>
            {extensions} of {turn.maxExtensions}
          </dd>
        </div>
      )}
    </dl>
  )
}

import { namePlayers } from '../../state/playerNames'
import { useReplayMode } from '../../state/replayMode'
import './CombatCommands.css'

/** Stands where the battle's commands do and says what has just happened. */
export function CombatReplayLine() {
  const lines = useReplayMode((s) => s.lines)
  if (lines.length === 0) return null
  const said = lines
    .toReversed()
    .map((line) => namePlayers(line.text))
    .join('. ')
  return (
    <div className="combat-commands">
      <div className="combat-commands__bar">
        {/* A new message starts at its top, however far the last one was scrolled. */}
        <p key={said} className="combat-commands__replay-line">
          {said}
        </p>
      </div>
    </div>
  )
}

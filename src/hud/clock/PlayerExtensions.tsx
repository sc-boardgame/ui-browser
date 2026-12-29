import { useIsLiveMode } from '../../live/liveReact'
import { extensionsOf, useClockStore } from '../../state/clockStore'
import './PlayerExtensions.css'

/** How many extensions of the turn timer a player has, on their card. */
export function PlayerExtensions({
  playerId,
  large = false,
}: {
  playerId: string
  large?: boolean
}) {
  const live = useIsLiveMode()
  const turn = useClockStore((s) => s.clocks?.turn)
  const left = useClockStore((s) =>
    extensionsOf(s.clocks?.seats.find((seat) => seat.player === playerId)),
  )
  if (!live || !turn || turn.maxExtensions === 0 || left === null) return null

  const count = `${left} of ${turn.maxExtensions}`
  return (
    <div
      className={`player-extensions${large ? ' player-extensions--large' : ''}`}
      title="Extensions of the turn timer"
      aria-label={`Extensions: ${count}`}
    >
      {large && (
        <span className="player-extensions__text">
          Extensions <b>{count}</b>
        </span>
      )}
      {Array.from({ length: turn.maxExtensions }, (_, i) => (
        <span
          key={i}
          className={`player-extensions__one${i < left ? ' player-extensions__one--left' : ''}`}
        />
      ))}
    </div>
  )
}

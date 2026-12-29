import { useConsole } from '../../console/useConsole'
import { useConsoleStore } from '../../console/consoleStore'
import { useSeveralSeats } from '../../live/seats'
import { useGameStore } from '../../state/gameStore'
import { playerNameFrom, usePlayerNamesStore } from '../../state/playerNames'

/** The menu's part for a player with several seats: which one is on screen. */
export function SeatMenu({ onPick }: { onPick: () => void }) {
  return useSeveralSeats() ? <Seats onPick={onPick} /> : null
}

function Seats({ onPick }: { onPick: () => void }) {
  const { actions } = useConsole()
  const seats = useConsoleStore((s) => s.seats)
  const activeSeat = useConsoleStore((s) => s.activeSeat)
  const follow = useConsoleStore((s) => s.hotseat)
  const names = usePlayerNamesStore((s) => s.names)
  const players = useGameStore((s) => s.players)
  return (
    <div className="hud-topbar__seats" role="group" aria-label="Your seats">
      {seats.map((seat) => {
        const badge = players.find((p) => p.id === seat)?.heroArt
        return (
          <button
            key={seat}
            type="button"
            role="menuitemradio"
            aria-checked={seat === activeSeat}
            className="hud-topbar__menu-popover-item hud-topbar__seat"
            onClick={() => {
              onPick()
              if (seat !== activeSeat) void actions.switchSeat(seat)
            }}
          >
            {badge && <img src={badge} alt="" draggable={false} />}
            <span>{playerNameFrom(names, seat)}</span>
          </button>
        )
      })}
      <button
        type="button"
        role="menuitemcheckbox"
        aria-checked={follow}
        className="hud-topbar__menu-popover-item hud-topbar__menu-popover-item--switch"
        onClick={() => actions.setHotseat(!follow)}
      >
        Follow turns <b>{follow ? 'On' : 'Off'}</b>
      </button>
    </div>
  )
}

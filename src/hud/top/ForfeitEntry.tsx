import { useConsoleStore } from '../../console/consoleStore'
import type { PlayerSummary } from '../../engine/types'
import { submitAndReport } from '../../live/liveGestures'
import { useIsLiveMode } from '../../live/liveReact'
import { useLiveStore } from '../../live/liveStore'
import { useClockStore } from '../../state/clockStore'
import { requestConfirm } from '../../state/confirmStore'
import { useGameStore } from '../../state/gameStore'

/** Who wins at once if `seat` gives up, or null if at least two sides play on. */
export function winnerWithout(seat: string, players: readonly PlayerSummary[]): string | null {
  const left = players.filter((p) => p.id !== seat && !p.out)
  const teams = left.map((p) => p.team)
  if (teams.some((team) => team?.withViewer)) return null
  if (left.length === 1) return left[0]!.name
  const oneTeam = left.length === 2 && teams[0]?.mate === left[1]!.name
  return oneTeam ? left.map((p) => p.name).join(' and ') : null
}

/** "Forfeit Game" in the menu, for as long as the seat is in the game. */
export function ForfeitEntry({ onPick }: { onPick: () => void }) {
  const live = useIsLiveMode()
  const seat = useConsoleStore((s) => s.activeSeat)
  const players = useGameStore((s) => s.players)
  const over = useGameStore((s) => s.phase === 'GAME_OVER')
  const timeUp = useClockStore((s) => s.clocks?.timeUp ?? false)
  // A game keeps the server it was started with, and older servers don't know the command.
  const offered = useLiveStore((s) => s.wireView?.state.forfeited !== undefined)
  const me = players.find((p) => p.id === seat)
  if (!live || !offered || !seat || !me || me.out || over || timeUp) return null

  const ask = async () => {
    onPick()
    const winner = winnerWithout(seat, players)
    const sure = await requestConfirm({
      title: 'Forfeit the game?',
      detail: `${winner ? `${winner} will win.` : 'All your pieces will be destroyed.'} You can’t undo this.`,
      confirmLabel: 'Forfeit',
      denyLabel: 'Keep playing',
    })
    if (sure) await submitAndReport({ '@type': 'Forfeit', player: seat })
  }
  return (
    <button
      type="button"
      role="menuitem"
      className="hud-topbar__menu-popover-item"
      onClick={() => void ask()}
    >
      Forfeit Game
    </button>
  )
}

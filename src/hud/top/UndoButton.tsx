import { useState } from 'react'
import { useIsLiveMode } from '../../live/liveReact'
import { reportOutcome } from '../../live/liveGestures'
import { submitUndo, useUndoableMoves } from '../../live/undoMove'
import { useClockStore } from '../../state/clockStore'
import { useGameStore } from '../../state/gameStore'

/** Beside the menu, where it can be reached from every screen. Only in games with the option. */
export function UndoButton() {
  const live = useIsLiveMode()
  const moves = useUndoableMoves()
  const over = useGameStore((s) => s.phase === 'GAME_OVER')
  const timeUp = useClockStore((s) => s.clocks?.timeUp ?? false)
  const [sending, setSending] = useState(false)
  if (!live || moves === null || over || timeUp) return null

  const undo = async () => {
    setSending(true)
    const outcome = await submitUndo()
    setSending(false)
    if (outcome) reportOutcome(outcome)
  }
  return (
    <button
      type="button"
      className="hud-topbar__menu-button hud-topbar__undo"
      aria-label="Undo"
      title={moves > 0 ? 'Undo your last move' : 'Nothing to undo'}
      disabled={moves === 0 || sending}
      onClick={() => void undo()}
    >
      <svg viewBox="0 0 24 24" aria-hidden="true">
        <path d="M9 5 4 10l5 5M4 10h10a5 5 0 0 1 0 10h-3" />
      </svg>
    </button>
  )
}

/**
 * useStatusLine — the always-visible status-line header (round/phase/turn/seat/connection),
 * split out of ScreenView.tsx so BOTH the panel's persistent chrome (ConsolePanel.tsx, compact
 * header — doc 03 follow-up "revised information architecture") and the Overview tab's fuller
 * per-screen header (ScreenView.tsx) can use the same live-updating line. Independent of
 * `store.view` by design (doc 03 §3.3): re-fetches `session.status()` whenever connection/seat/
 * turn/event signals change. Best-effort: a failed fetch (e.g. no seat yet) shows a dim
 * placeholder instead of crashing the panel.
 */
import { useEffect, useState } from 'react'
import { formatStatusLine } from 'sc-console/core'
import type { GameStatus } from 'sc-console/core'
import { useConsole } from './useConsole'
import { useConsoleStore } from './consoleStore'
import { connectionLabel } from './connectionLabel'

/** `enabled: false` (panel closed) sends no status requests. */
export function useStatusLine(enabled = true): string {
  const { session } = useConsole()
  const connectionState = useConsoleStore((s) => s.connectionState)
  const activeSeat = useConsoleStore((s) => s.activeSeat)
  const hotseat = useConsoleStore((s) => s.hotseat)
  const lastSeq = useConsoleStore((s) => s.lastSeq)
  const currentPlayer = useConsoleStore((s) => s.currentPlayer)
  const eventCount = useConsoleStore((s) => s.eventTail.length)
  const [line, setLine] = useState('⏵ (status unavailable)')

  useEffect(() => {
    if (!enabled) return
    let cancelled = false
    session
      .status()
      .then((status: GameStatus) => {
        if (cancelled) return
        setLine(
          formatStatusLine(status, {
            activeSeat,
            hotseat,
            connection: activeSeat ? connectionLabel(connectionState) : undefined,
            lastSeq,
          }),
        )
      })
      .catch(() => {
        if (!cancelled) setLine('⏵ (status unavailable — no seat connected?)')
      })
    return () => {
      cancelled = true
    }
    // currentPlayer/eventCount aren't read directly above, but both signal "something happened
    // server-side that could change round/phase/turn" — re-fetch status on either.
  }, [enabled, session, connectionState, activeSeat, hotseat, lastSeq, currentPlayer, eventCount])

  return line
}

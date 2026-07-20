/**
 * ScreenView — the monospace screen renderer + `ScreenTabs` selector (doc 03 §3.3). Together
 * these are the React re-expression of `ui-console/src/tui/screens.ts`'s `show*` functions +
 * `playLoop.ts`'s frame header: an always-on status-line header (fetched independently via
 * `session.status()`, NOT from `store.view` — `formatStatusLine` is "used standalone (`status`)
 * and as the header of most other screens", per `core/format/status.ts`) followed by the
 * selected screen's body, or the raw `JSON.stringify(view, null, 2)` when the `raw` toggle is on
 * (mirrors the terminal's `--raw`, which dumps the same view for every screen — see
 * `tui/screens.ts`'s `showBoard`/`showPlanet`/etc., all `if (isRaw) return raw(ctx, view)`).
 *
 * The context-aware default screen (doc 03 §3.3) is applied here, not in the store: while the
 * user hasn't manually picked a tab (`ScreenTabs`' onClick flips a local ref via `markManual`),
 * every view refresh re-runs `defaultScreen(view)` and nudges `consoleStore.screen` to match.
 * This keeps `consoleStore` a passive projection (Stream B's frozen shape has a plain
 * `screen`/`setScreen`, no "auto vs. manual" concept) while still satisfying "the default screen
 * should be context-aware" — the auto/manual distinction is pure UI policy, owned here.
 */
import { useEffect, useState } from 'react'
import { formatStatusLine, indexView } from 'sc-console/core'
import type { GameStatus } from 'sc-console/core'
import { useConsole } from './useConsole'
import { useConsoleStore } from './consoleStore'
import type { ScreenKey } from './consoleStore'
import { buildScreenLines } from './screenBuilders'
import { connectionLabel } from './connectionLabel'
import './ScreenView.css'

const SCREENS: ScreenKey[] = ['status', 'board', 'planet', 'player', 'hand', 'battle', 'setup']

export function ScreenTabs({ onManualSelect }: { onManualSelect: () => void }) {
  const screen = useConsoleStore((s) => s.screen)
  const setScreen = useConsoleStore((s) => s.setScreen)

  return (
    <div className="console-tabs" role="tablist" aria-label="Console screens">
      {SCREENS.map((key) => (
        <button
          key={key}
          type="button"
          role="tab"
          aria-selected={screen === key}
          className={
            screen === key ? 'console-tabs__tab console-tabs__tab--active' : 'console-tabs__tab'
          }
          onClick={() => {
            onManualSelect()
            setScreen(key)
          }}
        >
          {key}
        </button>
      ))}
    </div>
  )
}

/** Status-line header — independent of `store.view` by design (doc 03 §3.3): re-fetches
 *  `session.status()` whenever connection/seat/turn/event signals change. Best-effort: a failed
 *  fetch (e.g. no seat yet) shows a dim placeholder instead of crashing the panel. */
function useStatusLine(): string {
  const { session } = useConsole()
  const connectionState = useConsoleStore((s) => s.connectionState)
  const activeSeat = useConsoleStore((s) => s.activeSeat)
  const hotseat = useConsoleStore((s) => s.hotseat)
  const lastSeq = useConsoleStore((s) => s.lastSeq)
  const currentPlayer = useConsoleStore((s) => s.currentPlayer)
  const eventCount = useConsoleStore((s) => s.eventTail.length)
  const [line, setLine] = useState('⏵ (status unavailable)')

  useEffect(() => {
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
  }, [session, connectionState, activeSeat, hotseat, lastSeq, currentPlayer, eventCount])

  return line
}

export function ScreenView() {
  const { session } = useConsole()
  const screen = useConsoleStore((s) => s.screen)
  const screenArg = useConsoleStore((s) => s.screenArg)
  const setScreen = useConsoleStore((s) => s.setScreen)
  const view = useConsoleStore((s) => s.view)
  const activeSeat = useConsoleStore((s) => s.activeSeat)
  const [raw, setRaw] = useState(false)
  const statusLine = useStatusLine()

  let body: string
  if (!view) {
    body = screen === 'status' ? '' : '(no view yet — add a seat to connect)'
  } else if (raw) {
    body = JSON.stringify(view, null, 2)
  } else {
    body = buildScreenLines(screen, view, session.catalog, screenArg, activeSeat).join('\n')
  }

  const planetIds =
    screen === 'planet' && view
      ? indexView(view)
          .placedPlanets.map((p) => p.id)
          .sort()
      : []
  const playerIds = screen === 'player' && view ? [...indexView(view).players.keys()].sort() : []

  return (
    <div className="console-screen">
      <div className="console-screen__toolbar">
        {planetIds.length > 0 && (
          <select
            aria-label="Planet"
            value={screenArg ?? ''}
            onChange={(e) => setScreen('planet', e.target.value || undefined)}
          >
            <option value="">— pick a planet —</option>
            {planetIds.map((id) => (
              <option key={id} value={id}>
                {id}
              </option>
            ))}
          </select>
        )}
        {playerIds.length > 0 && (
          <select
            aria-label="Player"
            value={screenArg ?? activeSeat ?? ''}
            onChange={(e) => setScreen('player', e.target.value || undefined)}
          >
            {playerIds.map((id) => (
              <option key={id} value={id}>
                {id}
              </option>
            ))}
          </select>
        )}
        <label className="console-screen__raw-toggle">
          <input type="checkbox" checked={raw} onChange={(e) => setRaw(e.target.checked)} />
          raw
        </label>
      </div>
      <div className="console-screen__status">{statusLine}</div>
      <div className="console-screen__body-scroll">
        <pre className="console-screen__body">{body}</pre>
      </div>
    </div>
  )
}

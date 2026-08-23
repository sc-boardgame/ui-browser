/**
 * ScreenView — the monospace screen renderer + `ScreenTabs` selector (doc 03 §3.3). Together
 * these are the React re-expression of `ui-console/src/tui/screens.ts`'s `show*` functions +
 * `playLoop.ts`'s frame header: an always-on status-line header (fetched independently via
 * `session.status()`, NOT from `store.view` — `formatStatusLine` is "used standalone (`status`)
 * and as the header of most other screens", per `core/format/status.ts`) followed by the
 * selected screen's body, or a raw JSON dump when the `raw` toggle is on. The raw payload is
 * screen-dependent, not a blanket `JSON.stringify(view, null, 2)`: every screen dumps `view`
 * EXCEPT 'legalcmd', which dumps the legal commands' wire JSON (mirrors the terminal's
 * `showLegalCmd` — `if (isRaw) return raw(ctx, commands.map((c) => toWireJson(c)))` — since
 * `legalcmd`'s data source is `liveStore`'s `legal` array, not `view`; see `rawPayload.ts` for
 * the full mapping and rationale).
 *
 * The context-aware default screen (doc 03 §3.3) is applied here, not in the store: while the
 * user hasn't manually picked a tab (`ScreenTabs`' onClick flips a local ref via `markManual`),
 * every view refresh re-runs `defaultScreen(view)` and nudges `consoleStore.screen` to match.
 * This keeps `consoleStore` a passive projection (Stream B's frozen shape has a plain
 * `screen`/`setScreen`, no "auto vs. manual" concept) while still satisfying "the default screen
 * should be context-aware" — the auto/manual distinction is pure UI policy, owned here.
 */
import { useState } from 'react'
import type React from 'react'
import { indexView } from 'sc-console/core'
import { useConsole } from './useConsole'
import { useConsoleStore } from './consoleStore'
import { buildScreenLines } from './screenBuilders'
import { buildRawPayload } from './rawPayload'
import { useStatusLine } from './useStatusLine'
import { useLiveStore } from '../live/liveStore'
import { SCREENS } from './screenList'
import { wheelToHorizontalScroll } from './screenTabsWheel'
import './ScreenView.css'

export function ScreenTabs({ onManualSelect }: { onManualSelect: () => void }) {
  const screen = useConsoleStore((s) => s.screen)
  const setScreen = useConsoleStore((s) => s.setScreen)

  // The strip overflows on desktop (measured: 597px of tabs in a 480px panel) and a wheel's
  // deltaY does not scroll a horizontally-overflowing box, so it is borrowed here. The arithmetic
  // — including when NOT to claim the event — lives in `screenTabsWheel.ts`; see its header.
  const onWheel = (e: React.WheelEvent<HTMLDivElement>) => {
    const strip = e.currentTarget
    const pan = wheelToHorizontalScroll(strip, e)
    if (!pan.preventDefault) return
    strip.scrollLeft = pan.scrollLeft
    e.preventDefault()
  }

  return (
    <div className="console-tabs" role="tablist" aria-label="Console screens" onWheel={onWheel}>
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

export function ScreenView() {
  const { session } = useConsole()
  const screen = useConsoleStore((s) => s.screen)
  const screenArg = useConsoleStore((s) => s.screenArg)
  const setScreen = useConsoleStore((s) => s.setScreen)
  const view = useConsoleStore((s) => s.view)
  const activeSeat = useConsoleStore((s) => s.activeSeat)
  // 'legalcmd' needs the active seat's legal-command set, which lives in `liveStore` (the
  // map-bridge's coalesced cache — see consoleStore.ts's `ScreenKey` doc), not `view`. Narrow
  // selector, same convention as every other store read here — read even when the current screen
  // isn't 'legalcmd' so switching TO it doesn't need an extra render to catch up.
  const legal = useLiveStore((s) => s.legal)
  const [raw, setRaw] = useState(false)
  const statusLine = useStatusLine()

  let body: string
  if (!view) {
    body = screen === 'status' ? '' : '(no view yet — add a seat to connect)'
  } else if (raw) {
    body = buildRawPayload(screen, view, legal)
  } else {
    body = buildScreenLines(screen, view, session.catalog, screenArg, activeSeat, legal).join('\n')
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

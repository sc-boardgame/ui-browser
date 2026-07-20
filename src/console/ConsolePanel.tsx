/**
 * ConsolePanel — the right-edge vertical toggle + the persistent floating top-right panel (doc
 * 03 §3.1/§3.2). This is the "visualization of the separate ui-console/ application" the prompt
 * asks for: a monospace, terminal-themed panel showing the live status/board/planet/player/hand/
 * battle/setup screens and the event feed over the SAME `sc-console/core` `GameSession` the
 * terminal client drives.
 *
 * Deliberately NOT `common/Modal.tsx`: `Modal` closes on outside-`pointerdown`/Escape, which
 * would make the panel vanish the instant a user clicks the map — exactly wrong for a console
 * that must survive interacting with the map (the whole point of Phase 3). This panel closes
 * ONLY via its own toggle/close button. It also does not portal into the shared `.hud-pop-layer`
 * node `Modal`/`Card`'s enlarge overlay use (doc 03 says that's optional, "if desired") — it's a
 * plain fixed-position box directly in the HUD tree, stacked at the same `--z-hud-pop` layer via
 * its own `pointer-events: auto` root, so it doesn't compete with transient hover-enlarge popups
 * for one shared DOM node.
 *
 * Mirrors `LeftRail.tsx`'s fixed-edge toggle pattern, flipped to the right, and
 * `ResourceSummaryPanel.tsx`'s `role="button"` + Enter/Space keydown pattern for the toggle
 * (rather than a native `<button>`) for HUD-wide accessibility-pattern consistency.
 */
import { useEffect, useReducer, type CSSProperties, type KeyboardEvent } from 'react'
import { useConsole } from './useConsole'
import { useConsoleStore } from './consoleStore'
import { colorForPlayer } from './browserAnsi'
import { ConnectBar } from './ConnectBar'
import { ScreenTabs, ScreenView } from './ScreenView'
import { useScreenAutoSelect } from './useScreenAutoSelect'
import { EventFeed } from './EventFeed'
import './ConsolePanel.css'

export function ConsolePanel() {
  const { session } = useConsole()
  const open = useConsoleStore((s) => s.open)
  const toggleOpen = useConsoleStore((s) => s.toggleOpen)
  const activeSeat = useConsoleStore((s) => s.activeSeat)
  const baseUrl = useConsoleStore((s) => s.baseUrl)
  const { markManual } = useScreenAutoSelect()

  // Best-effort catalog load: `GameSession.catalog` is a plain mutable field (not itself
  // store-reactive — see doc 02), so screens degrade to raw ids until this resolves. Re-runs
  // whenever the session is reconstructed (a `connect()`), since a new session starts with no
  // catalog again. `forceRerender` is the cheapest way to make the panel notice the mutation
  // (session.catalog isn't in consoleStore — it's a session-owned field, per Stream B's frozen
  // ConsoleContext shape).
  const [, forceRerender] = useReducer((n: number) => n + 1, 0)
  useEffect(() => {
    let cancelled = false
    session
      .loadCatalog()
      .then(() => {
        if (!cancelled) forceRerender()
      })
      .catch(() => {
        // No catalog yet (not connected, or the server has none) — screens degrade gracefully.
      })
    return () => {
      cancelled = true
    }
  }, [session, baseUrl])

  const onToggleKeyDown = (e: KeyboardEvent) => {
    if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault()
      toggleOpen()
    }
  }

  const accent = colorForPlayer(activeSeat)
  const panelStyle: CSSProperties = accent ? ({ '--console-accent': accent } as CSSProperties) : {}

  return (
    <>
      <div
        className="console-toggle"
        role="button"
        tabIndex={0}
        aria-pressed={open}
        aria-label={open ? 'Close console' : 'Open console'}
        onClick={toggleOpen}
        onKeyDown={onToggleKeyDown}
      >
        Console
      </div>

      {open && (
        <div className="console-panel" role="dialog" aria-label="Console" style={panelStyle}>
          <div className="console-panel__header">
            <span className="console-panel__title">sc-console</span>
            <button
              type="button"
              className="console-panel__close"
              aria-label="Close console"
              onClick={toggleOpen}
            >
              ×
            </button>
          </div>
          <ConnectBar />
          <ScreenTabs onManualSelect={markManual} />
          <ScreenView />
          <EventFeed />
          {/* Stream D's <DoMenu/> (the legal-command drill-down + send) mounts here — wired in
              by the orchestrator once both streams land. Deliberately empty: this file must not
              import or reference any Stream-D symbol (doc 03's parallel-safety contract). */}
          <div className="console-action-region" />
        </div>
      )}
    </>
  )
}

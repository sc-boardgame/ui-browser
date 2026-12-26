/**
 * ConsolePanel — the right-edge vertical toggle + the persistent floating top-right panel. This
 * is the "visualization of the separate ui-console/ application" the prompt asks for, but NOT a
 * 1:1 clone of the terminal's screen list: the user wants the panel organized around what a
 * player actually needs — the live log, the ability to act, and (optionally) the raw
 * board/player/etc. visualization — rather than surfacing
 * "board/planet/player/hand/battle/setup" as the top-level chrome.
 */
import { useEffect, useReducer, useState, type CSSProperties } from 'react'
import { useConsole } from './useConsole'
import { useConsoleStore } from './consoleStore'
import { colorForPlayer } from './browserAnsi'
import { ConnectBar } from './ConnectBar'
import { ScreenTabs, ScreenView } from './ScreenView'
import { useScreenAutoSelect } from './useScreenAutoSelect'
import { useStatusLine } from './useStatusLine'
import { EventFeed } from './EventFeed'
import { DoMenu } from './DoMenu'
import { DebugPanel } from './DebugPanel'
import { BugReportPanel } from './BugReportPanel'
import './ConsolePanel.css'

type PanelTab = 'log' | 'actions' | 'overview' | 'debug' | 'bugreport'

const TABS: { key: PanelTab; label: string }[] = [
  { key: 'log', label: 'Log' },
  { key: 'actions', label: 'Actions' },
  { key: 'overview', label: 'Overview' },
  ...(import.meta.env.DEV ? [{ key: 'debug' as const, label: 'Debug' }] : []),
  // console-tabs task: sits next to Debug, same tab-bar styling/structure as every entry above.
  { key: 'bugreport', label: 'Bugreport' },
]

export function ConsolePanel() {
  const { session } = useConsole()
  const open = useConsoleStore((s) => s.open)
  const toggleOpen = useConsoleStore((s) => s.toggleOpen)
  const activeSeat = useConsoleStore((s) => s.activeSeat)
  const baseUrl = useConsoleStore((s) => s.baseUrl)
  const { markManual } = useScreenAutoSelect()
  const statusLine = useStatusLine(open)
  const [activeTab, setActiveTab] = useState<PanelTab>('log')
  const pendingConfirm = useConsoleStore((s) => s.pendingConfirm)
  const overviewScreen = useConsoleStore((s) => s.screen)
  // "current screen" for a bug report's client context (Contract 2): the top-level tab, plus —
  // when it's Overview — which Overview sub-screen, since "Overview" alone wouldn't say whether
  // they were looking at the board or the legal-command list.
  const currentScreenForReport = activeTab === 'overview' ? `overview:${overviewScreen}` : activeTab

  // Narrow selector; fires only when the mailbox transitions to non-null, never on every render.
  useEffect(() => {
    if (pendingConfirm) setActiveTab('actions')
  }, [pendingConfirm])

  // Best-effort catalog load: `GameSession.catalog` is a plain mutable field, so screens degrade
  // to raw ids until this resolves. Re-runs whenever the session is reconstructed (a `connect`),
  // since a new session starts with no catalog again.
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

  // B4c: opening the panel after a quiet period must not show a stale view.
  //
  // Fires on the false→true transition only: this component mounts once, with `open: false`
  // (`HudOverlay` renders it unconditionally), so there is no mount-time fetch to suppress.
  useEffect(() => {
    if (!open) return
    void session
      .view()
      .then(({ seq, view }) => useConsoleStore.getState().setView(view, seq))
      .catch(() => {
        /* best-effort — see comment above */
      })
  }, [open, session])

  const accent = colorForPlayer(activeSeat)
  const panelStyle: CSSProperties = accent ? ({ '--console-accent': accent } as CSSProperties) : {}

  // It is now `hud/top/TopBar.tsx`'s "Open Console" item. The fragment stays a fragment rather
  // than collapsing to the panel's own element: `{open && …}` still has to render nothing when
  // closed, and keeping the shape makes a future sibling (a portal, a toast) a one-line addition
  // rather than a re-indent of the whole return.
  return (
    <>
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

          {/* Persistent chrome — visible regardless of which tab is active. */}
          <ConnectBar />
          <div className="console-panel__statusline">{statusLine}</div>

          <div className="console-tabbar" role="tablist" aria-label="Console panel sections">
            {TABS.map(({ key, label }) => (
              <button
                key={key}
                type="button"
                role="tab"
                aria-selected={activeTab === key}
                className={
                  activeTab === key
                    ? 'console-tabbar__tab console-tabbar__tab--active'
                    : 'console-tabbar__tab'
                }
                onClick={() => setActiveTab(key)}
              >
                {label}
              </button>
            ))}
          </div>

          <div className="console-tabpanes">
            {/* Log + Actions stay mounted (CSS-hidden when inactive) so scroll position / an
                in-progress command-menu drill-down survives switching tabs. */}
            <div
              className={
                activeTab === 'log' ? 'console-tabpane console-tabpane--active' : 'console-tabpane'
              }
            >
              <EventFeed />
            </div>
            <div
              className={
                activeTab === 'actions'
                  ? 'console-tabpane console-tabpane--active'
                  : 'console-tabpane'
              }
            >
              <DoMenu />
            </div>
            {/* Debug stays mounted too (same reasoning as Log/Actions) so an in-progress
                race/unit/planet/area selection survives switching tabs. */}
            {import.meta.env.DEV && (
              <div
                className={
                  activeTab === 'debug'
                    ? 'console-tabpane console-tabpane--active'
                    : 'console-tabpane'
                }
              >
                <DebugPanel />
              </div>
            )}
            {/* Bugreport stays mounted too, for the strongest reason of any tab here: switching
                away must never lose a carefully-typed report the user hasn't submitted yet. */}
            <div
              className={
                activeTab === 'bugreport'
                  ? 'console-tabpane console-tabpane--active'
                  : 'console-tabpane'
              }
            >
              <BugReportPanel
                active={activeTab === 'bugreport'}
                currentScreen={currentScreenForReport}
              />
            </div>
            {/* Overview has no equivalent "lose my place" state worth preserving — mount/unmount
                freely instead of paying for an always-mounted (rarely used) screen renderer. */}
            {activeTab === 'overview' && (
              <div className="console-tabpane console-tabpane--active console-tabpane--overview">
                <ScreenTabs onManualSelect={markManual} />
                <ScreenView />
              </div>
            )}
          </div>
        </div>
      )}
    </>
  )
}

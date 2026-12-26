/**
 * ConsolePanel — the right-edge vertical toggle + the persistent floating top-right panel (doc
 * 03 §3.1/§3.2, revised per the follow-up "information architecture" pass below). This is the
 * "visualization of the separate ui-console/ application" the prompt asks for, but NOT a 1:1
 * clone of the terminal's screen list: the user wants the panel organized around what a player
 * actually needs — the live log, the ability to act, and (optionally) the raw board/player/etc.
 * visualization — rather than surfacing "board/planet/player/hand/battle/setup" as the top-level
 * chrome.
 *
 * Structure:
 *  - Persistent chrome (visible on every tab): `<ConnectBar/>` (connection/seat/hotseat/resync)
 *    + a compact always-on status line (`useStatusLine`, shared with `ScreenView`'s own fuller
 *    per-screen header inside the Overview tab).
 *  - Four top-level tabs, local `activeTab` state (NOT added to `consoleStore` — that store is
 *    frozen for Streams C/D, and "which panel tab is showing" is pure chrome-local UI state with
 *    no session/store meaning):
 *      · **Log** (default) — `<EventFeed/>`, the live event/state-change narration. Primary.
 *      · **Actions** — Stream D's `<DoMenu/>`, the legal-command drill-down + confirm/send. The
 *        only Stream-D symbol this file imports (doc 04's finished, committed surface).
 *      · **Overview** — ALL the ui-console visualization screens (status/board/planet/player/
 *        hand/battle/setup), demoted to optional: `<ScreenTabs/>` + `<ScreenView/>` become the
 *        sub-navigation/content of this one tab instead of the panel's primary chrome.
 *      · **Debug** — `<DebugPanel/>`, a pure client-side visual debug helper ("place units on an
 *        area"). Deliberately NOT wired to `sc-console`/the command pipeline at all: it reads/
 *        writes only `src/state/debugStore.ts`, a dedicated client-only store, so it can never
 *        transmit anything to the server and survives `gameStore` being re-seeded on every live
 *        view refresh.
 *  - Log, Actions, and Debug stay MOUNTED at all times and are toggled via CSS
 *    (`.console-tabpane` / `--active`, `display:none` otherwise) so an in-progress `DoMenu`
 *    drill-down, the event feed's scroll position, or an in-progress Debug selection survives
 *    switching away and back. Overview mounts/unmounts freely (conditional render) — it has no
 *    equivalent "lose my place" state worth preserving.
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
 * (rather than a native `<button>`) for HUD-wide accessibility-pattern consistency. The top-level
 * tab bar reuses `ScreenTabs`' native-`<button role="tab">` pattern instead (already Enter/Space/
 * click accessible via native button semantics, and keeps the two tab bars visually consistent).
 *
 * hookup Phase 3, M4 (doc 04 §4.1): the confirm/editor handoff mailbox (`consoleStore.
 * pendingConfirm`) needs a narrow imperative channel into this file's component-local `activeTab`
 * state — a map gesture setting the mailbox must land the user on Actions, but `activeTab` itself
 * stays local (Stream D's original decision; the mailbox is not a second source of truth for tab
 * state). This subscribes to `pendingConfirm` becoming non-null and flips `activeTab` itself,
 * rather than lifting tab state into the store.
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

  // hookup Phase 3, M4 (doc 04 §4.1): a map gesture (or the chooser's "open in console") set the
  // confirm mailbox — jump to Actions so `DoMenu` (which renders it) is visible. Narrow selector;
  // fires only when the mailbox transitions to non-null, never on every render.
  useEffect(() => {
    if (pendingConfirm) setActiveTab('actions')
  }, [pendingConfirm])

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

  // B4c (doc .../iteration5/07): opening the panel after a quiet period must not show a stale
  // view. `sessionWiring.ts`'s `scheduleViewRefresh` only ever fires from an INCOMING EVENT (its
  // gate is "is the panel open right now", never "did the panel just open") — so a panel that was
  // closed for the whole quiet period never refetches on its own, and opening it later shows
  // whatever `view` happened to be (possibly `undefined`, possibly stale). Best-effort, same
  // degrade-gracefully pattern as this component's own catalog-load effect above: a failure just
  // leaves the existing (stale) view in place, surfaced elsewhere via connection-state/notices.
  //
  // ⚠ **This used to live in the screen-edge toggle's click handler, and that was the bug this
  // move fixes** — not merely a refactor forced by the toggle's removal (maintainer request: the
  // console button moved into the top-bar menu). Hanging the refresh off ONE button meant every
  // other way of opening the panel skipped it: `live/hud/EventCardOptionsRow.tsx`'s former "open in
  // console" escape hatch (since removed) was a bare `setState({ open: true })`, so the panel it opens
  // could show a stale view, and the new menu item would have inherited exactly that. As an effect
  // on `open` it covers every opener, present and future, including a store write from a test.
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

  // The screen-edge `.console-toggle` tab that used to sit here is GONE — maintainer request:
  // *"Move the console button to the menu."* It is now `hud/top/TopBar.tsx`'s "Open Console" item.
  // The fragment stays a fragment rather than collapsing to the panel's own element: `{open && …}`
  // still has to render nothing when closed, and keeping the shape makes a future sibling (a
  // portal, a toast) a one-line addition rather than a re-indent of the whole return.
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
                activeTab === 'log'
                  ? 'console-tabpane console-tabpane--active'
                  : 'console-tabpane'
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
                  activeTab === 'debug' ? 'console-tabpane console-tabpane--active' : 'console-tabpane'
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
              <BugReportPanel active={activeTab === 'bugreport'} currentScreen={currentScreenForReport} />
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

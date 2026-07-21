/**
 * DoMenu — the "do ▸ open command menu" affordance and the legal-command drill-down (hookup
 * Phase 2, Stream D — 04 §4.1), the React re-expression of the terminal's `doMenu.ts`. It is
 * SELF-CONTAINED: it reads `useConsole()` + narrow `useConsoleStore` selectors + its own local
 * state and needs no props, so the orchestrator can drop `<DoMenu/>` straight into the slot Stream
 * C leaves in ConsolePanel.tsx.
 *
 * On open it fetches `session.legalCommands()` (empty ⇒ a "Nothing to do — waiting for …" line),
 * builds the lazy `buildMenuTree`, derives a presentation-only context banner from the view's top
 * frame, and renders the current level as a clickable list. Navigation (`menuReducer`) is UI-local
 * — never added to consoleStore. Groups push (calling `children()` lazily); plain leaves go to the
 * confirm screen; a collapsed-count leaf opens its editor first. Whenever `consoleStore.lastSeq`
 * advances past the seq the tree was built at (another seat acted), the menu re-fetches + rebuilds,
 * preserving the path where the same nodes still exist (else resetting toward the root with a notice).
 */
import { useEffect, useReducer, useRef, useState } from 'react'
import { buildMenuTree, labelOrder, topFrame } from 'sc-console/core'
import type { CatalogIndex, Command, Frame, MenuNode, PlayerView } from 'sc-console/core'
import { useConsole } from './useConsole'
import { useConsoleStore } from './consoleStore'
import {
  currentLevel,
  initialMenuState,
  isRoot,
  leafOpensEditor,
  menuReducer,
  seatChangeForcesMenuRebuild,
} from './menuNav'
import { ConfirmSend } from './ConfirmSend'
import './DoMenu.css'

const NAV_HINT = '(menu navigation is local — nothing reaches the game until you confirm Send)'

function planetName(catalog: CatalogIndex | undefined, id: string): string {
  return catalog ? catalog.planetName(id) : id
}

/** Presentation-only "why these commands are on offer" banner from the view's top frame (§4.1). */
function contextBanner(view: PlayerView, catalog: CatalogIndex | undefined): string {
  const frame: Frame | undefined = topFrame(view)
  if (!frame) return 'your move'
  switch (frame['@kind']) {
    case 'SetupFrame':
      if (frame.pendingBaseDecision)
        return `Setup — base decision owed for ${planetName(catalog, frame.pendingBaseDecision.planet)}`
      if (frame.pendingZAxisRoutePlacement.length > 0)
        return `Setup — z-axis route placement (${frame.pendingZAxisRoutePlacement.join(', ')} to act)`
      return `Setup — step ${frame.step}`
    case 'PlanningFrame':
      return 'Planning — place an order'
    case 'ExecutionFrame':
      return frame.revealed
        ? `Order revealed: ${labelOrder(frame.revealed)} — execute it or take an event card`
        : 'Your execution turn — reveal an order first'
    case 'BuildFrame':
      return `Build order on ${planetName(catalog, frame.planet)} — step ${frame.step} (built ${frame.unitsBuilt}) · pass advances`
    case 'MobilizeFrame':
      return `Mobilize on ${planetName(catalog, frame.planet)} — move/transport units, or pass to close`
    case 'BattleFrame':
      return `Battle on ${planetName(catalog, frame.planet)} area ${frame.areaIndex} — step ${frame.step}${frame.awaiting ? ` (${frame.awaiting} to act)` : ''}`
    case 'RegroupingFrame':
      return 'Regrouping — play event cards / discard to hand limit'
    case 'GameOverFrame':
      return `Game over — ${frame.kind} victory: ${frame.winners.join(', ')}`
    default:
      return 'your move'
  }
}

type Screen =
  | { kind: 'button' }
  | { kind: 'loading' }
  | { kind: 'empty'; message: string }
  | { kind: 'menu' }
  | { kind: 'confirm'; command: Command; autoEdit: boolean }

type BuildResult =
  | { empty: string }
  | { root: MenuNode[]; view: PlayerView; banner: string; seq: number | undefined }

export function DoMenu() {
  const { session } = useConsole()
  const activeSeat = useConsoleStore((s) => s.activeSeat)
  const lastSeq = useConsoleStore((s) => s.lastSeq)

  const [screen, setScreen] = useState<Screen>({ kind: 'button' })
  const [menuState, dispatch] = useReducer(menuReducer, undefined, initialMenuState)
  const [menuView, setMenuView] = useState<PlayerView | undefined>(undefined)
  const [banner, setBanner] = useState('')
  const [notice, setNotice] = useState<string[]>([])
  const prevSeatRef = useRef(activeSeat)

  async function fetchAndBuild(): Promise<BuildResult> {
    const legal = await session.legalCommands()
    if (legal.length === 0) {
      const status = await session.status()
      return {
        empty: `Nothing to do — waiting for ${status.currentPlayer ?? 'the game'} (round ${status.round}, ${status.phase})`,
      }
    }
    const { view } = await session.view()
    const root = buildMenuTree(legal, {
      catalog: session.catalog,
      routes: view.state.routes.map((r) => r.value),
      orderStacks: view.orderStacks,
    })
    return { root, view, banner: contextBanner(view, session.catalog), seq: session.lastSeq }
  }

  async function openMenu() {
    setScreen({ kind: 'loading' })
    setNotice([])
    try {
      const r = await fetchAndBuild()
      if ('empty' in r) {
        setScreen({ kind: 'empty', message: r.empty })
        return
      }
      setMenuView(r.view)
      setBanner(r.banner)
      dispatch({ type: 'open', root: r.root, seq: r.seq })
      setScreen({ kind: 'menu' })
    } catch (err) {
      setScreen({ kind: 'empty', message: `✗ ${(err as Error).message}` })
    }
  }

  /** Reset-to-root rebuild (the `[refresh]` control). */
  async function refreshMenu() {
    try {
      const r = await fetchAndBuild()
      if ('empty' in r) {
        setScreen({ kind: 'empty', message: r.empty })
        return
      }
      setMenuView(r.view)
      setBanner(r.banner)
      dispatch({ type: 'open', root: r.root, seq: r.seq })
      setNotice([])
    } catch {
      /* leave the current menu in place; a later event retriggers a rebuild */
    }
  }

  /** Path-preserving rebuild fired when another seat acted (lastSeq advanced past builtAtSeq). */
  async function refreshStale() {
    try {
      const r = await fetchAndBuild()
      if ('empty' in r) {
        setScreen({ kind: 'empty', message: r.empty })
        return
      }
      setMenuView(r.view)
      setBanner(r.banner)
      dispatch({ type: 'rebuild', root: r.root, seq: r.seq })
    } catch {
      /* transient — a later event retriggers */
    }
  }

  // Event-driven auto-refresh: rebuild whenever the stream has advanced past the tree we're showing.
  useEffect(() => {
    if (screen.kind !== 'menu') return
    if (menuState.builtAtSeq === undefined || lastSeq === undefined) return
    if (lastSeq === menuState.builtAtSeq) return
    void refreshStale()
    // deps intentionally minimal (exhaustive-deps not enforced here); refreshStale reads the latest
    // session/reducer state at call time, and the seq guard prevents re-entry loops.
    // eslint-disable-next-line
  }, [lastSeq, screen.kind, menuState.builtAtSeq])

  // Active-seat change (manual switchSeat OR hotseat auto-switch): the open menu shows the PREVIOUS
  // seat's per-seat-redacted commands, and `lastSeq` does not change across a seat switch, so the
  // staleness effect above never fires. Re-fetch + rebuild for the new seat whenever the seat changes
  // under an open menu (the idle open-button needs nothing — its next open fetches fresh).
  useEffect(() => {
    const previous = prevSeatRef.current
    prevSeatRef.current = activeSeat
    if (seatChangeForcesMenuRebuild(previous, activeSeat, screen.kind !== 'button')) {
      void openMenu()
    }
    // eslint-disable-next-line
  }, [activeSeat])

  function onNodeClick(node: MenuNode, index: number) {
    if (node.kind === 'group') {
      dispatch({ type: 'push', index })
      return
    }
    setNotice([])
    setScreen({ kind: 'confirm', command: node.command, autoEdit: leafOpensEditor(node) })
  }

  function backOrClose() {
    if (isRoot(menuState)) setScreen({ kind: 'button' })
    else dispatch({ type: 'pop' })
  }

  if (!activeSeat) {
    return (
      <div className="dm-root">
        <button className="dm-open-btn" disabled title="add a seat token first">
          do ▸ open command menu
        </button>
      </div>
    )
  }

  if (screen.kind === 'button') {
    return (
      <div className="dm-root">
        <button className="dm-open-btn" onClick={openMenu}>
          do ▸ open command menu
        </button>
      </div>
    )
  }

  if (screen.kind === 'loading') {
    return (
      <div className="dm-root">
        <div className="dm-hint">loading legal commands…</div>
      </div>
    )
  }

  if (screen.kind === 'empty') {
    return (
      <div className="dm-root">
        <div className="dm-empty">{screen.message}</div>
        <div className="dm-extras">
          <button className="dm-btn" onClick={() => setScreen({ kind: 'button' })}>
            [close menu]
          </button>
        </div>
      </div>
    )
  }

  if (screen.kind === 'confirm') {
    return (
      <ConfirmSend
        command={screen.command}
        autoEdit={screen.autoEdit}
        view={menuView}
        onSent={() => {
          setScreen({ kind: 'menu' })
          setNotice(['✓ command accepted'])
        }}
        onBack={(sticky) => {
          setScreen({ kind: 'menu' })
          if (sticky) setNotice(sticky)
        }}
      />
    )
  }

  const level = currentLevel(menuState)
  const root = isRoot(menuState)
  return (
    <div className="dm-root">
      <div className="dm-banner">{banner}</div>
      <div className="dm-hint">{NAV_HINT}</div>
      {notice.length > 0 && <div className="dm-notice">{notice.join('\n')}</div>}
      {menuState.pathTruncated && (
        <div className="dm-notice">
          (some options changed while you were navigating — returned to the nearest still-valid level)
        </div>
      )}
      <ul className="dm-list">
        {level.map((node, i) => (
          <li key={`${node.kind}-${node.label}-${i}`}>
            <button
              className={`dm-row ${node.kind === 'group' ? 'dm-group' : ''}`}
              onClick={() => onNodeClick(node, i)}
            >
              {node.label}
            </button>
          </li>
        ))}
      </ul>
      {root && (
        <div className="dm-extras">
          <button className="dm-btn" onClick={refreshMenu}>
            [refresh]
          </button>
          <button className="dm-btn" disabled title="advanced/debug — deferred stretch (§4.4)">
            [manual compose]
          </button>
        </div>
      )}
      <div className="dm-extras">
        <button className="dm-btn" onClick={backOrClose}>
          {root ? '[close menu]' : '.. back'}
        </button>
      </div>
    </div>
  )
}

export default DoMenu

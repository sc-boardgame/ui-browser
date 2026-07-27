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
 *
 * hookup Phase 3, M4 (doc 04 §4.1): ALSO consumes `consoleStore.pendingConfirm` — the map's
 * confirm/editor handoff mailbox. When it's set, this renders `ConfirmSend` for that command via
 * the SAME `screen.kind === 'confirm'` state a menu-selected leaf uses — not a fork of it. A
 * `source` tag on that screen variant only decides where a RESOLVED confirm returns to: back into
 * the navigated menu for a `'menu'`-sourced leaf, or to the idle button for a `'mailbox'`-sourced
 * one (clearing the mailbox either way — on send success AND on back/cancel/rejection). A
 * payment-bearing mailbox command (e.g. `BuildUnit`) opens `PaymentEditor` on Edit exactly like a
 * plain (non-collapsed) menu leaf would — `autoEdit: false`, since the server already supplied a
 * canonical payment (this isn't a collapsed combinatorial count to pre-select from).
 */
import { useEffect, useReducer, useRef, useState } from 'react'
import { buildMenuTree } from 'sc-console/core'
import type { Command, MenuNode, PlayerView } from 'sc-console/core'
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
import { shouldAutoRefresh } from './refreshPolicy'
import { contextBanner } from './contextBanner'
import { ConfirmSend } from './ConfirmSend'
import './DoMenu.css'

const NAV_HINT = '(menu navigation is local — nothing reaches the game until you confirm Send)'

type Screen =
  | { kind: 'button' }
  | { kind: 'loading' }
  /** `seq` (B4a, doc .../iteration5/07): the seq this "Nothing to do" screen was produced at —
   *  `shouldAutoRefresh` compares it against `consoleStore.lastSeq` so the staleness effect can
   *  react on THIS screen too (re-opening from the root when the game moves on) without
   *  re-firing on every subsequent event once it's already caught up. */
  | { kind: 'empty'; message: string; seq: number | undefined }
  | { kind: 'menu' }
  /** `source` (M4, doc 04 §4.1): 'menu' for a node picked from this component's own drill-down
   *  (resolves back to 'menu'); 'mailbox' for a command handed in via `consoleStore.pendingConfirm`
   *  (resolves back to the idle 'button' screen, clearing the mailbox). */
  | { kind: 'confirm'; command: Command; autoEdit: boolean; source: 'menu' | 'mailbox' }

type BuildResult =
  | { empty: string; seq: number | undefined }
  | { root: MenuNode[]; view: PlayerView; banner: string; seq: number | undefined; legal: Command[] }

export function DoMenu() {
  const { session } = useConsole()
  const activeSeat = useConsoleStore((s) => s.activeSeat)
  const lastSeq = useConsoleStore((s) => s.lastSeq)
  const pendingConfirm = useConsoleStore((s) => s.pendingConfirm)
  const setPendingConfirm = useConsoleStore((s) => s.setPendingConfirm)

  const [screen, setScreen] = useState<Screen>({ kind: 'button' })
  const [menuState, dispatch] = useReducer(menuReducer, undefined, initialMenuState)
  const [menuView, setMenuView] = useState<PlayerView | undefined>(undefined)
  const [banner, setBanner] = useState('')
  const [notice, setNotice] = useState<string[]>([])
  // iteration 5 (doc 05 §4.1): the raw `legal-commands` list this menu was built from, threaded
  // through to `ConfirmSend`/`ResolutionEditor` as `EditorProps.candidates` — see that module's
  // header comment for why this (not a `MenuNode.collapsedCommands` extension) is the plumbing.
  const [legalCommands, setLegalCommands] = useState<Command[]>([])
  const prevSeatRef = useRef(activeSeat)

  async function fetchAndBuild(): Promise<BuildResult> {
    const legal = await session.legalCommands()
    if (legal.length === 0) {
      const status = await session.status()
      return {
        empty: `Nothing to do — waiting for ${status.currentPlayer ?? 'the game'} (round ${status.round}, ${status.phase})`,
        seq: session.lastSeq,
      }
    }
    const { view } = await session.view()
    const root = buildMenuTree(legal, {
      catalog: session.catalog,
      routes: view.state.routes.map((r) => r.value),
      // Without this, a unit offered as a Mobilize/skirmish/etc. choice loses its `a<N>` area
      // suffix (`unitLabel` in sc-console's labels.ts reads the unit's CURRENT area off
      // `ctx.view.state.units` — never `destAreaIndex`, which is where it's going) — see
      // docs/agents/tasks/iteration5/label-verification.md.
      view,
    })
    return { root, view, banner: contextBanner(view, session.catalog), seq: session.lastSeq, legal }
  }

  async function openMenu() {
    setScreen({ kind: 'loading' })
    setNotice([])
    try {
      const r = await fetchAndBuild()
      if ('empty' in r) {
        setScreen({ kind: 'empty', message: r.empty, seq: r.seq })
        return
      }
      setMenuView(r.view)
      setLegalCommands(r.legal)
      setBanner(r.banner)
      dispatch({ type: 'open', root: r.root, seq: r.seq })
      setScreen({ kind: 'menu' })
    } catch (err) {
      setScreen({ kind: 'empty', message: `✗ ${(err as Error).message}`, seq: lastSeq })
    }
  }

  /** Reset-to-root rebuild (the `[refresh]` control, and — B4b, doc .../iteration5/07 — the
   *  after-send path for a menu-sourced command). Returns whether it succeeded, so a caller that
   *  needs a guaranteed-fresh tree (unlike the manual `[refresh]` button, which is content to
   *  leave the old one in place on a transient failure) can fall back to `openMenu()`. */
  async function refreshMenu(): Promise<boolean> {
    try {
      const r = await fetchAndBuild()
      if ('empty' in r) {
        setScreen({ kind: 'empty', message: r.empty, seq: r.seq })
        return true
      }
      setMenuView(r.view)
      setLegalCommands(r.legal)
      setBanner(r.banner)
      dispatch({ type: 'open', root: r.root, seq: r.seq })
      // Explicit even though the `[refresh]` button call site is already on 'menu' (a no-op
      // there): the B4b after-send call site is on 'confirm', and must land back on 'menu'.
      setScreen({ kind: 'menu' })
      setNotice([])
      return true
    } catch {
      /* leave the current menu in place; a later event retriggers a rebuild — EXCEPT right after
       * a send, where the caller (onSent) treats `false` as "fall back to openMenu()" instead. */
      return false
    }
  }

  /** Path-preserving rebuild fired when another seat acted (lastSeq advanced past builtAtSeq). */
  async function refreshStale() {
    try {
      const r = await fetchAndBuild()
      if ('empty' in r) {
        setScreen({ kind: 'empty', message: r.empty, seq: r.seq })
        return
      }
      setMenuView(r.view)
      setLegalCommands(r.legal)
      setBanner(r.banner)
      dispatch({ type: 'rebuild', root: r.root, seq: r.seq })
    } catch {
      /* transient — a later event retriggers */
    }
  }

  // Event-driven auto-refresh (B4a, doc .../iteration5/07): react whenever the stream has
  // advanced past the screen we're showing. 'menu' rebuilds in place (preserving the drilled-down
  // path); 'empty' — the "Nothing to do" screen, which used to ignore every event — re-opens from
  // the root instead (there's no path to preserve). Every other screen ('button'/'loading'/
  // 'confirm') is excluded on purpose; see `shouldAutoRefresh`'s own header for why.
  const builtAtSeq = screen.kind === 'empty' ? screen.seq : menuState.builtAtSeq
  useEffect(() => {
    if (!shouldAutoRefresh(screen.kind, lastSeq, builtAtSeq)) return
    if (screen.kind === 'empty') void openMenu()
    else void refreshStale()
    // deps intentionally minimal (exhaustive-deps not enforced here); refreshStale/openMenu read
    // the latest session/reducer state at call time, and shouldAutoRefresh's seq guard (recording
    // its own seq on both 'menu' and 'empty') prevents re-entry loops.
    // eslint-disable-next-line
  }, [lastSeq, screen.kind, builtAtSeq])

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

  // hookup Phase 3, M4 (doc 04 §4.1): the confirm/editor handoff mailbox. When a map gesture (or
  // the chooser's "open in console") sets `pendingConfirm`, jump straight to the confirm screen
  // for it — pre-empting whatever this component was otherwise showing (an in-progress manual
  // drill-down included; the mailbox is a one-shot imperative channel that always wins, per doc
  // 04 §4.1 — an accepted, documented simplification for this milestone). Best-effort fetch a
  // fresh view for the editor/cost hints (`PaymentEditor`'s worker-availability + tally); a
  // failure just leaves `menuView` as whatever it was (possibly `undefined`), which `ConfirmSend`/
  // `PaymentEditor` already degrade gracefully for.
  useEffect(() => {
    if (!pendingConfirm) return
    setNotice([])
    setScreen({ kind: 'confirm', command: pendingConfirm, autoEdit: false, source: 'mailbox' })
    let cancelled = false
    void session
      .view()
      .then(({ view }) => {
        if (!cancelled) setMenuView(view)
      })
      .catch(() => {
        /* degrade gracefully — ConfirmSend/PaymentEditor both handle `view: undefined` */
      })
    return () => {
      cancelled = true
    }
    // eslint-disable-next-line
  }, [pendingConfirm])

  function onNodeClick(node: MenuNode, index: number) {
    if (node.kind === 'group') {
      dispatch({ type: 'push', index })
      return
    }
    setNotice([])
    setScreen({ kind: 'confirm', command: node.command, autoEdit: leafOpensEditor(node), source: 'menu' })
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
    const { source } = screen
    // M4: a mailbox-sourced confirm clears the mailbox and returns to the idle 'button' screen
    // (there may be no navigated menu tree behind it at all) rather than 'menu' — cleared on EVERY
    // resolution path (send success, Back, and a rejection routed to `onBack` by `ConfirmSend`;
    // NOT on a `reject-editable` retry loop, which `ConfirmSend` keeps internal to itself and never
    // calls `onBack` for — see its own header comment). The 'button' screen renders no notice
    // slot, so a mailbox-sourced sticky (only reachable via a genuine transport error — a
    // rejection on an editable command like `BuildUnit` always loops as `reject-editable` instead)
    // goes to `consoleStore.notices` (the Log tab) instead of `setNotice`, so it's never silently
    // dropped. A menu-sourced confirm is completely unchanged from before M4.
    return (
      <ConfirmSend
        command={screen.command}
        autoEdit={screen.autoEdit}
        view={menuView}
        candidates={legalCommands}
        onSent={() => {
          if (source === 'mailbox') {
            setPendingConfirm(null)
            setScreen({ kind: 'button' })
            return
          }
          // B4b (doc .../iteration5/07): after YOUR OWN accepted command, reset to the root —
          // not `setScreen({kind:'menu'})`, which left the tree on whatever sub-level you'd
          // drilled into (the subsequent `lastSeq` staleness effect then only path-preserving
          // `rebuild`s, which is correct for SOMEONE ELSE's action but wrong for your own).
          // `refreshMenu` is the same reset-to-root `{type:'open'}` path the `[refresh]` button
          // uses; on its failure (which swallows errors and would otherwise leave the
          // definitely-stale old tree in place) fall back to `openMenu()` instead.
          void (async () => {
            const ok = await refreshMenu()
            if (!ok) await openMenu()
            setNotice(['✓ command accepted'])
          })()
        }}
        onBack={(sticky) => {
          if (source === 'mailbox') {
            setPendingConfirm(null)
            setScreen({ kind: 'button' })
            if (sticky) useConsoleStore.getState().pushNotice(sticky.join(' — '))
            return
          }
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

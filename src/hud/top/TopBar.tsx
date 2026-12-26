/**
 * Area 4 — Top bar SHELL (docs .../05-component-specs.md §3, .../03-layout-system.md).
 *
 * OWNERSHIP NOTE for the Phase 7 integration agent: this file gives PhaseIndicator and
 * MenuButton a home with correct layout/pointer-routing, and includes a basic
 * presentational phase strip (highlighting `gameStore.phase`) since the doc marks that
 * optional-but-easy for the HUD agent. Phase 7 additions: the menu button now toggles a
 * small placeholder popover instead of a bare console.log (still a no-op — no real
 * settings system, per doc 05 §3.3: "Opens nothing meaningful yet"); the screen-fixed
 * play-boundary frame lives separately at src/hud/PlayBoundary.tsx (doc 04 §6.6). Phase
 * transitions remain presentational only this iteration (doc 05 §3.2).
 *
 * Hookup Phase 3 truthfulness sweep (M4, doc 04 §4.4): `engine/types.ts`'s `Phase` union grew
 * `'SETUP'`/`'GAME_OVER'` for the live projection (M1's consumer audit deliberately left them OUT
 * of `PHASES` below — they aren't round-phases). Rendering NOTHING for them read as broken rather
 * than intentional (every phase strip slot going dark, with no "active" tab, looks like a bug), so
 * this renders a small non-tab status label instead of the 3-phase strip while either is current —
 * "Setup" (round 0, before Planning starts) / "Game Over" — rather than pretending they're a 4th/
 * 5th selectable round-phase tab.
 *
 * Pointer routing: the outer strip is `pointer-events: none` (doc 05 §3.1: "mostly
 * transparent, pointer-events: auto only on its interactive children") so empty
 * regions of the top strip stay click/drag-through to the map underneath; only the
 * phase-strip box and the menu button (+ its popover) re-enable `pointer-events: auto`
 * on themselves.
 *
 * ## The menu (maintainer request — this task)
 *
 * The popover is now the app's **player-facing** menu, with exactly three items:
 *
 * | Item | What it does |
 * |---|---|
 * | **Open Manager** | Navigates to the manager, `runtimeConfig.ts`'s `managerUrl()` — an operator value, not a constant. |
 * | **Open Console** | Opens the console panel (`consoleStore.open`), which used to have its own screen-edge tab. |
 * | **Forfeit Game** | **Deliberately inert.** See below. |
 *
 * ### ⚠ The debug section was DELETED, not hidden
 *
 * The three "Open combat view …" items and their `Debug` heading are gone on the maintainer's
 * instruction (*"In the menu remove the entire debug section"*), and with them the fixture
 * reseed-vs-preserve machinery this file used to carry: `openCombat` vs a bare `{ open: true }`
 * write, and the `lastFixtureRef` that chose between them. That resolution is not lost, only
 * unused — it is `combatStore.openCombat`'s own documented contract, and
 * `hud/combat/fixtures/exampleBattle.ts` still exists with its headers intact, so the fixtures stay
 * reachable from a test or a console poke. **What went away is only this menu's entry point to
 * them**, which is what was asked for. If a debug entry point is ever wanted again, it belongs
 * behind something a player cannot reach by accident rather than back in the player's menu.
 *
 * ### ⚠ "Forfeit Game" is intentionally not wired to anything
 *
 * The maintainer asked for the item *"(not yet connected to anything)"*. It renders `disabled`
 * rather than as a live button with an empty handler, on the principle that a control which looks
 * clickable and silently does nothing reads as broken, whereas a disabled one with a title reads as
 * unfinished — which is the truth. There is no forfeit command in the bridge to call yet; wiring it
 * is deleting `disabled` and calling that command, nothing else here changes.
 *
 * ### Why "Open Console" is a plain store write
 *
 * `useConsoleStore.setState({ open: true })` — the same one-liner `live/hud/EventCardOptionsRow.tsx`
 * used for its (since removed) "open in console" escape hatch, so there is one way to open the panel
 * and not two. The panel's own staleness refresh (its B4c fix: a panel opened after a quiet period must
 * not show a stale view) used to hang off its screen-edge toggle's click handler, which this task
 * removes; `ConsolePanel.tsx` now runs it from an effect on `open` instead, so it covers every
 * opener — this menu item, the escape hatch, and anything added later — rather than only the one
 * that happened to own the button. See that file's own note.
 */
import { useBuildStore } from '../build/buildStore'
import { useEffect, useRef, useState } from 'react'
import { useGameStore } from '../../state/gameStore'
import { useConsoleStore } from '../../console/consoleStore'
import { managerUrl } from '../../platform/runtimeConfig'
import type { Phase } from '../../engine/types'
import { VersionBadge } from '../common/VersionBadge'
import { useTurnLine } from '../../live/useTurnLine'
import './TopBar.css'

const PHASES: Phase[] = ['PLANNING', 'EXECUTION', 'REGROUPING']
const PHASE_LABEL: Partial<Record<Phase, string>> = {
  PLANNING: 'Planning',
  EXECUTION: 'Execution',
  REGROUPING: 'Regrouping',
}

/**
 * ui-browser#139: the game stage, read off the Event deck's top card (its back is public), at the
 * end of the phase strip. The deck can turn to a new stage mid-round, but that stage's Leadership
 * cards are only chosen at the next Regrouping Phase's step 5 (`REGR-BW-107`). Until the local
 * player has chosen theirs, the badge says so, so nobody is left wondering why nothing was offered.
 * Renders nothing when the engine reports no stage (empty deck, or an engine without the field).
 */
export function EventDeckStage() {
  const stage = useGameStore((s) => s.eventDeckStage)
  const due = useGameStore((s) => s.leadershipChoiceDue)
  if (!stage) return null
  const hint = due ? 'Leadership card at next Regrouping' : null
  return (
    <span
      className={`hud-topbar__stage${due ? ' hud-topbar__stage--due' : ''}`}
      role="status"
      title={
        due
          ? `The Event deck reached Stage ${due}: you choose your Stage ${due} Leadership card at the next Regrouping Phase`
          : `The Event deck is in Stage ${stage}`
      }
    >
      Stage {stage}
      {hint ? <span className="hud-topbar__stage-hint"> · {hint}</span> : null}
    </span>
  )
}

/** The line under the phases: whose turn it is and what they are doing. */
function TurnLineRow() {
  const line = useTurnLine()
  if (!line) return null
  return (
    <div className={`hud-topbar__turn${line.mine ? ' hud-topbar__turn--mine' : ''}`} role="status">
      {line.player && <img src={line.player.heroArt} alt="" draggable={false} />}
      <span className="hud-topbar__turn-text">
        <b>{line.mine ? `${line.who}:` : line.who}</b> {line.text}
      </span>
    </div>
  )
}

export function TopBar() {
  const phase = useGameStore((s) => s.phase)
  const round = useGameStore((s) => s.round)
  const buildOpen = useBuildStore((s) => s.open)
  const [menuOpen, setMenuOpen] = useState(false)
  /**
   * [maintainer] *"On mobile the console stretches over the entire width of the screen - the menu
   * icon should NOT be visible here."*
   *
   * The state half of that rule. The VIEWPORT half is a media query in `TopBar.css`, because the
   * two conditions are genuinely different kinds of fact and each belongs where it can be
   * expressed: React knows whether the console is open, CSS knows whether the console is
   * full-bleed. Reading the phone threshold in TS would mean a resize listener re-rendering the top
   * bar to answer a question a media query answers for free.
   *
   * ⚠ This does NOT weaken "the menu can always be opened". It hides the button only while the
   * console — the thing the menu exists to reach — is already open and filling the screen, and that
   * panel carries its own × to close. `TopBar.reachability.test.ts` still holds in every other
   * state.
   */
  const consoleOpen = useConsoleStore((s) => s.open)

  /**
   * [maintainer] *"clicking anywhere outside of the menu when the menu is open should close the
   * menu"*.
   *
   * ## Why the ref is on the WRAPPER and not the popover
   *
   * `menuRef` is `.hud-topbar__menu`, which contains BOTH the hamburger and the popover — so a
   * press on the hamburger counts as *inside* and this effect ignores it. That is load-bearing,
   * not incidental: the button's own `onClick` already toggles, and `pointerdown` fires before
   * `click`, so treating the button as "outside" would close the menu on press and then let the
   * button's toggle re-open it on release. The menu would become impossible to close by its own
   * button — the exact bug the obvious spelling produces.
   *
   * `pointerdown` rather than `click` matches `hud/common/Modal.css`'s sibling behaviour in
   * `Modal.tsx` (the app's other click-away, on panels rather than this popover) and dismisses on
   * press, which is what a menu should do. It also means a press that starts outside still closes
   * the menu even if the pointer is released somewhere else — a drag onto the map, say.
   *
   * ⚠ NOT capture phase, and no `stopPropagation` anywhere: the press must still reach whatever
   * was clicked. Closing the menu is additive to that click, never a swallow of it — clicking a
   * map area with the menu open both closes the menu and selects the area, which is what "clicking
   * anywhere outside" plainly means.
   *
   * The listener only exists while the menu is open, so there is no cost and nothing to guard
   * against when it is closed — the early return is the whole subscription policy.
   */
  const menuRef = useRef<HTMLDivElement | null>(null)
  useEffect(() => {
    if (!menuOpen) return
    const onPointerDown = (e: PointerEvent) => {
      const target = e.target
      if (!(target instanceof Node)) return
      if (menuRef.current?.contains(target)) return
      setMenuOpen(false)
    }
    document.addEventListener('pointerdown', onPointerDown)
    return () => document.removeEventListener('pointerdown', onPointerDown)
  }, [menuOpen])

  const specialLabel = phase === 'SETUP' ? 'Setup' : phase === 'GAME_OVER' ? 'Game Over' : null

  /**
   * Opens the manager in a NEW TAB (maintainer ruling — an earlier pass navigated this tab, which
   * would have dropped the player out of a live game to look something up).
   *
   * `'noopener,noreferrer'`: `noopener` is the load-bearing half — without it the opened page gets
   * a live `window.opener` handle back into this one and can navigate it (reverse tabnabbing), and
   * the manager URL is an OPERATOR-supplied value, so this side should not depend on what it points
   * at being trustworthy. `noreferrer` additionally withholds the `Referer`, which the manager has
   * no use for.
   *
   * `managerUrl()` is read at click time and is guaranteed to be an absolute `http:`/`https:` URL —
   * `runtimeConfig.ts` validates the operator's value and falls back to its own default — which is
   * what makes it safe to hand to `window.open` at all (`javascript:` would otherwise execute).
   */
  function openManager(): void {
    setMenuOpen(false)
    window.open(managerUrl(), '_blank', 'noopener,noreferrer')
  }

  /** Opens the panel that used to have its own screen-edge tab. Not a toggle: the item says "Open
   *  Console", and the panel has its own × to close. */
  function openConsole(): void {
    setMenuOpen(false)
    useConsoleStore.setState({ open: true })
  }

  return (
    /* ⚠ A FRAGMENT, and the menu is a SIBLING of the bar rather than a child — this is the actual
       fix for "the menu can always be opened", after two z-index escalations failed to deliver it.
       See `.hud-topbar__menu`'s own note in TopBar.css: `position: fixed` CREATES A STACKING
       CONTEXT, so while the menu lived inside `.hud-topbar` (also `position: fixed`) its z-index
       ranked it only WITHIN the bar, and the bar's own `z-index: auto` put the whole thing under
       every numbered overlay. Nothing about the menu's own value could ever have escaped that.

       Nothing else moves: `.hud-topbar__menu` is itself `position: fixed`, so its placement is
       viewport-relative and identical outside the bar. Do not "tidy" it back inside. */
    <>
      {/* The Build screen's own panels cover this spot and carry the same facts. */}
      <div className="hud-topbar" hidden={buildOpen}>
        <div className="hud-topbar__plate">
          <div className="hud-topbar__phase-strip" role="tablist" aria-label="Round phase">
            {specialLabel ? (
              <span className="hud-topbar__phase hud-topbar__phase--active" role="status">
                {specialLabel}
              </span>
            ) : (
              <>
                {round > 0 && <span className="hud-topbar__round">Round {round}</span>}
                {PHASES.map((p) => (
                  <span
                    key={p}
                    className={`hud-topbar__phase${p === phase ? ' hud-topbar__phase--active' : ''}`}
                    role="tab"
                    aria-selected={p === phase}
                  >
                    {PHASE_LABEL[p]}
                  </span>
                ))}
              </>
            )}
            <EventDeckStage />
          </div>
          <TurnLineRow />
        </div>
      </div>
      <div
        ref={menuRef}
        className={`hud-topbar__menu${consoleOpen ? ' hud-topbar__menu--console-open' : ''}`}
      >
        <button
          type="button"
          className="hud-topbar__menu-button"
          aria-label="Menu"
          aria-expanded={menuOpen}
          onClick={() => setMenuOpen((open) => !open)}
        >
          <span />
          <span />
          <span />
        </button>
        {menuOpen && (
          <div className="hud-topbar__menu-popover" role="menu">
            <button
              type="button"
              role="menuitem"
              className="hud-topbar__menu-popover-item"
              onClick={openManager}
            >
              Open Manager
            </button>
            <button
              type="button"
              role="menuitem"
              className="hud-topbar__menu-popover-item"
              onClick={openConsole}
            >
              Open Console
            </button>
            {/* Deliberately `disabled` — there is no forfeit command to send yet, and a live
                button that silently does nothing reads as broken. See this file's header. */}
            <button
              type="button"
              role="menuitem"
              className="hud-topbar__menu-popover-item"
              disabled
              title="Not implemented yet"
            >
              Forfeit Game
            </button>
            {/* [Iteration 16 follow-up] The build's version, at the bottom of the menu (maintainer's
                ask). Deliberately NOT a `menuitem`: it is a readout, not a command, and giving it
                that role would put it in the popover's keyboard cycle as an unactionable stop. */}
            <VersionBadge />
          </div>
        )}
      </div>
    </>
  )
}

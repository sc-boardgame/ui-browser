/**
 * Area 4 — Top bar SHELL.
 *
 * Phase transitions remain presentational only this iteration.
 *
 * Pointer routing: the outer strip is `pointer-events: none` so empty regions of the top strip
 * stay click/drag-through to the map underneath; only the phase-strip box and the menu button (+
 * its popover) re-enable `pointer-events: auto` on themselves.
 */
import { useBuildStore } from '../build/buildStore'
import { useEffect, useRef, useState } from 'react'
import { useGameStore } from '../../state/gameStore'
import { useConsoleStore, useSpectating } from '../../console/consoleStore'
import { managerUrl } from '../../platform/runtimeConfig'
import { useReplayMode } from '../../state/replayMode'
import type { Phase } from '../../engine/types'
import { ClockMenuEntry } from '../clock/ClockMenuEntry'
import { ForfeitEntry } from './ForfeitEntry'
import { SeatMenu } from './SeatMenu'
import { SettingsMenu } from './SettingsMenu'
import { UndoButton } from './UndoButton'
import { useClockLine } from '../clock/useClockLine'
import { VersionBadge } from '../common/VersionBadge'
import { useTurnLine } from '../../live/useTurnLine'
import { useActionSlotStore } from '../../live/hud/actionSlotStore'
import './TopBar.css'

const PHASES: Phase[] = ['PLANNING', 'EXECUTION', 'REGROUPING']
const PHASE_LABEL: Partial<Record<Phase, string>> = {
  PLANNING: 'Planning',
  EXECUTION: 'Execution',
  REGROUPING: 'Regrouping',
}

/**
 * ui-browser#139: the game stage, read off the Event deck's top card (its back is public), at
 * the end of the phase strip. The deck can turn to a new stage mid-round, but that stage's
 * Leadership cards are only chosen at the next Regrouping Phase's step 5 (`REGR-BW-107`).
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
  const clock = useClockLine()
  if (clock) {
    return (
      <div className="hud-topbar__turn hud-topbar__turn--clock" role="status">
        <span className="hud-topbar__turn-text">{clock}</span>
      </div>
    )
  }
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

const setActionSlot = (slot: HTMLElement | null) => useActionSlotStore.setState({ slot })

export function TopBar() {
  const phase = useGameStore((s) => s.phase)
  const round = useGameStore((s) => s.round)
  const buildOpen = useBuildStore((s) => s.open)
  const [menuOpen, setMenuOpen] = useState(false)
  const [settingsOpen, setSettingsOpen] = useState(false)
  /**
   * [maintainer] *"On mobile the console stretches over the entire width of the screen - the
   * menu icon should NOT be visible here."*
   *
   * ⚠ This does NOT weaken "the menu can always be opened". It hides the button only while the
   * console — the thing the menu exists to reach — is already open and filling the screen, and
   * that panel carries its own × to close.
   */
  const spectating = useSpectating()
  const consoleOpen = useConsoleStore((s) => s.open) && !spectating

  /**
   * [maintainer] *"clicking anywhere outside of the menu when the menu is open should close the
   * menu"*.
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

  const specialRules = useGameStore((s) => s.specialRules)
  const lastRound = useGameStore((s) => s.scenario?.rounds)
  const replay = useReplayMode((s) => s.on)
  const playing = !replay && !spectating

  const specialLabel = phase === 'SETUP' ? 'Setup' : phase === 'GAME_OVER' ? 'Game Over' : null

  /**
   * Opens the panel that used to have its own screen-edge tab. Not a toggle: the item says "Open
   * Console", and the panel has its own × to close.
   */
  function openConsole(): void {
    setMenuOpen(false)
    useConsoleStore.setState({ open: true })
  }

  return (
    /*
     * ⚠ A FRAGMENT, and the menu is a SIBLING of the bar rather than a child — this is the
     * actual fix for "the menu can always be opened", after two z-index escalations failed to
     * deliver it.
     */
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
                {round > 0 && (
                  <span key={round} className="hud-topbar__round">
                    Round {round}
                    {lastRound !== undefined && ` of ${lastRound}`}
                  </span>
                )}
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
            {spectating && <span className="hud-topbar__watching">Watching</span>}
          </div>
          <TurnLineRow />
          {/* live/hud/CommandsArea.tsx puts its one-line requests here. */}
          {!buildOpen && <div className="hud-topbar__action" ref={setActionSlot} />}
        </div>
      </div>
      <div
        ref={menuRef}
        className={`hud-topbar__menu${consoleOpen ? ' hud-topbar__menu--console-open' : ''}`}
      >
        {playing && <UndoButton />}
        <button
          type="button"
          className="hud-topbar__menu-button"
          aria-label="Menu"
          aria-expanded={menuOpen}
          onClick={() => {
            setMenuOpen(!menuOpen)
            setSettingsOpen(false)
          }}
        >
          <span />
          <span />
          <span />
        </button>
        {menuOpen && settingsOpen && (
          <div className="hud-topbar__menu-popover hud-topbar__menu-popover--settings">
            <SettingsMenu onBack={() => setSettingsOpen(false)} />
          </div>
        )}
        {menuOpen && !settingsOpen && (
          <div className="hud-topbar__menu-popover" role="menu">
            <ClockMenuEntry />
            {playing && <SeatMenu onPick={() => setMenuOpen(false)} />}
            <div className="hud-topbar__menu-entries" role="group">
              {/* In this tab, like the way in: the manager opens games in its own tab. */}
              <a
                role="menuitem"
                className="hud-topbar__menu-popover-item hud-topbar__menu-popover-item--link"
                href={managerUrl()}
                onClick={() => setMenuOpen(false)}
              >
                Exit Game
              </a>
              {playing && (
                <button
                  type="button"
                  role="menuitem"
                  className="hud-topbar__menu-popover-item"
                  onClick={openConsole}
                >
                  Open Console
                </button>
              )}
              <button
                type="button"
                role="menuitem"
                className="hud-topbar__menu-popover-item hud-topbar__menu-popover-item--switch"
                onClick={() => setSettingsOpen(true)}
              >
                Settings <span aria-hidden="true">›</span>
              </button>
              {playing && <ForfeitEntry onPick={() => setMenuOpen(false)} />}
            </div>
            {specialRules.length > 0 && (
              <dl className="hud-topbar__rules" aria-label="Special rules of this game">
                {specialRules.map((rule) => (
                  <div key={rule.title}>
                    <dt>{rule.title}</dt>
                    <dd>{rule.text}</dd>
                  </div>
                ))}
              </dl>
            )}
            {/*
             * Deliberately NOT a `menuitem`: it is a readout, not a command, and giving it that
             * role would put it in the popover's keyboard cycle as an unactionable stop.
             */}
            <VersionBadge />
          </div>
        )}
      </div>
    </>
  )
}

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
 */
import { useState } from 'react'
import { useGameStore } from '../../state/gameStore'
import type { Phase } from '../../engine/types'
import './TopBar.css'

const PHASES: Phase[] = ['PLANNING', 'EXECUTION', 'REGROUPING']

export function TopBar() {
  const phase = useGameStore((s) => s.phase)
  const [menuOpen, setMenuOpen] = useState(false)

  const specialLabel = phase === 'SETUP' ? 'Setup' : phase === 'GAME_OVER' ? 'Game Over' : null

  return (
    <div className="hud-topbar">
      <div className="hud-topbar__phase-strip" role="tablist" aria-label="Round phase">
        {specialLabel ? (
          <span className="hud-topbar__phase" role="status">
            {specialLabel}
          </span>
        ) : (
          PHASES.map((p) => (
            <span
              key={p}
              className={`hud-topbar__phase${p === phase ? ' hud-topbar__phase--active' : ''}`}
              role="tab"
              aria-selected={p === phase}
            >
              {p}
            </span>
          ))
        )}
      </div>

      <div className="hud-topbar__menu">
        {/* TODO(future): wire to a real menu/settings panel (save/load, options, quit).
            No-op this iteration — just a labeled placeholder popover, per doc 05 §3.3
            ("Opens nothing meaningful yet... Do not build a settings system"). */}
        <button
          type="button"
          className="hud-topbar__menu-button"
          aria-label="Menu (not implemented)"
          aria-expanded={menuOpen}
          onClick={() => setMenuOpen((open) => !open)}
        >
          <span />
          <span />
          <span />
        </button>
        {menuOpen && (
          <div className="hud-topbar__menu-popover" role="menu">
            <span className="hud-topbar__menu-popover-title">Menu</span>
            <span className="hud-topbar__menu-popover-note">
              Not implemented in this prototype.
            </span>
          </div>
        )}
      </div>
    </div>
  )
}

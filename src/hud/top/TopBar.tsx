/**
 * Area 4 — Top bar SHELL (docs .../05-component-specs.md §3, .../03-layout-system.md).
 *
 * OWNERSHIP NOTE for the Phase 7 integration agent: this file gives PhaseIndicator and
 * MenuButton a home with correct layout/pointer-routing, and includes a basic
 * presentational phase strip (highlighting `gameStore.phase`) since the doc marks that
 * optional-but-easy for the HUD agent. What's NOT done here (left for Phase 7 per doc
 * 07): the play-boundary frame (that's a Scene-layer/HUD-layer decision documented in
 * 04 §6.6, not built by this agent), wiring MenuButton to an actual menu, and any
 * phase-transition interaction (this iteration is presentational only, per §3.2).
 *
 * Pointer routing: the outer strip is `pointer-events: none` (doc 05 §3.1: "mostly
 * transparent, pointer-events: auto only on its interactive children") so empty
 * regions of the top strip stay click/drag-through to the map underneath; only the
 * phase-strip box and the menu button re-enable `pointer-events: auto` on themselves.
 */
import { useGameStore } from '../../state/gameStore'
import type { Phase } from '../../engine/types'
import './TopBar.css'

const PHASES: Phase[] = ['PLANNING', 'EXECUTION', 'REGROUPING']

export function TopBar() {
  const phase = useGameStore((s) => s.phase)

  return (
    <div className="hud-topbar">
      <div className="hud-topbar__phase-strip" role="tablist" aria-label="Round phase">
        {PHASES.map((p) => (
          <span
            key={p}
            className={`hud-topbar__phase${p === phase ? ' hud-topbar__phase--active' : ''}`}
            role="tab"
            aria-selected={p === phase}
          >
            {p}
          </span>
        ))}
      </div>

      {/* Presentational stub only — TODO(Phase 7 integration agent): wire to a real
          menu/settings panel. No-op click for now. */}
      <button
        type="button"
        className="hud-topbar__menu-button"
        aria-label="Menu (not implemented)"
        onClick={() => console.log('[TopBar] menu button clicked (stub, no-op)')}
      >
        <span />
        <span />
        <span />
      </button>
    </div>
  )
}

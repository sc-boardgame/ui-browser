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
 * ## Iteration 8 (E.2, doc 06 §4) — the popover becomes the combat-viewport debug menu
 *
 * The old placeholder popover (`Menu` / "Not implemented in this prototype.") is now a real
 * `role="menu"` with `role="menuitem"` buttons that seed and open the prototype's example battles
 * (`hud/combat/fixtures/exampleBattle.ts`) into `state/combatStore.ts`. No item is gated on
 * mock-vs-live (doc 06 §4's table): opening a fixture over the real map in live mode is how a
 * reviewer checks the viewport's z-layering against the console panel and toasts. The original
 * TODO's information is **kept, not deleted** — the popover still carries a note that this is a
 * debug affordance and that save/load/options remain unimplemented.
 *
 * ### A third item (this task) — unblocking the mock-mode step 6 deadlock
 *
 * `EXAMPLE_BATTLE` deliberately makes the viewer the DEFENDER (README D3's own test — see that
 * fixture's header). But `PLACE_COMBAT_CARDS` always opens with the ATTACKER acting first
 * (`combatStore.ts`'s `COMBAT_STEP6_FIRST_PLACER`), and only the screen-right ("viewer") hand
 * cluster is ever a drag source (the maintainer's own rule — "the current player is always on the
 * right side"). Put together, mock-mode step 6 was hard-deadlocked: nothing was ever draggable, and
 * card placement could not be tested at all from this client. Rather than touch `EXAMPLE_BATTLE`
 * (which would delete the one fixture proving handedness never regresses), this adds a THIRD item,
 * **"Open combat view (as attacker)"**, that opens `EXAMPLE_BATTLE_ATTACKER_VIEW` — the identical
 * battle with the viewer moved to the attacker's seat instead — so either half of step 6 is
 * driveable from this one client by picking the right menu item. See `exampleBattle.ts`'s own
 * CORRECTION for the full diagnosis and what has to flip beyond `viewer` to keep the derived
 * fixture internally consistent.
 *
 * ### The reseed-vs-preserve resolution (flagged by A.2, resolved here)
 *
 * `combatStore.openCombat` is a **full reseed** by contract ("seed + show", doc 06 §1.1) — but doc
 * 07 §7 step 11's live-verification script requires that reopening the debug battle after a drag
 * shows the unit where it was dropped, because `close()` deliberately preserves state. Calling
 * `openCombat(EXAMPLE_BATTLE)` unconditionally on every click would reseed every time and silently
 * discard that drag, defeating `close()`'s own contract.
 *
 * Resolution: `openDebugFixture` below remembers (via a `ref`, scoped to this component instance)
 * which fixture object was last opened. Clicking the **same** menu item again reopens by writing
 * `{ open: true }` directly (`combatStore.openCombat`'s own doc comment names this as the intended
 * escape hatch) instead of reseeding, so any `assignSupport`/`unassignSupport` the player made
 * survives a close/reopen round-trip. Clicking a **different** item — switching fixtures, now among
 * three (this task adds the third) — calls `openCombat` for real, because a fixture switch is a
 * deliberate reseed, not a reopen: doc 06 §3.2 exists specifically so the wide row is reachable on
 * demand, and a switch that silently preserved one fixture's drag state onto a different fixture's
 * unit ids would be incoherent. The rule is symmetric across all three items, not special-cased per
 * pair — the ref simply compares fixture object identity.
 * See `TopBar.test.tsx`'s "reseed-vs-preserve" block for both directions pinned as tests, and
 * `docs/agents/tasks/iteration8/06-fixture-store-and-debug-entry.md` §4 / `07-*.md` §7 for the
 * CORRECTION blocks recording this.
 */
import { useRef, useState } from 'react'
import { useGameStore } from '../../state/gameStore'
import { useCombatStore } from '../../state/combatStore'
import type { CombatState } from '../combat/combatTypes'
import {
  EXAMPLE_BATTLE,
  EXAMPLE_BATTLE_ATTACKER_VIEW,
  EXAMPLE_BATTLE_WIDE,
} from '../combat/fixtures/exampleBattle'
import type { Phase } from '../../engine/types'
import './TopBar.css'

const PHASES: Phase[] = ['PLANNING', 'EXECUTION', 'REGROUPING']

export function TopBar() {
  const phase = useGameStore((s) => s.phase)
  const [menuOpen, setMenuOpen] = useState(false)

  const specialLabel = phase === 'SETUP' ? 'Setup' : phase === 'GAME_OVER' ? 'Game Over' : null

  // See the file header's "reseed-vs-preserve resolution" for why this is a ref (not store
  // state): it tracks which fixture OBJECT this menu last opened, purely to decide whether the
  // next click should reseed or just reopen. It intentionally does not survive a TopBar remount —
  // there is exactly one TopBar for the app's lifetime, so that never happens in practice.
  const lastFixtureRef = useRef<CombatState | null>(null)

  function openDebugFixture(fixture: CombatState): void {
    if (lastFixtureRef.current === fixture) {
      // Same fixture already loaded (possibly mutated by a drag since it was first opened) —
      // reopen without reseeding, so doc 07 §7 step 11 holds: close() preserves state.
      useCombatStore.setState({ open: true })
    } else {
      useCombatStore.getState().openCombat(fixture)
      lastFixtureRef.current = fixture
    }
    setMenuOpen(false)
  }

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
            Still a no-op for those, per doc 05 §3.3 ("Opens nothing meaningful yet... Do not
            build a settings system") — but iteration 8 (E.2, doc 06 §4) gives it its first real
            items: the combat-viewport debug entry points below. */}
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
            <span className="hud-topbar__menu-popover-title">Debug</span>
            <button
              type="button"
              role="menuitem"
              className="hud-topbar__menu-popover-item"
              onClick={() => openDebugFixture(EXAMPLE_BATTLE)}
            >
              Open combat view
            </button>
            <button
              type="button"
              role="menuitem"
              className="hud-topbar__menu-popover-item"
              onClick={() => openDebugFixture(EXAMPLE_BATTLE_WIDE)}
            >
              Open combat view (wide row)
            </button>
            <button
              type="button"
              role="menuitem"
              className="hud-topbar__menu-popover-item"
              onClick={() => openDebugFixture(EXAMPLE_BATTLE_ATTACKER_VIEW)}
            >
              Open combat view (as attacker)
            </button>
            <span className="hud-topbar__menu-popover-note">
              Debug menu — save, load, and options are not implemented in this prototype.
            </span>
          </div>
        )}
      </div>
    </div>
  )
}

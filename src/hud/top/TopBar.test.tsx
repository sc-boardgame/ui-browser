// @vitest-environment jsdom
/**
 * <TopBar> — the top strip shell, plus (Iteration 8, E.2, doc 06 §4) the combat-viewport debug
 * menu. `TopBar.tsx` had no colocated test before this milestone, so this file also pins the
 * pre-existing phase-strip/menu-toggle behaviour as a baseline, alongside the new coverage the
 * debug menu needs (doc 07 §3, E.2's acceptance line):
 *
 *  - both menu items open the viewport in mock mode with no seat connected (i.e. purely via
 *    `combatStore`, independent of `gameStore`/live-mode state — nothing here gates on it);
 *  - the popover's "not implemented" note survives;
 *  - the reseed-vs-preserve resolution recorded in `TopBar.tsx`'s own header comment, both
 *    directions: reopening the SAME fixture preserves a drag made before close(), and switching
 *    to the OTHER fixture really reseeds.
 *
 * Uses `react-dom/client` + `react`'s own `act` directly against a real jsdom DOM, matching this
 * repo's idiom (no `@testing-library`, see e.g. `hud/common/ConfirmModal.test.tsx`,
 * `hud/combat/CombatViewport.test.tsx`).
 */
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import type { Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { TopBar } from './TopBar'
import { EMPTY_COMBAT_STATE, useCombatStore } from '../../state/combatStore'
import {
  EXAMPLE_BATTLE,
  EXAMPLE_BATTLE_ATTACKER_VIEW,
  EXAMPLE_BATTLE_WIDE,
} from '../combat/fixtures/exampleBattle'

let container: HTMLDivElement
let root: Root

beforeEach(() => {
  useCombatStore.setState(EMPTY_COMBAT_STATE)
  container = document.createElement('div')
  document.body.appendChild(container)
  act(() => {
    root = createRoot(container)
    root.render(<TopBar />)
  })
})

afterEach(() => {
  act(() => root.unmount())
  container.remove()
  useCombatStore.setState(EMPTY_COMBAT_STATE)
})

function menuButton(): HTMLButtonElement {
  return document.querySelector<HTMLButtonElement>('.hud-topbar__menu-button')!
}

function openMenu(): void {
  act(() => menuButton().click())
}

function menuItems(): HTMLButtonElement[] {
  return Array.from(document.querySelectorAll<HTMLButtonElement>('[role="menuitem"]'))
}

describe('<TopBar> — phase strip (pre-existing behaviour, unrelated to E.2)', () => {
  it('renders the three round-phase tabs by default (gameStore.phase starts at EXECUTION)', () => {
    const tabs = document.querySelectorAll('.hud-topbar__phase')
    expect(tabs).toHaveLength(3)
    expect(document.querySelector('.hud-topbar__phase--active')?.textContent).toBe('EXECUTION')
  })
})

describe('<TopBar> — menu popover toggle (pre-existing behaviour)', () => {
  it('is closed by default', () => {
    expect(document.querySelector('.hud-topbar__menu-popover')).toBeNull()
    expect(menuButton().getAttribute('aria-expanded')).toBe('false')
  })

  it('opens on menu-button click, and closes again on a second click', () => {
    openMenu()
    expect(document.querySelector('.hud-topbar__menu-popover')).not.toBeNull()
    expect(menuButton().getAttribute('aria-expanded')).toBe('true')
    openMenu()
    expect(document.querySelector('.hud-topbar__menu-popover')).toBeNull()
  })
})

describe('<TopBar> — debug menu structure (doc 06 §4, extended this task)', () => {
  it('is a role="menu" popover containing exactly three role="menuitem" buttons', () => {
    openMenu()
    const menu = document.querySelector('[role="menu"]')
    expect(menu).not.toBeNull()
    expect(menu).toHaveProperty('className', 'hud-topbar__menu-popover')
    const items = menuItems()
    expect(items).toHaveLength(3)
    for (const item of items) {
      expect(item.tagName).toBe('BUTTON')
      expect(item.getAttribute('type')).toBe('button')
    }
    expect(items[0].textContent).toBe('Open combat view')
    expect(items[1].textContent).toBe('Open combat view (wide row)')
    // This task's addition — unblocks the mock-mode step 6 deadlock (see TopBar.tsx's header and
    // exampleBattle.ts's CORRECTION). The label names the seat, per the maintainer's own ask ("the
    // reader must know which seat they are taking").
    expect(items[2].textContent).toBe('Open combat view (as attacker)')
  })

  it('keeps a "Debug" title and the original TODO note\'s information (doc 07 §3: the note survives)', () => {
    openMenu()
    const popover = document.querySelector('.hud-topbar__menu-popover')!
    expect(popover.querySelector('.hud-topbar__menu-popover-title')?.textContent).toBe('Debug')
    const note = popover.querySelector('.hud-topbar__menu-popover-note')?.textContent ?? ''
    expect(note).toContain('not implemented')
    expect(note.toLowerCase()).toContain('save')
    expect(note.toLowerCase()).toContain('load')
    expect(note.toLowerCase()).toContain('options')
  })
})

describe('<TopBar> — opening the combat viewport (doc 06 §4 / doc 07 §3)', () => {
  it('"Open combat view" seeds EXAMPLE_BATTLE and opens with no seat connected', () => {
    expect(useCombatStore.getState().open).toBe(false)
    openMenu()
    act(() => menuItems()[0].click())

    const state = useCombatStore.getState()
    expect(state.open).toBe(true)
    expect(state.attacker).toBe(EXAMPLE_BATTLE.attacker)
    expect(state.defender).toBe(EXAMPLE_BATTLE.defender)
    expect(state.viewer).toBe(EXAMPLE_BATTLE.viewer)
    expect(state.skirmishes).toEqual(EXAMPLE_BATTLE.skirmishes)
  })

  it('"Open combat view (wide row)" seeds EXAMPLE_BATTLE_WIDE, distinct from the narrow fixture', () => {
    openMenu()
    act(() => menuItems()[1].click())

    const state = useCombatStore.getState()
    expect(state.open).toBe(true)
    expect(state.skirmishes).toEqual(EXAMPLE_BATTLE_WIDE.skirmishes)
    // Item 1 (wave 2, F.3): nothing is placed at open any more, so BOTH fixtures' `skirmishes` are
    // three structurally-identical empty rows — comparing skirmishes can no longer prove distinctness
    // (a false negative an earlier version of this test tripped on). "Wide" is now a property of the
    // ROSTER (exampleBattle.ts's wave-2 CORRECTION): the wide fixture stages 11 viewer units against
    // the narrow fixture's 5, so `staging.viewer` is what genuinely differs between the two fixtures
    // at rest — assert on that instead.
    expect(state.staging.viewer.length).toBe(11)
    expect(state.staging.viewer).toEqual(EXAMPLE_BATTLE_WIDE.staging.viewer)
    expect(state.staging.viewer).not.toEqual(EXAMPLE_BATTLE.staging.viewer)
  })

  it('"Open combat view (as attacker)" seeds EXAMPLE_BATTLE_ATTACKER_VIEW — the viewer sits in the attacker seat (this task)', () => {
    openMenu()
    act(() => menuItems()[2].click())

    const state = useCombatStore.getState()
    expect(state.open).toBe(true)
    expect(state.attacker).toBe(EXAMPLE_BATTLE_ATTACKER_VIEW.attacker)
    expect(state.defender).toBe(EXAMPLE_BATTLE_ATTACKER_VIEW.defender)
    expect(state.viewer).toBe(EXAMPLE_BATTLE_ATTACKER_VIEW.viewer)
    // The seat actually flipped relative to the default fixture — this is the whole point.
    expect(state.viewer).toBe(state.attacker)
    expect(state.viewer).not.toBe(EXAMPLE_BATTLE.viewer)
    expect(state.staging).toEqual(EXAMPLE_BATTLE_ATTACKER_VIEW.staging)
    expect(state.hands).toEqual(EXAMPLE_BATTLE_ATTACKER_VIEW.hands)
  })

  it('clicking a menu item closes the popover', () => {
    openMenu()
    act(() => menuItems()[0].click())
    expect(document.querySelector('.hud-topbar__menu-popover')).toBeNull()
  })
})

describe('<TopBar> — reseed-vs-preserve resolution (doc 07 §7 step 11 vs doc 06 §1.1)', () => {
  it('reopening the SAME fixture after close() preserves a drag made in between', () => {
    openMenu()
    act(() => menuItems()[0].click()) // open narrow

    const draggedUnit = EXAMPLE_BATTLE.staging.viewer[0]
    expect(draggedUnit).toBeDefined()
    act(() => useCombatStore.getState().assignSupport(draggedUnit, 0))
    expect(useCombatStore.getState().skirmishes[0].supportingUnits).toContain(draggedUnit)
    expect(useCombatStore.getState().staging.viewer).not.toContain(draggedUnit)

    act(() => useCombatStore.getState().close())
    expect(useCombatStore.getState().open).toBe(false)
    // close() does not clear anything else — the drag is still recorded.
    expect(useCombatStore.getState().skirmishes[0].supportingUnits).toContain(draggedUnit)

    // Reopen via the SAME menu item.
    openMenu()
    act(() => menuItems()[0].click())

    const state = useCombatStore.getState()
    expect(state.open).toBe(true)
    expect(state.skirmishes[0].supportingUnits).toContain(draggedUnit)
    expect(state.staging.viewer).not.toContain(draggedUnit)
  })

  it('switching from narrow to wide really reseeds — the wide fixture lands byte-for-byte, not merged with the narrow drag', () => {
    openMenu()
    act(() => menuItems()[0].click()) // open narrow

    // Move the narrow fixture's staged unit onto row 1 (a row that starts EMPTY in both
    // fixtures) so a merge/preserve bug would be visible even though `v-wraith-1` also happens
    // to be a pre-placed row-0 supporter in EXAMPLE_BATTLE_WIDE by fixture design.
    const draggedUnit = EXAMPLE_BATTLE.staging.viewer[0]
    act(() => useCombatStore.getState().assignSupport(draggedUnit, 1))
    expect(useCombatStore.getState().skirmishes[1].supportingUnits).toContain(draggedUnit)

    openMenu()
    act(() => menuItems()[1].click()) // switch to wide

    const state = useCombatStore.getState()
    expect(state.open).toBe(true)
    // A genuine reseed: the CombatState fields match EXAMPLE_BATTLE_WIDE exactly, including
    // `staging` (empty) and row 1 (no leftover support carried over from the narrow drag).
    const { open, step, awaiting, planetId, areaIndex, attacker, defender, skirmishes, viewer,
      units, staging, hands, modules, resolvedRows } = state
    expect({ open, step, awaiting, planetId, areaIndex, attacker, defender, skirmishes, viewer,
      units, staging, hands, modules, resolvedRows }).toEqual({ ...EXAMPLE_BATTLE_WIDE, open: true })
    expect(state.skirmishes[1].supportingUnits).toEqual([])
  })

  it('switching back and forth between fixtures always lands on the clicked fixture\'s own shape', () => {
    openMenu()
    act(() => menuItems()[1].click()) // wide
    expect(useCombatStore.getState().skirmishes).toEqual(EXAMPLE_BATTLE_WIDE.skirmishes)

    openMenu()
    act(() => menuItems()[0].click()) // narrow
    expect(useCombatStore.getState().skirmishes).toEqual(EXAMPLE_BATTLE.skirmishes)

    openMenu()
    act(() => menuItems()[1].click()) // wide again
    expect(useCombatStore.getState().skirmishes).toEqual(EXAMPLE_BATTLE_WIDE.skirmishes)
  })

  // This task's addition — the third menu item follows the exact same rule; not special-cased.
  it('reopening the SAME attacker-view fixture after close() preserves a drag made in between', () => {
    openMenu()
    act(() => menuItems()[2].click()) // open attacker-view

    const draggedUnit = EXAMPLE_BATTLE_ATTACKER_VIEW.staging.viewer[0]
    expect(draggedUnit).toBeDefined()
    act(() => useCombatStore.getState().assignSupport(draggedUnit, 0))
    expect(useCombatStore.getState().skirmishes[0].supportingUnits).toContain(draggedUnit)
    expect(useCombatStore.getState().staging.viewer).not.toContain(draggedUnit)

    act(() => useCombatStore.getState().close())
    expect(useCombatStore.getState().open).toBe(false)
    expect(useCombatStore.getState().skirmishes[0].supportingUnits).toContain(draggedUnit)

    // Reopen via the SAME menu item.
    openMenu()
    act(() => menuItems()[2].click())

    const state = useCombatStore.getState()
    expect(state.open).toBe(true)
    expect(state.skirmishes[0].supportingUnits).toContain(draggedUnit)
    expect(state.staging.viewer).not.toContain(draggedUnit)
  })

  it('switching from narrow (defender view) to attacker-view really reseeds, and back again', () => {
    openMenu()
    act(() => menuItems()[0].click()) // open narrow (defender view)

    const draggedUnit = EXAMPLE_BATTLE.staging.viewer[0]
    act(() => useCombatStore.getState().assignSupport(draggedUnit, 1))
    expect(useCombatStore.getState().skirmishes[1].supportingUnits).toContain(draggedUnit)

    openMenu()
    act(() => menuItems()[2].click()) // switch to attacker-view

    const afterSwitch = useCombatStore.getState()
    expect(afterSwitch.open).toBe(true)
    expect(afterSwitch.viewer).toBe(EXAMPLE_BATTLE_ATTACKER_VIEW.viewer)
    expect(afterSwitch.staging).toEqual(EXAMPLE_BATTLE_ATTACKER_VIEW.staging)
    expect(afterSwitch.hands).toEqual(EXAMPLE_BATTLE_ATTACKER_VIEW.hands)
    // No leftover from the narrow-fixture drag: row 1 is unsupported again.
    expect(afterSwitch.skirmishes[1].supportingUnits).toEqual([])

    // And back to narrow (defender view) really reseeds too — no attacker-view leftovers.
    openMenu()
    act(() => menuItems()[0].click())
    const backToNarrow = useCombatStore.getState()
    expect(backToNarrow.viewer).toBe(EXAMPLE_BATTLE.viewer)
    expect(backToNarrow.staging).toEqual(EXAMPLE_BATTLE.staging)
  })
})

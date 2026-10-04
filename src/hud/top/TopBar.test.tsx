// @vitest-environment jsdom
/**
 * <TopBar> — the top strip shell, plus the menu popover.
 *
 * > **CORRECTION (maintainer request: "Move the console button to the menu. In the menu remove the
 * > entire debug section").** This file used to be mostly about the Iteration 8 combat-viewport
 * > debug menu — three fixture items, the "not implemented" note, and both directions of the
 * > reseed-vs-preserve resolution. That whole section is gone from the UI, so those blocks are
 * > deleted rather than adapted: there is no honest way to keep testing the structure of something
 * > that was removed on purpose. The pre-existing phase-strip and menu-toggle baselines below are
 * > untouched, and the new blocks pin the three items that replaced it — including that the debug
 * > section really is gone, which is the half a "does the new menu work" test would miss.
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
import { useConsoleStore } from '../../console/consoleStore'
import { useGameStore } from '../../state/gameStore'
import { DEFAULT_MANAGER_URL, RUNTIME_CONFIG_GLOBAL } from '../../platform/runtimeConfig'

let container: HTMLDivElement
let root: Root

beforeEach(() => {
  useCombatStore.setState(EMPTY_COMBAT_STATE)
  useConsoleStore.setState({ open: false })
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
  useConsoleStore.setState({ open: false })
  // A test that configured an operator URL must not leak it into the next one — the global is on
  // `globalThis`, which outlives every test in the file.
  delete (globalThis as Record<string, unknown>)[RUNTIME_CONFIG_GLOBAL]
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

/**
 * Maintainer: *"clicking anywhere outside of the menu when the menu is open should close the
 * menu"*.
 *
 * `pointerdown` is dispatched as a plain `MouseEvent` of that type: jsdom has no `PointerEvent`
 * constructor, and the handler reads only `event.target`, so the two are indistinguishable to it.
 * Note that `openMenu()` above uses `.click()`, which does NOT synthesise a preceding
 * `pointerdown` in jsdom — that is why every pre-existing toggle test in this file is unaffected
 * by the listener this block covers, and why the button case below has to dispatch both halves by
 * hand to be a faithful reproduction.
 */
describe('<TopBar> — the menu closes on a press outside it', () => {
  function pressOn(target: EventTarget): void {
    act(() => {
      target.dispatchEvent(new MouseEvent('pointerdown', { bubbles: true }))
    })
  }

  const popoverOpen = () => document.querySelector('.hud-topbar__menu-popover') !== null

  it('closes when the press lands anywhere else on the page', () => {
    openMenu()
    expect(popoverOpen()).toBe(true)
    pressOn(document.body)
    expect(popoverOpen()).toBe(false)
    expect(menuButton().getAttribute('aria-expanded')).toBe('false')
  })

  it('closes on a press over an unrelated element, not just bare document.body', () => {
    // The realistic case: the map canvas, a HUD panel, anything with its own handlers.
    const elsewhere = document.createElement('div')
    document.body.appendChild(elsewhere)
    openMenu()
    pressOn(elsewhere)
    expect(popoverOpen()).toBe(false)
    elsewhere.remove()
  })

  it('does NOT close on a press inside the popover — an item press must reach the item', () => {
    openMenu()
    const title = document.querySelector('.hud-topbar__menu-popover')!
    pressOn(title)
    expect(popoverOpen()).toBe(true)
  })

  it('does NOT close on a press inside a menu ITEM', () => {
    openMenu()
    pressOn(menuItems()[0]!)
    expect(popoverOpen()).toBe(true)
  })

  /* ⚠ THE REGRESSION THIS GUARDS, spelled out because the obvious implementation has it.
     If the hamburger counted as "outside", a press on it would close the menu on `pointerdown`
     and the button's own `onClick` would then re-open it on release — the menu could never be
     closed by the button that opens it. The ref is on the WRAPPER (`.hud-topbar__menu`), which
     contains the button, so this sequence closes exactly once. */
  it('a full press-then-click on the hamburger CLOSES the menu, and does not re-open it', () => {
    openMenu()
    expect(popoverOpen()).toBe(true)
    pressOn(menuButton())
    expect(popoverOpen(), 'the press alone must not close it').toBe(true)
    act(() => menuButton().click())
    expect(popoverOpen(), 'the click toggles it shut, once').toBe(false)
  })

  it('does not swallow the press — the element underneath still receives it', () => {
    // Closing the menu is ADDITIVE to whatever was clicked (no capture phase, no
    // stopPropagation): clicking a map area with the menu open both closes the menu and hits the
    // area. A dismissal that ate the click would cost the player a second one, every time.
    const elsewhere = document.createElement('div')
    document.body.appendChild(elsewhere)
    let reached = 0
    elsewhere.addEventListener('pointerdown', () => {
      reached += 1
    })
    openMenu()
    pressOn(elsewhere)
    expect(reached).toBe(1)
    expect(popoverOpen()).toBe(false)
    elsewhere.remove()
  })

  it('is inert while the menu is closed — a stray press changes nothing', () => {
    expect(popoverOpen()).toBe(false)
    pressOn(document.body)
    expect(popoverOpen()).toBe(false)
  })

  it('stops listening once the menu closes, and listens again on reopen', () => {
    // The listener's whole lifecycle is the `menuOpen` effect, so this is really "the cleanup
    // runs" — asserted through behaviour rather than by counting addEventListener calls.
    openMenu()
    pressOn(document.body)
    expect(popoverOpen()).toBe(false)
    openMenu()
    expect(popoverOpen()).toBe(true)
    pressOn(document.body)
    expect(popoverOpen()).toBe(false)
  })
})

/**
 * The menu's three items (maintainer request). What used to be here — a `Debug` heading, three
 * "Open combat view …" fixture items, a "not implemented" note, and the reseed-vs-preserve blocks
 * that pinned `openCombat`-vs-`{open:true}` for them — is **deleted, not skipped**: the instruction
 * was *"In the menu remove the entire debug section"*, so a test asserting that section's structure
 * has nothing left to describe. The behaviour those blocks protected still exists and is still
 * pinned, in `combatStore`'s own suite; what went away is this menu's entry point to it.
 */
describe('<TopBar> — the menu items', () => {
  it('is a role="menu" popover containing exactly three role="menuitem" buttons, in order', () => {
    openMenu()
    const items = menuItems()
    expect(items.map((i) => i.textContent)).toEqual([
      'Open Manager',
      'Open Console',
      'Forfeit Game',
    ])
  })

  it('carries no Debug section any more — no heading, no note, no combat-view item', () => {
    // Asserted over the popover's whole text, not just the item labels, so a heading or a note
    // left behind is caught as well as a stray button.
    openMenu()
    const popover = document.querySelector('.hud-topbar__menu-popover')!
    expect(popover.querySelector('.hud-topbar__menu-popover-title')).toBeNull()
    expect(popover.querySelector('.hud-topbar__menu-popover-note')).toBeNull()
    expect(popover.textContent).not.toMatch(/debug|combat view|not implemented in this prototype/i)
  })

  it('opens NO combat viewport — the fixture entry points are gone', () => {
    openMenu()
    menuItems().forEach((item) => act(() => item.click()))
    expect(useCombatStore.getState().open).toBe(false)
  })
})

/**
 * Maintainer: *"On mobile the console stretches over the entire width of the screen - the menu icon
 * should NOT be visible here."*
 *
 * The rule is a PAIR — console open (React state) AND phone-sized viewport (a media query) — and
 * only the first half is observable in jsdom, which applies no stylesheet (`css: false`) and
 * evaluates no media query. So these rows pin the modifier class, and `TopBar.reachability.test.ts`
 * reads the stylesheet for the rule that consumes it. Stated rather than left looking like a test
 * of the visual outcome, which it is not and cannot be here.
 */
describe('<TopBar> — the menu hides behind a full-screen console', () => {
  it('carries no modifier while the console is closed', () => {
    expect(useConsoleStore.getState().open).toBe(false)
    const menu = document.querySelector('.hud-topbar__menu')!
    expect(menu.className).not.toContain('hud-topbar__menu--console-open')
  })

  it('carries the --console-open modifier once the console opens', () => {
    act(() => {
      useConsoleStore.setState({ open: true })
    })
    const menu = document.querySelector('.hud-topbar__menu')!
    expect(menu.className).toContain('hud-topbar__menu--console-open')
  })

  it('drops it again when the console closes — the button comes back', () => {
    act(() => {
      useConsoleStore.setState({ open: true })
    })
    act(() => {
      useConsoleStore.setState({ open: false })
    })
    const menu = document.querySelector('.hud-topbar__menu')!
    expect(menu.className).not.toContain('hud-topbar__menu--console-open')
  })

  it('still RENDERS the button — this is a CSS hide, not an unmount', () => {
    // Load-bearing: on DESKTOP the same state must leave the menu visible (the console is a corner
    // panel there), so the component must not remove it. Only the phone media query hides it.
    act(() => {
      useConsoleStore.setState({ open: true })
    })
    expect(document.querySelector('.hud-topbar__menu-button')).not.toBeNull()
  })
})

describe('<TopBar> — "Open Manager"', () => {
  it('opens the configured manager in a NEW TAB, with noopener', () => {
    // The maintainer's ruling: a new tab, not a redirect — a player looking something up must not
    // lose a live game. `noopener` is the security half (reverse tabnabbing); see TopBar.tsx.
    const calls: unknown[][] = []
    const original = window.open
    window.open = ((...args: unknown[]) => {
      calls.push(args)
      return null
    }) as typeof window.open
    try {
      openMenu()
      act(() => menuItems()[0]!.click())
    } finally {
      window.open = original
    }
    expect(calls).toHaveLength(1)
    expect(calls[0]![0]).toBe(DEFAULT_MANAGER_URL)
    expect(calls[0]![1]).toBe('_blank')
    expect(String(calls[0]![2])).toContain('noopener')
  })

  it('follows the OPERATOR value when one is configured, not the compiled-in default', () => {
    // The whole point of the runtime-config indirection: an operator sets this in helm values and
    // the same image obeys it. `runtimeConfig.test.ts` owns the parsing/validation rules; this row
    // only proves the menu actually reads through them rather than hard-coding a URL.
    ;(globalThis as Record<string, unknown>)[RUNTIME_CONFIG_GLOBAL] = {
      managerUrl: 'https://manager.example.test/',
    }
    const calls: unknown[][] = []
    const original = window.open
    window.open = ((...args: unknown[]) => {
      calls.push(args)
      return null
    }) as typeof window.open
    try {
      openMenu()
      act(() => menuItems()[0]!.click())
    } finally {
      window.open = original
      delete (globalThis as Record<string, unknown>)[RUNTIME_CONFIG_GLOBAL]
    }
    expect(calls[0]![0]).toBe('https://manager.example.test/')
  })

  it('closes the menu behind it', () => {
    const original = window.open
    window.open = (() => null) as typeof window.open
    try {
      openMenu()
      act(() => menuItems()[0]!.click())
    } finally {
      window.open = original
    }
    expect(document.querySelector('.hud-topbar__menu-popover')).toBeNull()
  })
})

describe('<TopBar> — "Open Console" (the button that used to live on the screen edge)', () => {
  it('opens the console panel', () => {
    expect(useConsoleStore.getState().open).toBe(false)
    openMenu()
    act(() => menuItems()[1]!.click())
    expect(useConsoleStore.getState().open).toBe(true)
  })

  it('is an OPEN, not a toggle — clicking it twice leaves the panel open', () => {
    // It says "Open Console"; the panel closes with its own ×. A toggle here would mean a player
    // who reopened the menu to check something closed the panel they were reading.
    openMenu()
    act(() => menuItems()[1]!.click())
    openMenu()
    act(() => menuItems()[1]!.click())
    expect(useConsoleStore.getState().open).toBe(true)
  })

  it('closes the menu behind it', () => {
    openMenu()
    act(() => menuItems()[1]!.click())
    expect(document.querySelector('.hud-topbar__menu-popover')).toBeNull()
  })
})

describe('<TopBar> — "Forfeit Game"', () => {
  it('is present but disabled, and says why', () => {
    // Maintainer: "(not yet connected to anything)". Disabled rather than a live no-op button —
    // see TopBar.tsx's header. Wiring it is deleting `disabled`; this row is what will fail then,
    // which is the reminder to update it deliberately.
    openMenu()
    const forfeit = menuItems()[2]!
    expect(forfeit.disabled).toBe(true)
    expect(forfeit.getAttribute('title')).toMatch(/not implemented/i)
  })

  it('changes no store when clicked', () => {
    openMenu()
    act(() => menuItems()[2]!.click())
    expect(useConsoleStore.getState().open).toBe(false)
    expect(useCombatStore.getState().open).toBe(false)
  })
})

/**
 * ui-browser#139: the game stage badge at the end of the phase strip. The player saw Stage III
 * event cards but nothing told them the Stage III Leadership choice only comes at the next
 * Regrouping Phase (`REGR-BW-107`).
 */
describe('<TopBar> event deck stage badge (ui-browser#139)', () => {
  const badge = () => container.querySelector('.hud-topbar__stage')

  afterEach(() => {
    act(() => useGameStore.setState({ eventDeckStage: null, leadershipChoiceDue: null }))
  })

  it('renders nothing while no stage is known', () => {
    act(() => useGameStore.setState({ eventDeckStage: null, leadershipChoiceDue: null }))
    expect(badge()).toBeNull()
  })

  it('says the Stage III Leadership card comes at the next Regrouping while it is owed', () => {
    act(() => useGameStore.setState({ eventDeckStage: 'III', leadershipChoiceDue: 'III' }))
    expect(badge()?.textContent).toBe(
      'Stage III · Leadership card at next Regrouping',
    )
    expect(badge()?.classList.contains('hud-topbar__stage--due')).toBe(true)
  })

  it('shows just the stage once the card is chosen', () => {
    act(() => useGameStore.setState({ eventDeckStage: 'III', leadershipChoiceDue: null }))
    expect(badge()?.textContent).toBe('Stage III')
    expect(badge()?.classList.contains('hud-topbar__stage--due')).toBe(false)
  })
})

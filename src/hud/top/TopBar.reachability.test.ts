/**
 * The menu button must be clickable on every screen — maintainer: *"make sure that the menu (and
 * therefore the console) can always be opened - in faction selection as well as in combat ui."*
 *
 * ## Why this is a CSS-TEXT test and not a render test
 *
 * `vitest`'s config has `css: false`, so an imported stylesheet is never applied in jsdom and
 * `getComputedStyle` reports browser defaults regardless of what the file says. jsdom also performs
 * no layout and no hit-testing, so "is this button reachable" is not observable there by any means.
 * Reading the shipped CSS is the only honest instrument available — the same argument
 * `CombatViewport.test.tsx`'s own z-index block makes, and this file deliberately mirrors its shape.
 *
 * ## Why it exists at all
 *
 * This exact defect has now been reported twice, against two different elements, for the same two
 * surfaces. The console's old screen-edge tab needed one z-index escalation to clear `FactionPicker`
 * and a second to clear `CombatViewport`, each added after live play found it unreachable. When the
 * console button moved into this menu those rules were deleted as "not transferring" — and they
 * transferred exactly, because `.hud-topbar` creates no stacking context of its own, so the menu sat
 * in the `z-index: auto` layer that CSS ranks below every numbered sibling.
 *
 * A number typed into a rule is not what keeps this true; a RELATION is. So every row below compares
 * the menu's tier against the surface it has to clear, resolving both from the same `index.css`
 * tokens — a future re-tune of `--z-pop-raised` moves them together, and a future full-screen panel
 * that forgets this constraint fails here.
 */
import { readFileSync } from 'node:fs'
import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'

const SRC = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..')

const css = (rel: string) => readFileSync(resolve(SRC, rel), 'utf8')
const stripComments = (t: string) => t.replace(/\/\*[\s\S]*?\*\//g, '')

/** The declaration block for a selector, comments stripped so prose quoting a value is never read
 *  as one. */
function ruleBody(fileText: string, selector: string): string {
  const body = stripComments(fileText)
  const escaped = selector.replace(/[.#]/g, '\\$&')
  const m = body.match(new RegExp(`${escaped}(?![\\w-])[^{]*\\{([^}]*)\\}`))
  expect(m, `selector "${selector}" not found`).toBeTruthy()
  return m?.[1] ?? ''
}

/** Resolves the `--z-*` tokens out of `index.css` so the tiers below are the SHIPPED numbers, not a
 *  second copy of them. */
function tiers(): Record<string, number> {
  const root = stripComments(css('index.css'))
  const hudPop = Number(/--z-hud-pop:\s*(\d+)/.exec(root)?.[1])
  const hud = Number(/--z-hud:\s*(\d+)/.exec(root)?.[1])
  const raised = Number(/--z-pop-raised:\s*calc\(var\(--z-hud-pop\)\s*\+\s*(\d+)\)/.exec(root)?.[1])
  const blocking = Number(/--z-pop-blocking:\s*calc\(var\(--z-hud-pop\)\s*\+\s*(\d+)\)/.exec(root)?.[1])
  expect([hud, hudPop, raised, blocking].every(Number.isFinite), 'index.css tiers unreadable').toBe(true)
  return {
    hud,
    hudPop,
    raised: hudPop + raised,
    blocking: hudPop + blocking,
  }
}

/** The menu's own declared tier, resolved the same way. */
function menuZ(): number {
  const body = ruleBody(css('hud/top/TopBar.css'), '.hud-topbar__menu')
  const m = /z-index:\s*calc\(var\(--z-pop-raised\)\s*\+\s*(\d+)\)/.exec(body)
  expect(m, '.hud-topbar__menu declares no z-index above --z-pop-raised').toBeTruthy()
  return tiers().raised + Number(m![1])
}

describe('the menu button clears every full-screen surface', () => {
  it('declares a z-index at all — the regression was its absence, not a wrong value', () => {
    // Without one it lands in `.hud-overlay`'s `z-index: auto` layer, which CSS ranks below EVERY
    // numbered sibling regardless of DOM order. That is the whole defect.
    expect(ruleBody(css('hud/top/TopBar.css'), '.hud-topbar__menu')).toMatch(/z-index:/)
  })

  it('sits above the faction picker, which covers the screen for a whole step', () => {
    const picker = Number(/z-index:\s*(\d+)/.exec(ruleBody(css('hud/setup/FactionPicker.css'), '.faction-picker'))?.[1])
    expect(Number.isFinite(picker), 'FactionPicker declares no numeric z-index').toBe(true)
    expect(menuZ()).toBeGreaterThan(picker)
  })

  it('sits above the combat viewport', () => {
    expect(css('hud/combat/CombatViewport.css')).toMatch(
      /\.hud-modal\.hud-combat-modal\s*\{[^}]*z-index:\s*var\(--z-pop-raised\)/,
    )
    expect(menuZ()).toBeGreaterThan(tiers().raised)
  })

  it('sits at the SAME tier as the console panel it opens', () => {
    // Not a coincidence to be re-derived: the menu is the only way to the console now, so anything
    // that covers one should cover both. On a tie the panel wins by DOM order (`HudOverlay` renders
    // it after `TopBar`), which is the desired direction — an open console may cover its own button.
    const panel = ruleBody(css('console/ConsolePanel.css'), '.console-panel')
    const m = /z-index:\s*calc\(var\(--z-pop-raised\)\s*\+\s*(\d+)\)/.exec(panel)
    expect(m, '.console-panel no longer declares a raised tier').toBeTruthy()
    expect(menuZ()).toBe(tiers().raised + Number(m![1]))
  })

  it('stays BELOW a destructive confirm dialog', () => {
    // The one thing that must still dominate the menu: `<ConfirmModal>` at `--z-pop-blocking`. A
    // menu floating over a destructive confirm would let a player dismiss the question by doing
    // something else.
    expect(menuZ()).toBeLessThan(tiers().blocking)
  })
})

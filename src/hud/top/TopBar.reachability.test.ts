/**
 * The menu button must be clickable on every screen — maintainer: *"make sure that the menu (and
 * therefore the console) can always be opened - in faction selection as well as in combat ui."*
 */
import { readFileSync } from 'node:fs'
import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'
import { cssRule, cssRules } from '../common/cssTestkit'
import { PHONE_MEDIA_QUERY } from '../common/phoneViewport'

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
  const blocking = Number(
    /--z-pop-blocking:\s*calc\(var\(--z-hud-pop\)\s*\+\s*(\d+)\)/.exec(root)?.[1],
  )
  expect([hud, hudPop, raised, blocking].every(Number.isFinite), 'index.css tiers unreadable').toBe(
    true,
  )
  return {
    hud,
    hudPop,
    raised: hudPop + raised,
    blocking: hudPop + blocking,
  }
}

/** The menu's own tier — it uses its own named token, so this resolves that token's value. */
function menuZ(): number {
  const body = ruleBody(css('hud/top/TopBar.css'), '.hud-topbar__menu')
  expect(body, '.hud-topbar__menu no longer uses --z-menu').toMatch(/z-index:\s*var\(--z-menu\)/)
  const m = /--z-menu:\s*(\d+)/.exec(stripComments(css('index.css')))
  expect(m, 'index.css defines no --z-menu').toBeTruthy()
  return Number(m![1])
}

/** A tier that index.css gives as a plain number. */
function tier(name: string): number {
  const m = new RegExp(`${name}:\\s*(\\d+)`).exec(stripComments(css('index.css')))
  expect(m, `index.css defines no ${name}`).toBeTruthy()
  return Number(m![1])
}

describe('the menu button clears every full-screen surface', () => {
  it('declares a z-index at all — the regression was its absence, not a wrong value', () => {
    // Without one it lands in `.hud-overlay`'s `z-index: auto` layer, which CSS ranks below EVERY
    // numbered sibling regardless of DOM order. That is the whole defect.
    expect(ruleBody(css('hud/top/TopBar.css'), '.hud-topbar__menu')).toMatch(/z-index:/)
  })

  it('sits above the faction picker, which covers the screen for a whole step', () => {
    const picker = Number(
      /z-index:\s*(\d+)/.exec(ruleBody(css('hud/setup/FactionPicker.css'), '.faction-picker'))?.[1],
    )
    expect(Number.isFinite(picker), 'FactionPicker declares no numeric z-index').toBe(true)
    expect(menuZ()).toBeGreaterThan(picker)
  })

  it('sits above the combat viewport', () => {
    expect(css('hud/combat/CombatViewport.css')).toMatch(
      /\.hud-modal\.hud-combat-modal\s*\{[^}]*z-index:\s*var\(--z-pop-raised\)/,
    )
    expect(menuZ()).toBeGreaterThan(tiers().raised)
  })

  it('sits above the LIVE HUD layer — the one that was still covering it at 46', () => {
    // The third occurrence of this defect, and the reason the menu now has its OWN tier instead
    // of a number picked per surface.
    expect(menuZ()).toBeGreaterThan(tier('--z-live'))
  })

  it('is defined FROM the layer it must clear, not as a bare literal in the rule', () => {
    // The property that stops a fourth occurrence: `.hud-topbar__menu` names a token, and the token
    // is documented in index.css. A literal in the rule is what let this recur.
    expect(ruleBody(css('hud/top/TopBar.css'), '.hud-topbar__menu')).toMatch(
      /z-index:\s*var\(--z-menu\)/,
    )
  })

  it('⚠ IS NOT NESTED INSIDE .hud-topbar — the structural half, and the actual fix', () => {
    // **This is the row that matters.** `position: fixed` creates a stacking context (CSS
    // Position L3; MDN's stacking-context list names `fixed` explicitly), and `.hud-topbar` is
    // `position: fixed`.
    //
    // Asserted on the SOURCE because this is a DOM-shape fact and jsdom — no layout, no
    // painting, `css: false` — cannot observe its consequence by any other means.
    const tsx = readFileSync(resolve(SRC, 'hud/top/TopBar.tsx'), 'utf8')
      .replace(/\/\*[\s\S]*?\*\//g, '')
      .replace(/(^|[^:])\/\/[^\n]*/g, '$1')
    const bar = tsx.search(/<div className="hud-topbar"/)
    const menu = tsx.search(/<div className=[{"]?[^>]*hud-topbar__menu[^>]*>/)
    expect(bar, 'no .hud-topbar element').toBeGreaterThan(-1)
    expect(menu, 'no .hud-topbar__menu element').toBeGreaterThan(-1)
    // The bar's own closing tag must come BEFORE the menu opens — i.e. they are siblings.
    const barClose = tsx.indexOf('</div>', tsx.indexOf('hud-topbar__phase-strip'))
    expect(menu).toBeGreaterThan(barClose)
    // …and the component returns a fragment, which is what lets them be siblings at all.
    expect(tsx).toMatch(/return \(\s*(?:\/\*[\s\S]*?\*\/\s*)?<>/)
  })

  it('now sits ABOVE the console panel too, and that is the right direction', () => {
    // The new order is the one the requirement asks for anyway: "the menu can ALWAYS be opened".
    // A small button in the corner floating over the console costs nothing — the panel has its
    // own × to close, and the menu's item is "Open Console", not a toggle, so nothing about the
    // pair is ambiguous.
    expect(ruleBody(css('console/ConsolePanel.css'), '.console-panel')).toMatch(
      /z-index:\s*var\(--z-console\)/,
    )
    expect(menuZ()).toBeGreaterThan(tier('--z-console'))
  })

  it('is hidden on a PHONE while the console is full-screen — and only there', () => {
    // Maintainer: the console goes edge-to-edge on a phone, so a lone menu button floating over
    // it is noise.
    const topBar = stripComments(css('hud/top/TopBar.css'))
    const hidden = cssRules(topBar).filter((r) => r.selector === '.hud-topbar__menu--console-open')
    expect(hidden).toHaveLength(1)
    expect(hidden[0]!.body).toMatch(/display:\s*none/)
    expect(hidden[0]!.media).toEqual([`@media ${PHONE_MEDIA_QUERY}`])
  })

  it('DOES now outrank the destructive confirm — the accepted trade-off, asserted not assumed', () => {
    // This row required the opposite: `menuZ < --z-pop-blocking`, so a `<ConfirmModal>` would
    // cover the menu. That is incompatible with "the menu can ALWAYS be opened" once the
    // covering layer turned out to be the live layer at 60 — there is no tier both above 60
    // and below 50.
    expect(menuZ()).toBeGreaterThan(tiers().blocking)
  })
})

describe('everything in the open menu can be reached on a low screen', () => {
  const topBar = stripComments(css('hud/top/TopBar.css'))

  it('ends above the bottom edge of the screen and scrolls the rest', () => {
    const popover = cssRule(topBar, '.hud-topbar__menu-popover')
    const maxHeight = /max-height:\s*calc\(([^;]*)\);/.exec(popover)?.[1] ?? ''
    expect(maxHeight).toMatch(/^\s*100dvh/)
    for (const taken of ['--menu-btn-top', '--menu-btn-h', '--safe-bottom'])
      expect(maxHeight, taken).toContain(`- var(${taken})`)
    expect(popover).toMatch(/overflow-y:\s*auto/)
    // The app root turns off every touch gesture, so a scroller has to ask for its own.
    expect(popover).toMatch(/touch-action:\s*pan-y/)
  })

  it('has one scroller, not a second one inside for the rules', () => {
    expect(cssRule(topBar, '.hud-topbar__rules')).not.toMatch(/overflow|max-height/)
  })

  it('puts the timers, seats and rules beside the entries on a phone', () => {
    const low = cssRules(topBar).filter((r) => r.media.includes(`@media ${PHONE_MEDIA_QUERY}`))
    const area = (selector: string) =>
      /grid-area:\s*(\w+)/.exec(low.find((r) => r.selector === selector)?.body ?? '')?.[1]
    expect(low.find((r) => r.selector === '.hud-topbar__menu-popover')?.body).toMatch(
      /'clocks entries'[^']*'seats entries'[^']*'rules entries'/,
    )
    expect(area('.hud-topbar__clocks')).toBe('clocks')
    expect(area('.hud-topbar__seats')).toBe('seats')
    expect(area('.hud-topbar__rules')).toBe('rules')
    expect(area('.hud-topbar__menu-entries')).toBe('entries')
  })
})

describe('messages never show through a panel', () => {
  const live = css('live/hud/LiveHud.css')

  it('keeps everything of the live layer under the open console', () => {
    expect(tier('--z-console')).toBeGreaterThan(tier('--z-live'))
    expect(tier('--z-console')).toBeGreaterThan(tiers().raised! + 1)
    expect(ruleBody(live, '.live-hud-root')).toMatch(/display:\s*contents/)
    for (const part of ['.live-chooser', '.live-toasts'])
      expect(ruleBody(live, part), part).toMatch(/z-index:\s*var\(--z-live\)/)
  })

  it('keeps the action bar and the event log under every panel and dialog', () => {
    expect(tier('--z-bar')).toBeGreaterThan(tiers().hud!)
    expect(tier('--z-bar')).toBeLessThan(tiers().hudPop!)
    expect(ruleBody(live, '.live-event-notices')).toMatch(/z-index:\s*var\(--z-bar\)/)
    expect(ruleBody(css('live/hud/CommandsArea.css'), '.live-commands')).toMatch(
      /z-index:\s*var\(--z-bar\)/,
    )
  })
})

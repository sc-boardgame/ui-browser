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
 * This exact defect has now been reported THREE times, against two different elements. The console's
 * old screen-edge tab needed one z-index escalation to clear `FactionPicker` and a second to clear
 * `CombatViewport`, each added after live play found it unreachable. When the console button moved
 * into this menu those rules were deleted as "not transferring" — and they transferred exactly,
 * because `.hud-topbar` creates no stacking context of its own, so the menu sat in the `z-index:
 * auto` layer that CSS ranks below every numbered sibling. The fix for THAT (`--z-pop-raised + 1`)
 * cleared both named surfaces and was still covered, by `.live-hud-root` at 60 — a layer nobody had
 * enumerated because it is transparent and `pointer-events: none`, so it had never obstructed
 * anything before.
 *
 * Three occurrences, each fixed by picking a number that cleared the surface in front of us. The
 * menu now has its own token defined FROM the highest layer instead, so there is no next number.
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

/** The menu's own tier — it uses its own named token, so this resolves that token's value. */
function menuZ(): number {
  const body = ruleBody(css('hud/top/TopBar.css'), '.hud-topbar__menu')
  expect(body, '.hud-topbar__menu no longer uses --z-menu').toMatch(/z-index:\s*var\(--z-menu\)/)
  const m = /--z-menu:\s*(\d+)/.exec(stripComments(css('index.css')))
  expect(m, 'index.css defines no --z-menu').toBeTruthy()
  return Number(m![1])
}

/** `.live-hud-root`'s tier — the layer that was covering the menu at 46, and the highest thing in
 *  the app. Read from its own stylesheet so a change there breaks this rather than the menu. */
function liveHudZ(): number {
  const body = ruleBody(css('live/hud/LiveHud.css'), '.live-hud-root')
  const m = /z-index:\s*(\d+)/.exec(body)
  expect(m, '.live-hud-root declares no numeric z-index').toBeTruthy()
  return Number(m![1])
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

  it('sits above the LIVE HUD layer — the one that was still covering it at 46', () => {
    // > The third occurrence of this defect, and the reason the menu now has its OWN tier instead
    // > of a number picked per surface. `.live-hud-root` is `inset: 0` at 60 and sits above
    // > everything else in the app, so clearing the faction picker (35) and the combat modal (45)
    // > was necessary and not sufficient — confirmed from the running app, with devtools showing
    // > the button correctly computing 46 and still painted under.
    expect(menuZ()).toBeGreaterThan(liveHudZ())
  })

  it('is defined FROM the layer it must clear, not as a bare literal in the rule', () => {
    // The property that stops a fourth occurrence: `.hud-topbar__menu` names a token, and the token
    // is documented against `.live-hud-root`'s tier. A literal in the rule is what let this recur.
    expect(ruleBody(css('hud/top/TopBar.css'), '.hud-topbar__menu')).toMatch(/z-index:\s*var\(--z-menu\)/)
  })

  it('⚠ IS NOT NESTED INSIDE .hud-topbar — the structural half, and the actual fix', () => {
    // > **This is the row that matters.** `position: fixed` creates a stacking context (CSS
    // > Position L3; MDN's stacking-context list names `fixed` explicitly), and `.hud-topbar` is
    // > `position: fixed`. While the menu was its CHILD, every z-index it declared ranked it only
    // > WITHIN the bar — and the bar is `z-index: auto`, so the subtree painted under every
    // > numbered overlay regardless. Two escalations shipped against that (46, then 61) and both
    // > were reported still-behind, with devtools confirming the button computed the new value
    // > each time. A child's z-index cannot lift it out of its parent's stacking context.
    // >
    // > So every tier row above is necessary and none of them was ever sufficient. The menu is now
    // > a SIBLING of `.hud-topbar`, rendered from the same fragment. Asserted on the SOURCE because
    // > this is a DOM-shape fact and jsdom — no layout, no painting, `css: false` — cannot observe
    // > its consequence by any other means.
    // Comments stripped first: this file's own headers quote both class names while explaining
    // them, and a doc comment must never be read as markup. (An earlier draft matched the literal
    // tag `<div className="hud-topbar__menu">` and broke the moment that className became a
    // template literal — the assertion is about STRUCTURE, so it must not depend on the attribute's
    // spelling.)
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
    // > **CORRECTION.** This row used to require the menu and `.console-panel` to share a tier, so
    // > an open console covered the button that opened it. Once the menu had to clear
    // > `.live-hud-root` (60) that could no longer hold — the panel sits at 46.
    // >
    // > The new order is the one the requirement asks for anyway: "the menu can ALWAYS be opened".
    // > A small button in the corner floating over the console costs nothing — the panel has its own
    // > × to close, and the menu's item is "Open Console", not a toggle, so nothing about the pair
    // > is ambiguous.
    const panel = ruleBody(css('console/ConsolePanel.css'), '.console-panel')
    const m = /z-index:\s*calc\(var\(--z-pop-raised\)\s*\+\s*(\d+)\)/.exec(panel)
    expect(m, '.console-panel no longer declares a raised tier').toBeTruthy()
    expect(menuZ()).toBeGreaterThan(tiers().raised + Number(m![1]))
  })

  it('is hidden on a PHONE while the console is full-screen — and only there', () => {
    // Maintainer: the console goes edge-to-edge on a phone, so a lone menu button floating over it
    // is noise. The rule is a pair — the `--console-open` modifier (React state, pinned in
    // `TopBar.test.tsx`) AND the phone media query — and this asserts the CSS half plus, crucially,
    // that it is SCOPED: an unconditional `.hud-topbar__menu--console-open { display: none }` would
    // hide the button on desktop too, where the console is a corner panel with map around it.
    const css_ = stripComments(css('hud/top/TopBar.css'))
    const rule = /@media[^{]*\{[^@]*?\.hud-topbar__menu--console-open\s*\{[^}]*display:\s*none[^}]*\}/.exec(css_)
    expect(rule, 'no phone-scoped rule hiding the menu behind an open console').toBeTruthy()
    expect(rule![0]).toContain('max-width: 767.98px')
    // …and never outside a media query.
    const unscoped = /(^|\})\s*\.hud-topbar__menu--console-open\s*\{/.exec(css_)
    expect(unscoped, 'the hide is not scoped to phone viewports').toBeNull()
  })

  it('DOES now outrank the destructive confirm — the accepted trade-off, asserted not assumed', () => {
    // > **CORRECTION.** This row required the opposite: `menuZ() < --z-pop-blocking`, so a
    // > `<ConfirmModal>` would cover the menu. That is incompatible with "the menu can ALWAYS be
    // > opened" once the covering layer turned out to be `.live-hud-root` at 60 — there is no tier
    // > both above 60 and below 50.
    // >
    // > The trade-off is accepted deliberately and is smaller than it looks: the button opens a
    // > menu, it does not dismiss the dialog or act on the game, and `ConfirmModal` disables
    // > click-away outright so the question stays until answered. The hierarchy already ranked
    // > `.live-hud-root` (60) above `--z-pop-blocking` (50), so "the confirm dialog is not the
    // > topmost thing" was true before this change too.
    expect(menuZ()).toBeGreaterThan(tiers().blocking)
  })
})

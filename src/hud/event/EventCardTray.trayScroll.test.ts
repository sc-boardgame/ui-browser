/**
 * Pins the CSS *mechanism* (docs/agents/tasks/iteration13/03-scaling-and-fit.md §6.2,
 * `04-milestones.md` §2 M10 done-when #2) that makes a six-card event-card tray reachable at a
 * phone viewport: "wraps, then scrolls."
 *
 * `EventCardTray.css` isn't processed by vitest's default `environment: 'node'` (no `css: true`
 * in `vite.config.ts`'s `test` block, so `getComputedStyle` on a jsdom render never resolves a
 * real `max-height`/`overflow`/`calc()` chain regardless of what ships) — so, mirroring
 * `BuildOverlay.tileOverflow.test.ts`'s own precedent, this reads the real, shipped
 * `EventCardTray.css` text and asserts the exact chain of properties that together make the tray
 * reachable rather than silently clipped:
 *
 *  1. `.event-card-tray__row` still wraps (`flex-wrap: wrap`) and is still capped to `90vw` —
 *     the pre-existing R2 behaviour this milestone must not disturb.
 *  2. `.event-card-tray__stack` (the row's parent, and the note's) now caps its own height to the
 *     free vertical strip between the top and bottom bars and scrolls the overflow, rather than
 *     letting a tall wrapped stack of rows run off the top/bottom of a short viewport with no way
 *     to reach the clipped rows.
 *  3. `.event-card-tray__stack` owns `touch-action: pan-y` on its own new scroll container — M10's
 *     to set (`04-milestones.md` §5 M3×fit-milestone rule: M3 owns `touch-action` on PRE-EXISTING
 *     elements only; the milestone that CREATES a scroll container owns that container's).
 */
import { readFileSync } from 'node:fs'
import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'
import { CARD_W_EVENT_TRAY } from '../common/cardSizes'

const __dirname = dirname(fileURLToPath(import.meta.url))
const CSS_PATH = resolve(__dirname, 'EventCardTray.css')
const css = readFileSync(CSS_PATH, 'utf8')

/** The full declaration block for CSS selector `selector` (e.g. `.event-card-tray__stack {`) —
 *  the first `{ ... }` run after the selector's own opening brace. Throws a loud failure (not a
 *  silent `undefined`) if the selector has been renamed out from under this test. */
function ruleBody(selector: string): string {
  const needle = `${selector} {`
  const start = css.indexOf(needle)
  if (start === -1) throw new Error(`EventCardTray.css: no rule found for ${JSON.stringify(selector)}`)
  const bodyStart = start + needle.length
  const bodyEnd = css.indexOf('}', bodyStart)
  return css.slice(bodyStart, bodyEnd)
}

describe('EventCardTray.css — six cards at a phone viewport wrap, then scroll (03 §6.2)', () => {
  it('.event-card-tray__row still wraps and is still capped to 90vw (R2, untouched)', () => {
    const body = ruleBody('.event-card-tray__row')
    expect(body).toMatch(/flex-wrap:\s*wrap/)
    expect(body).toMatch(/max-width:\s*90vw/)
  })

  it('.event-card-tray__stack caps its height to the free strip between the bars and scrolls the rest', () => {
    const body = ruleBody('.event-card-tray__stack')
    // [Issue #137] The strip now also excludes the toggle's own reserve at its top — see below.
    expect(body).toMatch(
      /max-height:\s*calc\(100dvh - var\(--hud-safe-top\) - var\(--event-card-tray-toggle-reserve\) - var\(--hud-safe-bottom\)\)/,
    )
    expect(body).toMatch(/overflow-y:\s*auto/)
  })

  it('.event-card-tray__stack owns touch-action: pan-y on its own new scroll container', () => {
    const body = ruleBody('.event-card-tray__stack')
    expect(body).toMatch(/touch-action:\s*pan-y/)
  })
})

/**
 * Issue #137 — *"on mobile event card selection has no scroll - meaning if there are more than 2
 * event cards, they cannot be read or selected anymore. Also the spacing between the event cards
 * is unnecessarily large"* (iPhone, Safari).
 *
 * The real-browser reproduction is `docs/agents/tasks/issue-137/verify-event-tray.mjs` (44 of 50
 * phone/desktop cases failed before the fix, 0 after). That script needs Playwright, which is not
 * a repo dependency, so these pin — in CI — the four declarations it proved load-bearing. Each one
 * fails against the pre-fix stylesheet.
 */
describe('EventCardTray.css — issue #137: more than two event cards on a phone', () => {
  /** `clamp(<min>px, <n>vw, <max>px)` evaluated at a viewport width — the row gap's own form. */
  function clampPx(value: string, vw: number): number {
    const m = value.match(/clamp\(\s*([\d.]+)px\s*,\s*([\d.]+)vw\s*,\s*([\d.]+)px\s*\)/)
    if (!m) throw new Error(`not a clamp(px, vw, px): ${value}`)
    return Math.min(Math.max(Number(m[1]), (Number(m[2]) * vw) / 100), Number(m[3]))
  }
  function rowGapAt(vw: number): number {
    const decl = ruleBody('.event-card-tray__row').match(/\bgap:\s*([^;]+);/)
    if (!decl) throw new Error('.event-card-tray__row declares no gap')
    return clampPx(decl[1], vw)
  }

  it('the stack is as wide as its content (up to 90vw), not shrink-wrapped to half the screen by `left: 50%`', () => {
    // Without a width, a fixed box at `left: 50%` gets only the space right of that edge: ~196px
    // on a 393px phone — one 150px card per row, so three cards became one 733px column.
    const body = ruleBody('.event-card-tray__stack')
    expect(body).toMatch(/left:\s*50%/)
    expect(body).toMatch(/width:\s*max-content/)
    expect(body).toMatch(/max-width:\s*90vw/)
  })

  it('two cards fit side by side at every phone width from 360px up', () => {
    for (const vw of [360, 375, 390, 393, 414, 430]) {
      expect(2 * CARD_W_EVENT_TRAY + rowGapAt(vw), `at ${vw}px`).toBeLessThanOrEqual(0.9 * vw)
    }
  })

  it('the row gap is 8px on a phone, and still lets four cards fit on a 1280px desktop', () => {
    expect(rowGapAt(393)).toBe(8)
    expect(rowGapAt(360)).toBe(8)
    expect(4 * CARD_W_EVENT_TRAY + 3 * rowGapAt(1280)).toBeLessThanOrEqual(0.9 * 1280)
  })

  it('the stack itself takes touches, so a swipe that starts on the note or a gap scrolls it instead of the map', () => {
    const body = ruleBody('.event-card-tray__stack')
    expect(body).toMatch(/pointer-events:\s*auto/)
    expect(body).not.toMatch(/pointer-events:\s*none/)
  })

  it('the stack is centred in the strip below the toggle, not on the whole viewport', () => {
    const body = ruleBody('.event-card-tray__stack')
    // Centre of [safe-top + reserve, 100dvh - safe-bottom] — the same strip max-height caps it to,
    // so a full-height stack spans exactly that strip and never runs under either bar.
    expect(body).toMatch(
      /top:\s*calc\(\(var\(--hud-safe-top\) \+ var\(--event-card-tray-toggle-reserve\) \+ 100dvh - var\(--hud-safe-bottom\)\) \/ 2\)/,
    )
    expect(body).toMatch(/transform:\s*translate\(-50%,\s*-50%\)/)
  })

  it("the toggle's reserve is at least the toggle's own height plus a gap", () => {
    const reserve = ruleBody('.event-card-tray').match(/--event-card-tray-toggle-reserve:\s*([\d.]+)px/)
    expect(reserve).not.toBeNull()
    const toggle = ruleBody('.event-card-tray__toggle')
    const font = toggle.match(/font:\s*([\d.]+)px\/([\d.]+)/)!
    const [padY] = toggle.match(/padding:\s*([\d.]+)px/)!.slice(1).map(Number)
    const toggleHeight = Number(font[1]) * Number(font[2]) + 2 * padY + 2 // + 1px border each side
    expect(Number(reserve![1])).toBeGreaterThanOrEqual(toggleHeight + 4)
  })
})

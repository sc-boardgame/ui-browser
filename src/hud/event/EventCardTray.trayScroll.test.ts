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
    expect(body).toMatch(/max-height:\s*calc\(100dvh - var\(--hud-safe-top\) - var\(--hud-safe-bottom\)\)/)
    expect(body).toMatch(/overflow-y:\s*auto/)
  })

  it('.event-card-tray__stack owns touch-action: pan-y on its own new scroll container', () => {
    const body = ruleBody('.event-card-tray__stack')
    expect(body).toMatch(/touch-action:\s*pan-y/)
  })
})

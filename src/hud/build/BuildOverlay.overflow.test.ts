/**
 * [Iteration 13, M8 — docs .../iteration13/04-milestones.md §2 "M8" done-when 7, doc 03 §3]
 * *"The panel row is horizontally scrollable at 393px wide. You own the `touch-action: pan-x` on
 * any scroll container you create."*
 *
 * M8 kept the three build panels as three independent `position: fixed` boxes rather than folding
 * them into one flex row (doc 06 Q4 explicitly allows this, and `buildLayout.ts`'s header records
 * why it was necessary here). `buildLayout.test.ts` proves the consequence: with the shrink-to-fit
 * arithmetic in place the ROW itself never exceeds the viewport at any width ≥ 260px, so a
 * row-level horizontal scrollbar would have nothing to scroll.
 *
 * What genuinely overflows on a portrait phone is one level down — the Inventory's tile grids.
 * At `--ui-scale: 0.5` the Inventory panel's content box is ≈86px wide, which holds the 78px unit
 * track but not the 150px buildings track or the 100px technology-card track. Doc 03 §3's own
 * table names this row exactly (*"Inventory tile grid | grid of ~300px-min ModelTiles |
 * `overflow: auto` inside the panel + a scaled tile min-width"*), and doc 03's policy is
 * unambiguous about what must happen there: **scroll on the axis that overflows, never clip**.
 *
 * This file pins that, the same way `BuildOverlay.tileOverflow.test.ts` pins the no-overlap chain
 * and for the same reason: `BuildOverlay.css` is not processed by vitest's `environment: 'node'`,
 * and jsdom performs no layout, so the only way to assert a CSS mechanism in this repo is to read
 * the shipped stylesheet text. See that file's header for the full argument.
 *
 * The `touch-action` assertions are the load-bearing half. `src/index.css` sets
 * `#app-root { touch-action: none }` (hazard H2), which suppresses the browser's own panning for
 * every descendant that does not opt back in — so a scroll container with no `touch-action` is a
 * container that scrolls with a mouse and is dead under a finger. That failure is invisible to
 * jsdom (hazard H12) and invisible to a desktop screenshot, which is precisely why it is pinned
 * here rather than left to M12's device pass.
 */
import { readFileSync } from 'node:fs'
import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'

const __dirname = dirname(fileURLToPath(import.meta.url))
const css = readFileSync(resolve(__dirname, 'BuildOverlay.css'), 'utf8')

/** The declaration block for a selector — the first `{ ... }` run after it. Throws (a loud
 *  failure, not a silent `undefined`) if the selector is missing, so a rename is caught. */
function ruleBody(selector: string): string {
  const needle = `${selector} {`
  const start = css.indexOf(needle)
  if (start === -1) throw new Error(`BuildOverlay.css: no rule found for ${JSON.stringify(selector)}`)
  const bodyStart = start + needle.length
  return css.slice(bodyStart, css.indexOf('}', bodyStart))
}

/** Every scroll container M8 gave a horizontal axis to, and therefore owns the `touch-action` of. */
const M8_SCROLL_CONTAINERS = ['.build-modal__unit-grid', '.build-modal__roster']

describe('BuildOverlay.css — the Inventory scrolls horizontally instead of clipping (M8 done-when 7)', () => {
  it.each(M8_SCROLL_CONTAINERS)('%s scrolls on BOTH axes rather than clipping either', (selector) => {
    const body = ruleBody(selector)
    expect(body).toMatch(/overflow-x:\s*auto/)
    expect(body).toMatch(/overflow-y:\s*auto/)
    // Never `hidden`: doc 03 §3's policy is "scroll on the axis that overflows, never clip".
    expect(body).not.toMatch(/overflow(-[xy])?:\s*hidden/)
  })

  it.each(M8_SCROLL_CONTAINERS)('%s declares a touch-action that permits both pans', (selector) => {
    const body = ruleBody(selector)
    const m = /touch-action:\s*([a-z- ]+);/.exec(body)
    expect(m, `${selector} has no touch-action — #app-root's own \`none\` would kill the swipe`).not.toBeNull()
    const value = m![1].trim()
    expect(value).toContain('pan-x')
    expect(value).toContain('pan-y')
    // `none` here would be the H2 bug restated inside the panel.
    expect(value).not.toBe('none')
  })

  it('a tile is still a drag source — its own touch-action: none governs a touch that starts on it', () => {
    expect(ruleBody('.build-model-tile')).toMatch(/touch-action:\s*none/)
  })

  it('a roster GROUP still does not scroll on its own — the roster owns the scroll', () => {
    // Load-bearing, and the reason it is spelled `overflow: visible` rather than the
    // `overflow-y: visible` that shipped: once `.build-modal__unit-grid` declares
    // `overflow-x: auto`, a group left at `overflow-y: visible` computes to `auto`/`auto` per CSS
    // Overflow §3 and every section silently becomes its own scrolling box — the exact layout the
    // Iteration-6 rule exists to prevent ("the headings scroll WITH their units").
    const body = ruleBody('.build-modal__roster-group .build-modal__unit-grid')
    expect(body).toMatch(/overflow:\s*visible/)
    expect(body).not.toMatch(/overflow-[xy]:/)
  })
})

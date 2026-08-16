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
/** Block comments are stripped FIRST. Without that, a rule whose comment explains what it used to
 *  declare — several in `BuildOverlay.css` now do, since these containers changed — reads as still
 *  declaring it, and an assertion like "no `overflow: auto` here" fails on prose. `touchAction.test.ts`
 *  learned this the same way and strips for the same reason. */
function ruleBody(selector: string): string {
  const stripped = css.replace(/\/\*[\s\S]*?\*\//g, '')
  const needle = `${selector} {`
  const start = stripped.indexOf(needle)
  if (start === -1) throw new Error(`BuildOverlay.css: no rule found for ${JSON.stringify(selector)}`)
  const bodyStart = start + needle.length
  return stripped.slice(bodyStart, stripped.indexOf('}', bodyStart))
}

/** Every scroll container M8 gave a horizontal axis to, and therefore owns the `touch-action` of. */
/**
 * > **CORRECTION (maintainer: "instead of having each individual section — Buildings, Modules,
 * > Base — scrollable, only make the entire Build page scrollable").** This list held the two
 * > containers M8 created, `.build-modal__unit-grid` and `.build-modal__roster`. Neither scrolls
 * > any more: the Buildings/Modules/Base page stacked three of them in a panel ~86px wide, each
 * > showing a sliver of its own list while the page itself could not move.
 * >
 * > **The M8 guarantee this file exists for is unchanged — it MOVED.** Doc 03 §3's policy is
 * > "scroll on the axis that overflows, never clip", and the axis that overflows is still both,
 * > and it is still never clipped. What changed is which element answers for it, so the list is one
 * > entry and the rows below read exactly as they did. The sections' own non-scrolling is asserted
 * > separately, because "the page region scrolls" and "nothing inside it does" can fail
 * > independently and only the pair is the fix.
 * >
 * > **Second correction, same task:** the entry was briefly `.build-modal` — the whole panel — which
 * > scrolled the titles, the page arrows and the Next-step button away with the content
 * > (*"the headlines should remain fixed. Same for the 'Next step' and the page cycle arrows"*).
 * > Chrome stays put by living OUTSIDE the scroller, so the scroller is the element that wraps the
 * > pages and nothing else.
 */
const M8_SCROLL_CONTAINERS = ['.build-modal__page-scroll']

/** The sections that must NOT own a scroll of their own any more. */
const NON_SCROLLING_SECTIONS = ['.build-modal__unit-grid', '.build-modal__roster', '.build-modal__units']

describe('BuildOverlay.css — the Inventory scrolls horizontally instead of clipping (M8 done-when 7)', () => {
  it.each(M8_SCROLL_CONTAINERS)('%s scrolls on BOTH axes rather than clipping either', (selector) => {
    const body = ruleBody(selector)
    expect(body).toMatch(/overflow-x:\s*auto/)
    expect(body).toMatch(/overflow-y:\s*auto/)
    // Never `hidden`: doc 03 §3's policy is "scroll on the axis that overflows, never clip".
    expect(body).not.toMatch(/overflow(-[xy])?:\s*hidden/)
  })

  it.each(NON_SCROLLING_SECTIONS)('%s does NOT scroll on its own — it grows and the panel scrolls', (selector) => {
    const body = ruleBody(selector)
    expect(body, `${selector} still owns a scroll`).not.toMatch(/overflow(-[xy])?:\s*(auto|scroll)/)
    // …and it must not stretch to the panel's height either, or it would be a sliver again with
    // nothing to hand upward. `flex: 0 0 auto` is what makes it size to its content.
    expect(body, `${selector} still competes for the panel's height`).toMatch(/flex:\s*0 0 auto/)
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

  // [live device defect — "in the inventory on the technology page, scrolling is very difficult:
  // if the swipe starts on a card, drag and drop is automatically activated"] The INVERSE of what
  // this used to assert (`.build-model-tile` resolving `touch-action: none`), and the inversion is
  // the fix rather than a relaxation of it. A tile is still a drag source; what changed is WHEN a
  // finger's drag begins — `useHoldToDragPress` defers it to a hold and suppresses the scroll from
  // that moment on, so the tile no longer needs to forbid scrolling pre-emptively. On a phone this
  // panel is ~86px wide and these tiles tile it, so `none` here meant the page could not be
  // scrolled by finger at all.
  it('a tile no longer forbids the browser from scrolling a swipe that starts on it', () => {
    expect(ruleBody('.build-model-tile')).toMatch(/touch-action:\s*auto/)
  })

  it('…and wins that value against StagingTile.css by specificity, not by import order', () => {
    // `ModelTile`/`ImageTile` put both classes on one element, and `.hud-staging-tile` declares
    // `touch-action: none`. Equal specificity ⇒ whichever stylesheet is imported last would win,
    // which is not a decision either file makes deliberately.
    expect(ruleBody('.hud-staging-tile.build-model-tile')).toMatch(/touch-action:\s*auto/)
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

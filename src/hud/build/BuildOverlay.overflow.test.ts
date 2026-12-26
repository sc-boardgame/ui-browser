/**
 * *"The panel row is horizontally scrollable at 393px wide.
 *
 * `buildLayout.test.ts` proves the consequence: with the shrink-to-fit arithmetic in place the
 * ROW itself never exceeds the viewport at any width ≥ 260px, so a row-level horizontal
 * scrollbar would have nothing to scroll.
 */
import { describe, expect, it } from 'vitest'
import { cssRule, readCss } from '../common/cssTestkit'

const css = readCss('./BuildOverlay.css', import.meta.url)

const ruleBody = (selector: string) => cssRule(css, selector)

/** Every scroll container M8 gave a horizontal axis to, and therefore owns the `touch-action` of. */
/**
 * Neither scrolls any more: the Buildings/Modules/Base page stacked three of them in a panel
 * ~86px wide, each showing a sliver of its own list while the page itself could not move.
 *
 * Doc 03 §3's policy is "scroll on the axis that overflows, never clip", and the axis that
 * overflows is still both, and it is still never clipped.
 */
const M8_SCROLL_CONTAINERS = ['.build-modal__page-scroll']

/** The sections that must NOT own a scroll of their own any more. */
const NON_SCROLLING_SECTIONS = [
  '.build-modal__unit-grid',
  '.build-modal__roster',
  '.build-modal__units',
]

describe('BuildOverlay.css — the Inventory scrolls horizontally instead of clipping (M8 done-when 7)', () => {
  it.each(M8_SCROLL_CONTAINERS)(
    '%s scrolls on BOTH axes rather than clipping either',
    (selector) => {
      const body = ruleBody(selector)
      expect(body).toMatch(/overflow-x:\s*auto/)
      expect(body).toMatch(/overflow-y:\s*auto/)
      expect(body).not.toMatch(/overflow(-[xy])?:\s*hidden/)
    },
  )

  it.each(NON_SCROLLING_SECTIONS)(
    '%s does NOT scroll on its own — it grows and the panel scrolls',
    (selector) => {
      const body = ruleBody(selector)
      expect(body, `${selector} still owns a scroll`).not.toMatch(
        /overflow(-[xy])?:\s*(auto|scroll)/,
      )
      // …and it must not stretch to the panel's height either, or it would be a sliver again with
      // nothing to hand upward. `flex: 0 0 auto` is what makes it size to its content.
      expect(body, `${selector} still competes for the panel's height`).toMatch(/flex:\s*0 0 auto/)
    },
  )

  it.each(M8_SCROLL_CONTAINERS)('%s declares a touch-action that permits both pans', (selector) => {
    const body = ruleBody(selector)
    const m = /touch-action:\s*([a-z- ]+);/.exec(body)
    expect(
      m,
      `${selector} has no touch-action — #app-root's own \`none\` would kill the swipe`,
    ).not.toBeNull()
    const value = m![1].trim()
    expect(value).toContain('pan-x')
    expect(value).toContain('pan-y')
    expect(value).not.toBe('none')
  })

  it('a tile is still a drag source — its own touch-action: none governs a touch that starts on it', () => {
    expect(ruleBody('.build-model-tile')).toMatch(/touch-action:\s*none/)
  })

  // The technology page's tile, and ONLY it, relaxes the rule above so a finger can scroll that
  // page; its drag waits for a hold and then a move instead (`useHoldToDragPress`, wired in
  // `TechnologyTile` alone).
  it('…except the technology card, which relaxes it so that page can be scrolled by finger', () => {
    expect(ruleBody('.build-model-tile.build-model-tile--card')).toMatch(/touch-action:\s*auto/)
  })
})

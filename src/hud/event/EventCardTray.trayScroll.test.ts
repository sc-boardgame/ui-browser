import { describe, expect, it } from 'vitest'
import { cssRule, readCss } from '../common/cssTestkit'

const css = readCss('./EventCardTray.css', import.meta.url)

describe('EventCardTray.css', () => {
  const stack = cssRule(css, '.event-card-tray__stack')

  it('wraps the cards and scrolls the rest, by touch too', () => {
    expect(cssRule(css, '.event-card-tray__row')).toMatch(/flex-wrap:\s*wrap/)
    expect(stack).toMatch(/overflow-y:\s*auto/)
    expect(stack).toMatch(/touch-action:\s*pan-y/)
    // A swipe that starts between two cards has to scroll the cards, not move the map.
    expect(stack).toMatch(/pointer-events:\s*auto/)
  })

  it('stays between the phase strip and the action bar, and between the player cards and the menu', () => {
    expect(stack).toMatch(
      /max-height:\s*calc\(100dvh - var\(--hud-safe-top\) - var\(--card-strip-bottom\)\)/,
    )
    expect(stack).toMatch(
      /top:\s*calc\(\(var\(--hud-safe-top\) \+ 100dvh - var\(--card-strip-bottom\)\) \/ 2\)/,
    )
    expect(stack).toMatch(/left:\s*var\(--staging-center\)/)
    expect(stack).toMatch(/max-width:\s*var\(--card-strip-max-w\)/)
    // Without a width of its own, a box at `left: 50%` is squeezed into the right half (#137).
    expect(stack).toMatch(/width:\s*max-content/)
  })
})

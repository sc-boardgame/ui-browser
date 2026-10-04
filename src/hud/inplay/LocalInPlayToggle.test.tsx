// @vitest-environment jsdom
/**
 * <LocalInPlayToggle> — the viewer's own in-play tab, placed by its OFFSET from the local card
 * rather than by the card body's screen position (sc-boardgame/ui-browser#106: a tab placed at a
 * measured screen position stayed behind, off screen, when an iPhone rotation moved the card).
 *
 *  1. The wrapper carries the body's offsets from the card's bottom-left corner as CSS variables,
 *     never a `top`/`left` in screen pixels.
 *  2. Those offsets are the same wherever the card is on screen.
 *  3. A card with no box yet leaves the tab on its CSS fallback rather than collapsing it to 0px.
 */
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import type { Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import type { PlayerSummary } from '../../engine/types'
import { cardId } from '../../engine/types'
import { LocalInPlayToggle } from './PlayerInPlayPanel'

const PLAYER = {
  id: 'p1',
  name: 'p1',
  leader: 'p1',
  race: 'terran',
  colorIndex: 0,
  conquestPoints: 0,
  isActive: false,
  heroArt: '',
  leadershipCardsInPlay: [cardId(1), cardId(2)],
} as unknown as PlayerSummary

let container: HTMLDivElement
let root: Root | null = null
let card: HTMLDivElement

function rect(left: number, top: number, width: number, height: number): DOMRect {
  return {
    left,
    top,
    width,
    height,
    right: left + width,
    bottom: top + height,
    x: left,
    y: top,
  } as DOMRect
}

/** A fake `.player-card--local` whose card and body sit at `top` on screen. */
function placeCard(top: number, bodyHeight = 40) {
  const body = card.querySelector<HTMLElement>('.player-card__body')!
  card.getBoundingClientRect = () => rect(4, top, 100, 30 + bodyHeight + 6)
  body.getBoundingClientRect = () => rect(6, top + 30, 96, bodyHeight)
}

function mount() {
  act(() => {
    root = createRoot(container)
    root.render(<LocalInPlayToggle player={PLAYER} />)
  })
  return container.querySelector<HTMLElement>('.player-seat__toggle--local')!
}

beforeEach(() => {
  card = document.createElement('div')
  card.className = 'player-card player-card--local'
  card.innerHTML = '<div class="player-card__body"></div>'
  document.body.appendChild(card)
  container = document.createElement('div')
  document.body.appendChild(container)
})

afterEach(() => {
  act(() => root?.unmount())
  root = null
  card.remove()
  container.remove()
})

describe('<LocalInPlayToggle> — anchored to the card, not to a screen position', () => {
  it('places the tab by the body offsets from the card corner, as CSS variables', () => {
    placeCard(300)
    const wrapper = mount()
    expect(wrapper.style.top).toBe('')
    expect(wrapper.style.left).toBe('')
    expect(wrapper.style.getPropertyValue('--inplay-local-dx')).toBe('98px')
    expect(wrapper.style.getPropertyValue('--inplay-local-dy')).toBe('6px')
    expect(wrapper.querySelector<HTMLElement>('.inplay-toggle')!.style.height).toBe('40px')
  })

  it('measures the same offsets wherever the card sits on screen', () => {
    placeCard(700)
    const portrait = mount()
    const before = [
      portrait.style.getPropertyValue('--inplay-local-dx'),
      portrait.style.getPropertyValue('--inplay-local-dy'),
    ]
    act(() => root?.unmount())
    placeCard(250)
    const landscape = mount()
    expect([
      landscape.style.getPropertyValue('--inplay-local-dx'),
      landscape.style.getPropertyValue('--inplay-local-dy'),
    ]).toEqual(before)
  })

  it('keeps the CSS fallback while the card has no box', () => {
    placeCard(0, 0)
    const wrapper = mount()
    expect(wrapper.style.getPropertyValue('--inplay-local-dx')).toBe('')
    expect(wrapper.querySelector<HTMLElement>('.inplay-toggle')!.style.height).toBe('')
  })
})

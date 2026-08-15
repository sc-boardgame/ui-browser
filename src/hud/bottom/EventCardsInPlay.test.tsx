// @vitest-environment jsdom
/**
 * EventCardsInPlay.test.tsx — Iteration 14, M7 (docs .../iteration14/04-cards-piles-hand.md §5,
 * 06-milestones.md M7's done-when).
 *
 * Renders the REAL `<EventCardsInPlay>` through `react-dom/client` + `act` (this repo's own
 * no-testing-library idiom — see `DrawDiscardPiles.test.tsx`, `CommandsArea.test.tsx`), seeded
 * with the shared `mockPlayerView`/`mockCatalog` fixtures (`eventCardsInPlay: [101, 102, 103]`, the
 * same reference fixture `verify-geometry.mjs` and `04-cards-piles-hand.md` cite).
 *
 * What this pins, each to a specific M7 done-when item:
 *  1. The strip's own footprint (`.hud-event-cards`'s inline `height`) is the RESTING visible
 *     height, unaffected by hover; each card's `translateY` is `hiddenPx` at `'rest'` normally and
 *     at `'clusterHover'` once the pointer enters the strip's own hit area — "overflow at rest and
 *     lift on cluster hover". `enlargeOnHover={false}` is pinned as a SOURCE assertion (the
 *     "SOURCE OF TRUTH" idiom `cardEnlargeStacking.test.tsx` already uses for a claim jsdom's
 *     stylesheet-free rendering cannot otherwise prove — jsdom applies no CSS, so a hover timer
 *     firing a portal-enlarge cannot be distinguished from one that never fires by DOM shape alone
 *     without also disproving the SAME shared timer path `Card.test`-equivalent files don't cover
 *     either; the source text is the honest instrument here).
 *  2. Clicking a card opens the SAME `'prompt'`-anchored overlay a hand card does
 *     (`.hud-card-enlarged--prompt`) and clears a selection made elsewhere (one global slot,
 *     `useCardSelection` — hazard H4).
 *  3. The scroll wrapper (`.hud-event-cards`) never needs to clip vertically: its `padding-bottom`
 *     equals `hiddenPx(h, IN_PLAY_OVERFLOW, 'clusterHover')` (hazard H3, 04 §5.3).
 *  5. `<Card>`'s own `enlargeOnHover` default is untouched (still `true`) — a SOURCE assertion
 *     against `Card.tsx` itself, not just this file.
 */
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import type { Root } from 'react-dom/client'
import { readFileSync } from 'node:fs'
import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { mockCatalog } from '../../engine/fixtures/catalog'
import { mockPlayerView } from '../../engine/fixtures/playerView'
import { cardId } from '../../engine/types'
import { useGameStore } from '../../state/gameStore'
import { useUiStore } from '../../state/uiStore'
import { useUiScaleStore } from '../../state/uiScale'
import { inPlayCardWidthPx } from '../common/bottomCardSizes'
import { IN_PLAY_OVERFLOW, hiddenPx, visiblePx } from '../common/bottomOverflow'
import { CARD_ASPECT } from '../common/cardGeometry'
import { PopLayerProvider } from '../common/PopLayer'
import { EventCardsInPlay } from './EventCardsInPlay'

const HERE = dirname(fileURLToPath(import.meta.url))
const SRC_ROOT = resolve(HERE, '..', '..')

let container: HTMLDivElement
let root: Root

beforeEach(() => {
  useGameStore.getState().seed(mockPlayerView, mockCatalog)
  useUiScaleStore.setState({ scale: 1 })
  useUiStore.getState().setSelectedCardId(null)
  Object.defineProperty(window, 'innerWidth', { value: 1280, writable: true, configurable: true })
  Object.defineProperty(window, 'innerHeight', { value: 720, writable: true, configurable: true })
  container = document.createElement('div')
  document.body.appendChild(container)
  root = createRoot(container)
})

afterEach(() => {
  act(() => root.unmount())
  container.remove()
  useUiScaleStore.setState({ scale: 1 })
  useUiStore.getState().setSelectedCardId(null)
})

function render() {
  act(() => {
    root.render(
      <PopLayerProvider>
        <EventCardsInPlay />
      </PopLayerProvider>,
    )
  })
}

/** React derives `onPointerEnter`/`onPointerLeave` from the BUBBLING `pointerover`/`pointerout`
 *  pair, not from a bare (non-bubbling) `pointerenter`/`pointerleave` dispatch — see
 *  `CardHand.test.tsx`'s own note, same idiom reused verbatim here. */
function pointerEnterFromOutside(target: Element): void {
  act(() => {
    target.dispatchEvent(
      new PointerEvent('pointerover', { bubbles: true, pointerType: 'mouse', relatedTarget: null }),
    )
  })
}
function pointerLeaveToOutside(target: Element): void {
  act(() => {
    target.dispatchEvent(
      new PointerEvent('pointerout', { bubbles: true, pointerType: 'mouse', relatedTarget: document.body }),
    )
  })
}

function expectedGeometry() {
  const w = inPlayCardWidthPx(1280, 720, 1)
  const h = Math.round(w * CARD_ASPECT)
  return { h, frameHeight: visiblePx(h, IN_PLAY_OVERFLOW, 'rest'), scrollPad: hiddenPx(h, IN_PLAY_OVERFLOW, 'clusterHover') }
}

describe('geometry — footprint, scroll padding, per-card translateY (done-when 1, 3)', () => {
  it('renders one card per eventCardsInPlay entry (fixture: 3)', () => {
    render()
    expect(mockPlayerView.localPlayer.eventCardsInPlay.length).toBe(3)
    expect(container.querySelectorAll('.hud-event-cards__card').length).toBe(3)
  })

  it('.hud-event-cards height is the RESTING visible height; padding-bottom is hiddenPx at clusterHover (hazard H3)', () => {
    render()
    const { frameHeight, scrollPad } = expectedGeometry()
    const strip = container.querySelector('.hud-event-cards') as HTMLElement
    expect(strip.style.height).toBe(`${frameHeight}px`)
    expect(strip.style.paddingBottom).toBe(`${scrollPad}px`)
  })

  it('at rest, every card translateY equals hiddenPx(h, IN_PLAY_OVERFLOW, "rest")', () => {
    render()
    const { h } = expectedGeometry()
    const expected = hiddenPx(h, IN_PLAY_OVERFLOW, 'rest')
    const cards = container.querySelectorAll('.hud-event-cards__card')
    for (const card of Array.from(cards)) {
      expect((card as HTMLElement).style.transform).toBe(`translateY(${expected}px)`)
    }
  })

  it('hovering the strip lifts every card to hiddenPx(h, IN_PLAY_OVERFLOW, "clusterHover") — "slightly moved up"', () => {
    render()
    const { h } = expectedGeometry()
    const strip = container.querySelector('.hud-event-cards') as HTMLElement
    pointerEnterFromOutside(strip)
    const expected = hiddenPx(h, IN_PLAY_OVERFLOW, 'clusterHover')
    const cards = container.querySelectorAll('.hud-event-cards__card')
    expect(cards.length).toBeGreaterThan(0)
    for (const card of Array.from(cards)) {
      expect((card as HTMLElement).style.transform).toBe(`translateY(${expected}px)`)
    }
  })

  it('leaving the strip returns every card to the resting translateY', () => {
    render()
    const { h } = expectedGeometry()
    const strip = container.querySelector('.hud-event-cards') as HTMLElement
    pointerEnterFromOutside(strip)
    pointerLeaveToOutside(strip)
    const expected = hiddenPx(h, IN_PLAY_OVERFLOW, 'rest')
    const card = container.querySelector('.hud-event-cards__card') as HTMLElement
    expect(card.style.transform).toBe(`translateY(${expected}px)`)
  })

  it('clusterHover hides LESS than rest — hovering reveals more, not less', () => {
    const { h } = expectedGeometry()
    expect(hiddenPx(h, IN_PLAY_OVERFLOW, 'clusterHover')).toBeLessThan(hiddenPx(h, IN_PLAY_OVERFLOW, 'rest'))
  })
})

describe('click opens the prompt-anchored prominent display and clears another selection (done-when 2)', () => {
  it('clicking a card selects it (uiStore.selectedCardId) and renders .hud-card-enlarged--prompt', () => {
    render()
    const firstCard = container.querySelector('.hud-event-cards__card') as HTMLElement
    act(() => firstCard.click())
    expect(useUiStore.getState().selectedCardId).toBe(cardId(101))
    const enlarged = document.querySelector('.hud-card-enlarged')
    expect(enlarged).not.toBeNull()
    expect(enlarged?.className).toContain('hud-card-enlarged--prompt')
  })

  it('clicking a card here REPLACES a selection made elsewhere — one global slot', () => {
    // Simulate a hand card already selected before this strip's own click handler runs.
    act(() => useUiStore.getState().setSelectedCardId(cardId(0)))
    render()
    expect(useUiStore.getState().selectedCardId).toBe(cardId(0))

    const firstCard = container.querySelector('.hud-event-cards__card') as HTMLElement
    act(() => firstCard.click())
    expect(useUiStore.getState().selectedCardId).toBe(cardId(101))
  })

  it('clicking the same card again deselects it (toggle)', () => {
    render()
    const firstCard = container.querySelector('.hud-event-cards__card') as HTMLElement
    act(() => firstCard.click())
    expect(useUiStore.getState().selectedCardId).toBe(cardId(101))
    act(() => firstCard.click())
    expect(useUiStore.getState().selectedCardId).toBeNull()
  })
})

describe('SOURCE OF TRUTH — enlargeOnHover / enlargeAnchor wiring (done-when 1, 5)', () => {
  it('EventCardsInPlay.tsx passes enlargeOnHover={false} and enlargeAnchor="prompt" to <Card>', () => {
    const tsx = readFileSync(resolve(SRC_ROOT, 'hud/bottom/EventCardsInPlay.tsx'), 'utf8')
    expect(tsx).toMatch(/enlargeOnHover=\{false\}/)
    expect(tsx).toMatch(/enlargeAnchor="prompt"/)
  })

  it("<Card>'s own enlargeOnHover default is untouched — still true — and no other call site was edited by this file", () => {
    const cardTsx = readFileSync(resolve(SRC_ROOT, 'hud/common/Card.tsx'), 'utf8')
    expect(cardTsx).toMatch(/enlargeOnHover\s*=\s*true/)
  })
})

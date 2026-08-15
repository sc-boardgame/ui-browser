// @vitest-environment jsdom
/**
 * TechnologiesInPlay.test.tsx — Iteration 14, M7 (docs .../iteration14/04-cards-piles-hand.md §5,
 * 06-milestones.md M7's done-when). Mirrors `EventCardsInPlay.test.tsx`'s shape — see that file's
 * header for the full rationale of each assertion — minus the scroll-wrapper/H3 checks, which do
 * not apply here: this strip is `flex: 0 0 auto` / `overflow: visible` and never scrolls (doc
 * §5.3's own closing line — a player's play-area technologies are bounded by their faction's
 * pool). Fixture: `playAreaTechnologies: [201, 202]`.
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
import { TechnologiesInPlay } from './TechnologiesInPlay'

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
        <TechnologiesInPlay />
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

function expectedGeometry() {
  const w = inPlayCardWidthPx(1280, 720, 1)
  const h = Math.round(w * CARD_ASPECT)
  return { h, frameHeight: visiblePx(h, IN_PLAY_OVERFLOW, 'rest') }
}

describe('geometry — footprint and per-card translateY (done-when 1)', () => {
  it('renders one card per playAreaTechnologies entry (fixture: 2)', () => {
    render()
    expect(mockPlayerView.localPlayer.playAreaTechnologies.length).toBe(2)
    expect(container.querySelectorAll('.hud-technologies-in-play__card').length).toBe(2)
  })

  it('.hud-technologies-in-play height is the RESTING visible height', () => {
    render()
    const { frameHeight } = expectedGeometry()
    const strip = container.querySelector('.hud-technologies-in-play') as HTMLElement
    expect(strip.style.height).toBe(`${frameHeight}px`)
  })

  it('at rest, every card translateY equals hiddenPx(h, IN_PLAY_OVERFLOW, "rest")', () => {
    render()
    const { h } = expectedGeometry()
    const expected = hiddenPx(h, IN_PLAY_OVERFLOW, 'rest')
    const cards = container.querySelectorAll('.hud-technologies-in-play__card')
    for (const card of Array.from(cards)) {
      expect((card as HTMLElement).style.transform).toBe(`translateY(${expected}px)`)
    }
  })

  it('hovering the strip lifts every card to hiddenPx(h, IN_PLAY_OVERFLOW, "clusterHover")', () => {
    render()
    const { h } = expectedGeometry()
    const strip = container.querySelector('.hud-technologies-in-play') as HTMLElement
    pointerEnterFromOutside(strip)
    const expected = hiddenPx(h, IN_PLAY_OVERFLOW, 'clusterHover')
    const cards = container.querySelectorAll('.hud-technologies-in-play__card')
    expect(cards.length).toBeGreaterThan(0)
    for (const card of Array.from(cards)) {
      expect((card as HTMLElement).style.transform).toBe(`translateY(${expected}px)`)
    }
  })
})

describe('click opens the prompt-anchored prominent display and clears another selection (done-when 2)', () => {
  it('clicking a card selects it and renders .hud-card-enlarged--prompt', () => {
    render()
    const firstCard = container.querySelector('.hud-technologies-in-play__card') as HTMLElement
    act(() => firstCard.click())
    expect(useUiStore.getState().selectedCardId).toBe(cardId(201))
    const enlarged = document.querySelector('.hud-card-enlarged')
    expect(enlarged).not.toBeNull()
    expect(enlarged?.className).toContain('hud-card-enlarged--prompt')
  })

  it('clicking a card here REPLACES a selection made elsewhere — one global slot', () => {
    act(() => useUiStore.getState().setSelectedCardId(cardId(0)))
    render()
    const firstCard = container.querySelector('.hud-technologies-in-play__card') as HTMLElement
    act(() => firstCard.click())
    expect(useUiStore.getState().selectedCardId).toBe(cardId(201))
  })
})

describe('SOURCE OF TRUTH — enlargeOnHover / enlargeAnchor wiring (done-when 1, 5)', () => {
  it('TechnologiesInPlay.tsx passes enlargeOnHover={false} and enlargeAnchor="prompt" to <Card>', () => {
    const tsx = readFileSync(resolve(SRC_ROOT, 'hud/bottom/TechnologiesInPlay.tsx'), 'utf8')
    expect(tsx).toMatch(/enlargeOnHover=\{false\}/)
    expect(tsx).toMatch(/enlargeAnchor="prompt"/)
  })

  it("<Card>'s own enlargeOnHover default is untouched — still true", () => {
    const cardTsx = readFileSync(resolve(SRC_ROOT, 'hud/common/Card.tsx'), 'utf8')
    expect(cardTsx).toMatch(/enlargeOnHover\s*=\s*true/)
  })
})

// @vitest-environment jsdom
/** Looking through the discard piles: how they open, what they show, how they close. */
import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { mockCatalog } from '../../engine/fixtures/catalog'
import { mockPlayerView } from '../../engine/fixtures/playerView'
import { cardId, playerId, type CardId } from '../../engine/types'
import { useDiscardPileStore } from '../../state/discardPileStore'
import { useGameStore } from '../../state/gameStore'
import { usePlayerCardStore } from '../../state/playerCardStore'
import { DrawDiscardPiles } from '../bottom/DrawDiscardPiles'
import { inPlayEnlargedRect } from '../common/cardEnlargeAnchor'
import { PopLayerProvider } from '../common/PopLayer'
import { PlayerCardOverlay } from '../left/PlayerCardOverlay'
import { DiscardPileViewer } from './DiscardPileViewer'
import { discardViewerPlacement } from './discardViewerLayout'

const ME = mockPlayerView.localPlayerId!
const KERRIGAN = playerId('queenofblades')

let container: HTMLDivElement
let root: Root

function seed(piles: Record<string, { drawPileSize: number; discardPile: CardId[] }>) {
  const players = mockPlayerView.players.map((p) => ({ ...p, ...piles[p.id] }))
  useGameStore.getState().seed({ ...mockPlayerView, players }, mockCatalog)
}

beforeEach(() => {
  seed({
    [ME]: { drawPileSize: 9, discardPile: [cardId(4)] },
    [KERRIGAN]: { drawPileSize: 11, discardPile: [2, 3, 1].map(cardId) },
  })
  useDiscardPileStore.setState({ openPlayerId: null })
  usePlayerCardStore.setState({ enlargedPlayerId: null })
  container = document.createElement('div')
  document.body.appendChild(container)
  root = createRoot(container)
  act(() =>
    root.render(
      <PopLayerProvider>
        <PlayerCardOverlay />
        <DiscardPileViewer />
        <DrawDiscardPiles />
      </PopLayerProvider>,
    ),
  )
})

afterEach(() => {
  act(() => root.unmount())
  container.remove()
  vi.unstubAllGlobals()
})

const find = (selector: string) => document.querySelector<HTMLElement>(selector)
const press = (selector: string) => act(() => find(selector)!.click())
const names = () =>
  [...document.querySelectorAll('.discard-viewer__cards .hud-card')].map((c) =>
    c.getAttribute('aria-label'),
  )
const nameOf = (id: number) => mockCatalog.cards[cardId(id)]!.name

describe('opening a discard pile', () => {
  it('opens your own from the pile beside your hand', () => {
    expect(find('.discard-viewer')).toBeNull()
    press('.hud-draw-discard__pile--open')
    expect(names()).toEqual([nameOf(4)])
  })

  it("opens another player's from their large card, which says how many cards they can draw", () => {
    act(() => usePlayerCardStore.getState().openLargeCard(KERRIGAN))
    expect(find('.player-piles')!.textContent).toBe('Draw pile11Discard pile3')
    press('.player-piles__pile--open')
    expect(names()).toEqual([1, 2, 3].map(nameOf))
    expect(find('.discard-viewer__counts')!.textContent).toContain('Draw pile 11')
    expect(find('.player-card-overlay')).toBeNull()
  })

  it('goes from one player to the next', () => {
    press('.hud-draw-discard__pile--open')
    const tab = [...document.querySelectorAll<HTMLElement>('.discard-viewer__player')].find(
      (b) => b.textContent === 'Queen of Blades',
    )!
    act(() => tab.click())
    expect(names()).toHaveLength(3)
    expect(tab.getAttribute('aria-pressed')).toBe('true')
  })

  it('follows the game while it is open', () => {
    act(() => useDiscardPileStore.getState().openPile(KERRIGAN))
    act(() => seed({ [KERRIGAN]: { drawPileSize: 14, discardPile: [] } }))
    expect(names()).toEqual([])
    expect(find('.discard-viewer__empty')!.textContent).toBe('No cards discarded')
  })
})

describe('closing it', () => {
  beforeEach(() => act(() => useDiscardPileStore.getState().openPile(KERRIGAN)))

  it.each(['.discard-viewer .hud-modal__close', '.discard-viewer__backdrop'])('by %s', (button) => {
    press(button)
    expect(find('.discard-viewer')).toBeNull()
  })

  it('by Escape', () => {
    act(() => {
      document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }))
    })
    expect(find('.discard-viewer')).toBeNull()
  })
})

describe('without a mouse', () => {
  it('a tap enlarges a card, and a tap on the large one puts it away but keeps the pile open', () => {
    vi.stubGlobal('matchMedia', () => ({
      matches: false,
      addEventListener: () => {},
      removeEventListener: () => {},
    }))
    act(() => useDiscardPileStore.getState().openPile(KERRIGAN))
    press('.discard-viewer__cards [role="button"]')
    expect(find('.hud-card-enlarged img')!.getAttribute('alt')).toBe(nameOf(1))
    act(() => {
      find('.hud-card-enlarged')!.dispatchEvent(new Event('pointerdown', { bubbles: true }))
    })
    press('.hud-card-enlarged')
    expect(find('.hud-card-enlarged')).toBeNull()
    expect(find('.discard-viewer')).not.toBeNull()
  })
})

describe('where it lies', () => {
  it.each([
    [1024, 768],
    [1280, 720],
    [1440, 900],
    [1920, 1080],
  ])('leaves room for the enlarged card at %ix%i', (vw, vh) => {
    const { left, width } = discardViewerPlacement(vw, vh, 1)
    expect(parseFloat(left!)).toBeGreaterThanOrEqual(0)
    expect(parseFloat(left!) + parseFloat(width!)).toBeLessThan(inPlayEnlargedRect(vw, vh, 1).left)
  })
})

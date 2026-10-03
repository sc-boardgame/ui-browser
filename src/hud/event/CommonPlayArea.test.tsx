// @vitest-environment jsdom
/**
 * <CommonPlayArea> — the common play area as a collapsible menu in the top-left of the map
 * (iteration 12, R-B; reworked into a menu for the in-play card panels).
 *
 *  1. Empty gate: zero common cards ⇒ `null`, not an empty tab.
 *  2. Collapsed by default: only the arrow tab (with the count) shows; pressing it drops the cards.
 *  3. H8: a common card renders in this menu and NOT in the viewer's own player panel, and an
 *     ordinary in-play card the other way round — both read the same store, as in the real tree.
 */
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import type { Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { useGameStore } from '../../state/gameStore'
import { CommonPlayArea } from './CommonPlayArea'
import { PlayerInPlayContents, PlayerInPlayToggle } from '../inplay/PlayerInPlayPanel'
import { useInPlayPanelStore } from '../inplay/inPlayPanelStore'
import type { CardId } from '../../engine/types'
import { cardId } from '../../engine/types'

const COMMON_CARD = cardId(901)
const IN_PLAY_CARD = cardId(902)

function catalogWithCards(ids: CardId[]) {
  return {
    units: {},
    cards: Object.fromEntries(ids.map((id) => [id, { id, name: `Card ${id}` }])),
    cardBackArt: '',
    planetsMeta: {},
    resourceHeaders: { crystal: '', gas: '' },
    buildTracks: { terran: [], protoss: [], zerg: [] },
    raceBuildCosts: {
      terran: { worker: { crystal: 0, gas: 0 }, transport: { crystal: 0, gas: 0 }, base: { crystal: 0, gas: 0 } },
      protoss: { worker: { crystal: 0, gas: 0 }, transport: { crystal: 0, gas: 0 }, base: { crystal: 0, gas: 0 } },
      zerg: { worker: { crystal: 0, gas: 0 }, transport: { crystal: 0, gas: 0 }, base: { crystal: 0, gas: 0 } },
    },
    buildings: {},
    modules: {},
  } as unknown as ReturnType<typeof useGameStore.getState>['catalog']
}

const LOCAL = 'p1' as ReturnType<typeof useGameStore.getState>['localPlayerId'] & string

function setLocalPlayerEventCards(opts: { eventCardsInPlay: CardId[]; eventCardsInCommonPlay?: CardId[] }) {
  useGameStore.setState((s) => ({
    localPlayerId: LOCAL,
    players: [
      {
        id: LOCAL,
        name: 'p1',
        leader: 'p1',
        race: 'terran',
        colorIndex: 0,
        conquestPoints: 0,
        isActive: false,
        heroArt: '',
        eventCardsInPlay: opts.eventCardsInPlay,
      },
    ] as ReturnType<typeof useGameStore.getState>['players'],
    localPlayer: {
      ...s.localPlayer,
      eventCardsInPlay: opts.eventCardsInPlay,
      eventCardsInCommonPlay: opts.eventCardsInCommonPlay,
    },
  }))
}

let container: HTMLDivElement
let root: Root

beforeEach(() => {
  useGameStore.setState({ catalog: catalogWithCards([COMMON_CARD, IN_PLAY_CARD]) })
  useInPlayPanelStore.setState({ globalOpen: false, openPlayerId: null })
  container = document.createElement('div')
  document.body.appendChild(container)
})

afterEach(() => {
  act(() => {
    root.unmount()
  })
  container.remove()
})

function mountCommonPlayAreaOnly() {
  act(() => {
    root = createRoot(container)
    root.render(<CommonPlayArea />)
  })
}

function mountBoth() {
  act(() => {
    root = createRoot(container)
    root.render(
      <>
        <CommonPlayArea />
        <div className="own-panel">
          <PlayerInPlayContents player={useGameStore.getState().players[0]!} />
        </div>
      </>,
    )
  })
}

function corner() {
  return container.querySelector('.common-play-area')
}
function strip() {
  return container.querySelector('.own-panel')
}
function toggle() {
  return corner()!.querySelector('.inplay-toggle') as HTMLButtonElement
}
function expand() {
  act(() => {
    toggle().click()
  })
}

describe('<CommonPlayArea> — empty gate (R-B: "only when there is actually something in the common playarea")', () => {
  it('renders null when eventCardsInCommonPlay is absent (mock fixtures / pre-i12 literals)', () => {
    setLocalPlayerEventCards({ eventCardsInPlay: [], eventCardsInCommonPlay: undefined })
    mountCommonPlayAreaOnly()
    expect(corner()).toBeNull()
  })

  it('renders null when eventCardsInCommonPlay is an empty array', () => {
    setLocalPlayerEventCards({ eventCardsInPlay: [], eventCardsInCommonPlay: [] })
    mountCommonPlayAreaOnly()
    expect(corner()).toBeNull()
  })
})

describe('<CommonPlayArea> — a collapsed menu when non-empty', () => {
  it('shows only the arrow tab, with the card count, until it is pressed', () => {
    setLocalPlayerEventCards({ eventCardsInPlay: [], eventCardsInCommonPlay: [COMMON_CARD] })
    mountCommonPlayAreaOnly()
    expect(corner()).not.toBeNull()
    expect(toggle().getAttribute('aria-expanded')).toBe('false')
    expect(toggle().querySelector('.inplay-toggle__count')!.textContent).toBe('1')
    expect(corner()!.querySelectorAll('[role="img"]').length).toBe(0)
  })

  it('pressing the tab drops one card preview per common card; pressing again folds them away', () => {
    setLocalPlayerEventCards({ eventCardsInPlay: [], eventCardsInCommonPlay: [COMMON_CARD] })
    mountCommonPlayAreaOnly()
    expand()
    expect(toggle().getAttribute('aria-expanded')).toBe('true')
    expect(corner()!.querySelectorAll('[role="img"]').length).toBe(1)
    expect(corner()!.querySelector(`[aria-label="Card ${COMMON_CARD}"]`)).not.toBeNull()
    expand()
    expect(corner()!.querySelectorAll('[role="img"]').length).toBe(0)
  })
})

// [H8, the mandatory assertion] Every common card must render in exactly one place: the menu,
// never the viewer's own in-play panel — proven at the render layer off one shared snapshot.
describe('<CommonPlayArea> + the own in-play panel — H8: exactly one place each card renders', () => {
  it('a common-play-area card appears in the menu and is ABSENT from the own panel', () => {
    setLocalPlayerEventCards({ eventCardsInPlay: [IN_PLAY_CARD], eventCardsInCommonPlay: [COMMON_CARD] })
    mountBoth()
    expand()

    expect(corner()!.querySelector(`[aria-label="Card ${COMMON_CARD}"]`)).not.toBeNull()
    expect(strip()!.querySelector(`[aria-label="Card ${COMMON_CARD}"]`)).toBeNull()
  })

  it('an ordinary in-play-area card appears in the own panel and is ABSENT from the menu', () => {
    setLocalPlayerEventCards({ eventCardsInPlay: [IN_PLAY_CARD], eventCardsInCommonPlay: [COMMON_CARD] })
    mountBoth()
    expand()

    expect(strip()!.querySelector(`[aria-label="Card ${IN_PLAY_CARD}"]`)).not.toBeNull()
    expect(corner()!.querySelector(`[aria-label="Card ${IN_PLAY_CARD}"]`)).toBeNull()
  })
})

describe('<PlayerInPlayContents> — one section per kind of card', () => {
  function mountContents(over: Record<string, unknown>) {
    const player = { ...useGameStore.getState().players[0]!, ...over }
    act(() => {
      root = createRoot(container)
      root.render(<PlayerInPlayContents player={player} />)
    })
  }

  it('shows an Event cards and a Technology section, and leaves empty kinds out', () => {
    setLocalPlayerEventCards({ eventCardsInPlay: [IN_PLAY_CARD] })
    mountContents({ playAreaTechnologies: [COMMON_CARD] })
    const sections = [...container.querySelectorAll('.inplay-section')].map((s) => s.getAttribute('aria-label'))
    expect(sections).toEqual(['Event cards', 'Technology'])
    expect(container.querySelector(`[aria-label="Card ${COMMON_CARD}"]`)).not.toBeNull()
  })

  it('says so when the player has nothing in play', () => {
    setLocalPlayerEventCards({ eventCardsInPlay: [] })
    mountContents({})
    expect(container.querySelector('.inplay-section')).toBeNull()
    expect(container.textContent).toMatch(/Nothing in play/)
  })
})

describe('<PlayerInPlayToggle> — only shown when there is something behind it', () => {
  function mountToggle(over: Record<string, unknown>) {
    const player = { ...useGameStore.getState().players[0]!, ...over }
    act(() => {
      root = createRoot(container)
      root.render(<PlayerInPlayToggle player={player} />)
    })
  }

  it('renders nothing for a player with no cards in play', () => {
    setLocalPlayerEventCards({ eventCardsInPlay: [] })
    mountToggle({})
    expect(container.querySelector('.inplay-toggle')).toBeNull()
  })

  it('renders the tab with the count once a card is in play', () => {
    setLocalPlayerEventCards({ eventCardsInPlay: [IN_PLAY_CARD] })
    mountToggle({ playAreaTechnologies: [COMMON_CARD] })
    expect(container.querySelector('.inplay-toggle__count')!.textContent).toBe('2')
  })
})

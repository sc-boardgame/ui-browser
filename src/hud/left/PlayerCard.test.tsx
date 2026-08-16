// @vitest-environment jsdom
/**
 * [Iteration 16] `<PlayerCard>` rendered for real, through `react-dom/client` + `act` (this repo's
 * own no-testing-library idiom — see `EventCardsInPlay.test.tsx`, `DrawDiscardPiles.test.tsx`),
 * seeded from the shared `mockPlayerView`/`mockCatalog` fixtures.
 *
 * `playerCardModel.test.ts` and `playerCardArt.test.ts` already pin the derivations and the art
 * paths in isolation. What only a render can answer, and what this file is therefore for:
 *
 *  1. **Every number the maintainer asked for is actually on screen, in the right slot.** A card
 *     that silently drops one field looks fine in a screenshot next to five that work.
 *  2. **`undefined` renders as `—`, not `0`.** The distinction between "the view didn't carry it"
 *     and "it really is zero" is only observable in the rendered text.
 *  3. **The orders badge is phase-gated.** `ordersRemaining` is meaningless outside Planning, and
 *     the fixture is mid-Execution — so the mock view is exactly the case that must NOT show it.
 *  4. **The `+N` force-mine corner appears only when non-zero.** A `+0` badge is noise.
 *  5. **The same component serves both variants**, differing only by a modifier class.
 */
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import type { Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { mockCatalog } from '../../engine/fixtures/catalog'
import { mockPlayerView } from '../../engine/fixtures/playerView'
import { playerId } from '../../engine/types'
import type { PlayerSummary } from '../../engine/types'
import { useGameStore } from '../../state/gameStore'
import { PlayerCard } from './PlayerCard'
import { CONQUEST_POINT_ART, EVENT_CARD_BACK_ART, orderTokenBackArt } from './playerCardArt'
import { useBuildStore } from '../build/buildStore'
import { usePlayerCardStore } from '../../state/playerCardStore'

let container: HTMLDivElement
let root: Root

beforeEach(() => {
  useGameStore.getState().seed(mockPlayerView, mockCatalog)
  container = document.createElement('div')
  document.body.appendChild(container)
  root = createRoot(container)
})

afterEach(() => {
  act(() => root.unmount())
  container.remove()
})

const ARCTURUS = mockPlayerView.players.find((p) => p.id === playerId('arcturusmengsk'))!
const RAYNOR = mockPlayerView.players.find((p) => p.id === playerId('jimraynor'))!
const KERRIGAN = mockPlayerView.players.find((p) => p.id === playerId('queenofblades'))!

function render(player: PlayerSummary, variant?: 'rail' | 'local' | 'large') {
  act(() => root.render(<PlayerCard player={player} variant={variant} />))
  return container.querySelector('.player-card')!
}

/** The text printed over one chip, found by the chip's own modifier class. */
function chipValue(card: Element, kind: string): string | null {
  return card.querySelector(`.player-card__chip--${kind} .player-card__chip-value`)?.textContent ?? null
}

function chipCorner(card: Element, kind: string): string | null {
  return card.querySelector(`.player-card__chip--${kind} .player-card__chip-corner`)?.textContent ?? null
}

describe('PlayerCard — the maintainer\'s spec, slot by slot', () => {
  it('top-left is the hero art, top-middle the conquest token with the live count over it', () => {
    const card = render(ARCTURUS)
    expect(card.querySelector('.player-card__hero-art')?.getAttribute('src')).toBe(ARCTURUS.heroArt)
    expect(card.querySelector('.player-card__conquest-art')?.getAttribute('src')).toBe(CONQUEST_POINT_ART)
    expect(card.querySelector('.player-card__conquest-value')?.textContent).toBe('4')
  })

  it('the player name renders below the top row', () => {
    expect(render(ARCTURUS).querySelector('.player-card__name')?.textContent).toBe('Arcturus Mengsk')
  })

  it('the five chips carry workers / minerals / gas / combat cards / event cards, in that order', () => {
    const card = render(ARCTURUS)
    const kinds = [...card.querySelectorAll('.player-card__chip')].map(
      (el) => [...el.classList].find((c) => c.startsWith('player-card__chip--')),
    )
    expect(kinds).toEqual([
      'player-card__chip--workers',
      'player-card__chip--crystal',
      'player-card__chip--gas',
      'player-card__chip--combat',
      'player-card__chip--event',
    ])
    expect(chipValue(card, 'workers')).toBe('3')
    expect(chipValue(card, 'crystal')).toBe('4')
    expect(chipValue(card, 'gas')).toBe('3')
    expect(chipValue(card, 'combat')).toBe('7')
    expect(chipValue(card, 'event')).toBe('2')
  })

  it('the mineral and gas chips carry a +N force-mine corner badge', () => {
    const card = render(ARCTURUS)
    expect(chipCorner(card, 'crystal')).toBe('+3')
    expect(chipCorner(card, 'gas')).toBe('+2')
  })

  it('a chip with nothing extra to force mine has NO corner badge — a +0 is noise, not information', () => {
    const card = render(RAYNOR)
    expect(chipCorner(card, 'crystal')).toBeNull()
    expect(chipCorner(card, 'gas')).toBeNull()
  })

  it('the combat chip shows THIS leader\'s own card back; the event chip the shared event-deck back', () => {
    const card = render(KERRIGAN)
    const combat = card.querySelector('.player-card__chip--combat .player-card__chip-art')
    const event = card.querySelector('.player-card__chip--event .player-card__chip-art')
    expect(combat?.getAttribute('src')).toBe('/assets/cards/back/queenofblades.png')
    expect(event?.getAttribute('src')).toBe(EVENT_CARD_BACK_ART)
  })

  // Every token icon is a plain <img> pointing at an alpha-keyed PNG. It used to be a CSS
  // background cropped out of the raw packed scan in place, which brought a black rectangle with it
  // onto a translucent panel — the maintainer's "remove those backgrounds".
  it('the token icons are <img> elements, not CSS backgrounds — no inline background-image anywhere on the card', () => {
    const card = render(ARCTURUS)
    for (const el of card.querySelectorAll<HTMLElement>('[style]')) {
      expect(el.style.backgroundImage, `${el.className} still paints a CSS background`).toBe('')
    }
  })

  it('the worker chip carries the unavailable-worker count as its leading corner number', () => {
    const card = render(ARCTURUS) // workersAvailable 3, workersUnavailable 2
    expect(chipValue(card, 'workers')).toBe('3')
    expect(
      card.querySelector('.player-card__chip--workers .player-card__chip-corner--leading')?.textContent,
    ).toBe('2')
  })

  it('that corner shows a real 0 — unlike the resource chips\' `+N`, "nothing committed yet" is information', () => {
    const card = render(RAYNOR) // workersUnavailable 0
    expect(
      card.querySelector('.player-card__chip--workers .player-card__chip-corner--leading')?.textContent,
    ).toBe('0')
  })

  it('the module row draws one field per printed module space, with an icon on each bought module', () => {
    // Arcturus (terran, 5 spaces) owns SUPPLY ×2 + R&D ×1 in the fixture.
    const card = render(ARCTURUS)
    const fields = [...card.querySelectorAll('.player-card__module')]
    expect(fields).toHaveLength(5)
    expect(fields.filter((f) => f.classList.contains('player-card__module--filled'))).toHaveLength(3)
    expect(card.querySelectorAll('.player-card__module-art')).toHaveLength(3)
  })

  it('zerg gets three module fields, not five — the race\'s own printed cap', () => {
    expect(render(KERRIGAN).querySelectorAll('.player-card__module')).toHaveLength(3)
  })

  it('the buildings column shows one tile per TRACK, each hover-titled "<name> (stage <level>)"', () => {
    const card = render(KERRIGAN) // zerg, FIRST 2 / SECOND 1 / THIRD 2
    const tiles = [...card.querySelectorAll('.player-card__building')]
    expect(tiles.map((t) => t.getAttribute('title'))).toEqual([
      'Spawning Pool (stage 2)',
      "Queen's Nest (stage 1)",
      'Spire (stage 2)',
    ])
    expect(card.querySelectorAll('.player-card__building-art')).toHaveLength(3)
  })

  // The maintainer's report: "only one of the buildings is shown". A live player opens the game with
  // just the free FIRST-track building, and the column used to render only built tracks — so all
  // three tracks must render whatever the player has actually built.
  it('shows ALL THREE tracks even when only the free starting building is built', () => {
    const card = render(RAYNOR) // buildingLevels: { FIRST: 1 }
    const tiles = [...card.querySelectorAll('.player-card__building')]
    expect(tiles).toHaveLength(3)
    expect(tiles.map((t) => t.getAttribute('title'))).toEqual([
      'Barracks (stage 1)',
      'Factory (not built)',
      'Starport (not built)',
    ])
  })

  it('marks which of those tracks are built, and draws REAL art on all three either way — unbuilt ones show stage 1 (greyed by CSS)', () => {
    const tiles = [...render(RAYNOR).querySelectorAll('.player-card__building')]
    expect(tiles.map((t) => t.classList.contains('player-card__building--built'))).toEqual([true, false, false])
    // Including the free stage-1 Barracks, whose art is the faction-sheet crop — the maintainer's
    // "we ALWAYS want to show the correct asset".
    expect(tiles.map((t) => t.querySelector('.player-card__building-art')?.getAttribute('src'))).toEqual([
      '/assets/markers/buildings/jimraynor/barracks1-front.png',
      '/assets/markers/buildings/jimraynor/factory1-front.png',
      '/assets/markers/buildings/jimraynor/starport1-front.png',
    ])
  })

  it('NEVER renders the building name as text — the name lives only in the hover title (maintainer\'s ask)', () => {
    for (const player of [ARCTURUS, KERRIGAN, RAYNOR]) {
      const card = render(player)
      for (const tile of card.querySelectorAll('.player-card__building')) {
        expect(tile.textContent, `${player.name}'s building tiles must carry no text`).toBe('')
      }
    }
  })
})

describe('PlayerCard — the orders badge is Planning-Phase-only', () => {
  it('is absent in the mock view, which is mid-EXECUTION — even though ordersRemaining is seeded', () => {
    expect(useGameStore.getState().phase).toBe('EXECUTION')
    expect(ARCTURUS.ordersRemaining).toBe(2)
    expect(render(ARCTURUS).querySelector('.player-card__orders')).toBeNull()
  })

  it('appears during PLANNING, over this leader\'s OWN face-down order-token art', () => {
    act(() => useGameStore.setState({ phase: 'PLANNING' }))
    const card = render(KERRIGAN)
    expect(card.querySelector('.player-card__orders-value')?.textContent).toBe('4')
    expect(card.querySelector('.player-card__orders-art')?.getAttribute('src')).toBe(
      orderTokenBackArt('queenofblades'),
    )
  })

  it('a player who has placed all four still gets the badge, reading 0 — "none left" is information during Planning', () => {
    act(() => useGameStore.setState({ phase: 'PLANNING' }))
    expect(render(RAYNOR).querySelector('.player-card__orders-value')?.textContent).toBe('0')
  })
})

describe('PlayerCard — honest absence', () => {
  const bare: PlayerSummary = {
    id: playerId('nobody'),
    name: 'Nobody',
    leader: 'Nobody',
    race: 'terran',
    colorIndex: 0,
    conquestPoints: 0,
    isActive: false,
    heroArt: '/assets/heroes/arcturusmengsk.png',
  }

  it('a PlayerSummary carrying none of the new fields renders every stat as an em dash, never as 0', () => {
    const card = render(bare)
    for (const kind of ['workers', 'crystal', 'gas', 'combat', 'event']) {
      expect(chipValue(card, kind), `${kind} should read as absent, not zero`).toBe('—')
    }
  })

  it('and no corner numbers at all, three unbuilt building slots, and every module field empty', () => {
    const card = render(bare)
    // Both kinds: no `+N` force-mine badge (the view carried no `resources`), and no leading
    // unavailable-worker number either (it carried no `workersUnavailable`) — absent is absent.
    expect(card.querySelector('.player-card__chip-corner')).toBeNull()
    // The three tracks are a property of the RACE, not of this player's progress, so they render
    // even for a summary carrying no `buildingLevels` at all — all three simply read as unbuilt.
    const tiles = [...card.querySelectorAll('.player-card__building')]
    expect(tiles).toHaveLength(3)
    expect(tiles.some((t) => t.classList.contains('player-card__building--built'))).toBe(false)
    // The catalog still knows terran prints 5 spaces, so the grid is drawn; it is simply all empty.
    expect(card.querySelectorAll('.player-card__module')).toHaveLength(5)
    expect(card.querySelectorAll('.player-card__module-art')).toHaveLength(0)
  })
})

describe('PlayerCard — one component, two placements', () => {
  it('defaults to the rail variant', () => {
    expect(render(KERRIGAN).classList.contains('player-card--rail')).toBe(true)
  })

  // "Same contents" holds for every stat on the card — the variant changes placement, not data.
  // The one exception is the turn label's wording ("Your turn" vs "Their turn"), which is covered by
  // its own test above; this player is not the active one, so no label renders either way here.
  it('the local variant differs ONLY by its modifier class — same contents, deliberately', () => {
    const railHtml = render(ARCTURUS, 'rail').innerHTML
    const localCard = render(ARCTURUS, 'local')
    expect(localCard.classList.contains('player-card--local')).toBe(true)
    expect(localCard.innerHTML).toBe(railHtml)
  })

  it('marks the active player on the card itself', () => {
    expect(render(KERRIGAN).classList.contains('player-card--active')).toBe(false)
    expect(render({ ...KERRIGAN, isActive: true }).classList.contains('player-card--active')).toBe(true)
  })

  // Maintainer's ask: "the player card whose turn it currently is should be marked somehow... maybe
  // also a small label 'Their turn' in the border".
  it('the active player gets a turn label; nobody else has one', () => {
    expect(render(KERRIGAN).querySelector('.player-card__turn')).toBeNull()
    expect(render({ ...KERRIGAN, isActive: true }).querySelector('.player-card__turn')?.textContent).toBe('Their turn')
  })

  it("but the viewer's OWN card says 'Your turn' — the one string on this card that depends on who is looking", () => {
    const own = render({ ...ARCTURUS, isActive: true }, 'local')
    expect(own.querySelector('.player-card__turn')?.textContent).toBe('Your turn')
  })

  it("the label's accessible name always identifies WHOSE turn, even where the visible text says 'Their'", () => {
    const rail = render({ ...KERRIGAN, isActive: true })
    expect(rail.querySelector('.player-card__turn')?.getAttribute('aria-label')).toBe("Queen of Blades's turn")
  })

  // Maintainer's ask: "remove the inventory button — instead pressing the own player card should
  // open the inventory. Make it so the inventory closes when pressing the player card again."
  it("the LOCAL card is the Inventory toggle — press opens, press again closes", () => {
    useBuildStore.setState({ open: false })
    const card = render(ARCTURUS, 'local') as HTMLElement
    expect(card.getAttribute('role')).toBe('button')
    expect(card.getAttribute('aria-pressed')).toBe('false')

    act(() => card.click())
    expect(useBuildStore.getState().open).toBe(true)

    act(() => card.click())
    expect(useBuildStore.getState().open).toBe(false)
  })

  it('reflects the overlay state as aria-pressed, so "press again to close" is visible, not remembered', () => {
    useBuildStore.setState({ open: true })
    expect(render(ARCTURUS, 'local').getAttribute('aria-pressed')).toBe('true')
    useBuildStore.setState({ open: false })
  })

  it('Enter and Space work too — the same contract a real <button> would give', () => {
    for (const key of ['Enter', ' ']) {
      useBuildStore.setState({ open: false })
      const card = render(ARCTURUS, 'local') as HTMLElement
      act(() => {
        card.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true }))
      })
      expect(useBuildStore.getState().open, `${key} should toggle`).toBe(true)
    }
    useBuildStore.setState({ open: false })
  })

  // [Iteration 16 follow-up] The two asks partition by whose card it is: the viewer's own opens the
  // Inventory (an earlier, explicit instruction), an opponent's opens the large view (this one).
  // One gesture cannot do both, and an opponent has no inventory to open.
  it("an OPPONENT's card never opens the Inventory — that surface is unavoidably the viewer's own", () => {
    useBuildStore.setState({ open: false })
    usePlayerCardStore.setState({ enlargedPlayerId: null })
    const card = render(KERRIGAN) as HTMLElement
    act(() => card.click())
    expect(useBuildStore.getState().open).toBe(false)
  })

  it("an OPPONENT's card opens the large view, and pressing it again closes it", () => {
    usePlayerCardStore.setState({ enlargedPlayerId: null })
    const card = render(KERRIGAN) as HTMLElement
    expect(card.getAttribute('role')).toBe('button')

    act(() => card.click())
    expect(usePlayerCardStore.getState().enlargedPlayerId).toBe(KERRIGAN.id)

    act(() => card.click())
    expect(usePlayerCardStore.getState().enlargedPlayerId).toBeNull()
  })

  it('the LARGE view is not itself pressable — it is already the enlarged card, and its overlay owns dismissal', () => {
    usePlayerCardStore.setState({ enlargedPlayerId: KERRIGAN.id })
    const card = render(KERRIGAN, 'large')
    expect(card.getAttribute('role')).toBeNull()
    expect(card.getAttribute('tabindex')).toBeNull()
    usePlayerCardStore.setState({ enlargedPlayerId: null })
  })

  it('a card that is not pressable contains nothing focusable either — it is a readout', () => {
    const card = render(KERRIGAN, 'large')
    expect(card.querySelectorAll('button, [role="button"], [tabindex]')).toHaveLength(0)
  })
})

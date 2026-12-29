// @vitest-environment jsdom
/**
 * `<PlayerCard>` rendered for real, through `react-dom/client` + `act` (this repo's own
 * no-testing-library idiom — see `EventCardsInPlay.test.tsx`, `DrawDiscardPiles.test.tsx`),
 * seeded from the shared `mockPlayerView`/`mockCatalog` fixtures.
 *
 * What only a render can answer, and what this file is therefore for.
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
import {
  CONQUEST_POINT_ART,
  EVENT_CARD_BACK_ART,
  FIRST_PLAYER_ART,
  orderTokenBackArt,
} from './playerCardArt'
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
  return (
    card.querySelector(`.player-card__chip--${kind} .player-card__chip-value`)?.textContent ?? null
  )
}

function chipSub(card: Element, kind: string): string | null {
  return (
    card.querySelector(`.player-card__chip--${kind} .player-card__chip-sub`)?.textContent ?? null
  )
}

describe("PlayerCard — the maintainer's spec, slot by slot", () => {
  it('the head shows the hero art, and the conquest token beside its count', () => {
    const card = render(ARCTURUS)
    expect(card.querySelector('.player-card__hero-art')?.getAttribute('src')).toBe(ARCTURUS.heroArt)
    expect(card.querySelector('.player-card__conquest img')?.getAttribute('src')).toBe(
      CONQUEST_POINT_ART,
    )
    expect(card.querySelector('.player-card__conquest-value')?.textContent).toBe('4')
  })

  it.each(['rail', 'local', 'large'] as const)(
    'the first player has the first player token, and nobody else does (%s)',
    (variant) => {
      const token = (p: PlayerSummary) => render(p, variant).querySelector('.player-card__first')
      const first = token({ ...KERRIGAN, isFirstPlayer: true })
      expect(first?.getAttribute('src')).toBe(FIRST_PLAYER_ART)
      expect(first?.getAttribute('alt')).toBe('First player')
      expect(token({ ...KERRIGAN, isFirstPlayer: false })).toBeNull()
    },
  )

  it('Team Play: the teammate is marked, and the title has what the team has together', () => {
    const team = { mate: 'you', withViewer: true, points: 9, goal: 30 }
    const card = render({ ...KERRIGAN, playsForPoints: true, team })
    expect(card.querySelector('.player-card__ally')?.textContent).toBe('Ally')
    expect(card.querySelector('.player-card__conquest')?.getAttribute('title')).toBe(
      'Conquest points (team: 9 of 30)',
    )
    expect(
      render({ ...KERRIGAN, team: { ...team, withViewer: false } }).querySelector(
        '.player-card__ally',
      ),
    ).toBeNull()
  })

  it('says that a player is out, also while the game finishes their turn', () => {
    const gone = render({ ...ARCTURUS, isActive: true, out: 'forfeited' }, 'local')
    expect(gone.querySelector('.player-card__status')?.textContent).toBe('Gave up')
    expect(gone.classList.contains('player-card--out')).toBe(true)
    const lost = render({ ...ARCTURUS, out: 'eliminated' })
    expect(lost.querySelector('.player-card__status')?.textContent).toBe('Eliminated')
    expect(render(ARCTURUS).classList.contains('player-card--out')).toBe(false)
  })

  it('shows no conquest points in a mode without them', () => {
    expect(
      render({ ...ARCTURUS, playsForPoints: false }).querySelector('.player-card__conquest'),
    ).toBeNull()
  })

  it('the player name is in the head', () => {
    expect(render(ARCTURUS).querySelector('.player-card__name')?.textContent).toBe(
      'Arcturus Mengsk',
    )
  })

  it('the five chips carry workers / minerals / gas / combat cards / event cards, in that order', () => {
    const card = render(ARCTURUS)
    const kinds = [...card.querySelectorAll('.player-card__chip')].map((el) =>
      [...el.classList].find((c) => c.startsWith('player-card__chip--')),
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

  it('the mineral and gas chips say how much force mining could add', () => {
    const card = render(ARCTURUS)
    expect(chipSub(card, 'crystal')).toBe('+3')
    expect(chipSub(card, 'gas')).toBe('+2')
  })

  it('a chip with nothing extra to force mine says nothing, instead of +0', () => {
    const card = render(RAYNOR)
    expect(chipSub(card, 'crystal')).toBeNull()
    expect(chipSub(card, 'gas')).toBeNull()
  })

  it("the combat chip shows THIS leader's own card back; the event chip the shared event-deck back", () => {
    const card = render(KERRIGAN)
    const combat = card.querySelector('.player-card__chip--combat .player-card__chip-art')
    const event = card.querySelector('.player-card__chip--event .player-card__chip-art')
    expect(combat?.getAttribute('src')).toBe('/assets/cards/back/queenofblades.png')
    expect(event?.getAttribute('src')).toBe(EVENT_CARD_BACK_ART)
  })

  // Every token icon is a plain <img> pointing at an alpha-keyed PNG.
  it('the token icons are <img> elements, not CSS backgrounds — no inline background-image anywhere on the card', () => {
    const card = render(ARCTURUS)
    for (const el of card.querySelectorAll<HTMLElement>('[style]')) {
      expect(el.style.backgroundImage, `${el.className} still paints a CSS background`).toBe('')
    }
  })

  it('the worker chip counts the available workers out of ALL of them, those on resources included', () => {
    const card = render(ARCTURUS) // 3 available, 4 on resources, 2 unavailable
    expect(chipValue(card, 'workers')).toBe('3')
    expect(chipSub(card, 'workers')).toBe('/9')
    expect(card.querySelector('.player-card__chip--workers')!.getAttribute('title')).toBe(
      'Workers available (4 on resources, 2 unavailable)',
    )
  })

  it('8 free workers with 4 on resources read 8/12, never as "all free" (bug-reports #5)', () => {
    const card = render({
      ...ARCTURUS,
      workersAvailable: 8,
      workersAtWork: 4,
      workersUnavailable: 0,
    })
    const chip = card.querySelector('.player-card__chip--workers')!
    expect(chipValue(card, 'workers')).toBe('8')
    expect(chipSub(card, 'workers')).toBe('/12')
    expect(chip.classList.contains('player-card__chip--all-free')).toBe(false)
    expect(chip.getAttribute('title')).toBe('Workers available (4 on resources)')
  })

  it('only when nobody is placed or unavailable is the chip "all free"', () => {
    const card = render({
      ...ARCTURUS,
      workersAvailable: 8,
      workersAtWork: 0,
      workersUnavailable: 0,
    })
    const chip = card.querySelector('.player-card__chip--workers')!
    expect(chipSub(card, 'workers')).toBe('/8')
    expect(chip.classList.contains('player-card__chip--all-free')).toBe(true)
    expect(chip.getAttribute('title')).toBe('Workers available')
  })

  it('the module row draws one field per printed module space, with an icon on each bought module', () => {
    // Arcturus (terran, 5 spaces) owns SUPPLY ×2 + R&D ×1 in the fixture.
    const card = render(ARCTURUS)
    const fields = [...card.querySelectorAll('.player-card__module')]
    expect(fields).toHaveLength(5)
    expect(fields.filter((f) => f.classList.contains('player-card__module--filled'))).toHaveLength(
      3,
    )
    expect(card.querySelectorAll('.player-card__module-art')).toHaveLength(3)
  })

  it("zerg gets three module fields, not five — the race's own printed cap", () => {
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
    expect(tiles.map((t) => t.classList.contains('player-card__building--built'))).toEqual([
      true,
      false,
      false,
    ])
    expect(
      tiles.map((t) => t.querySelector('.player-card__building-art')?.getAttribute('src')),
    ).toEqual([
      '/assets/markers/buildings/jimraynor/barracks1-front.png',
      '/assets/markers/buildings/jimraynor/factory1-front.png',
      '/assets/markers/buildings/jimraynor/starport1-front.png',
    ])
  })

  it("NEVER renders the building name as text — the name lives only in the hover title (maintainer's ask)", () => {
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

  it("appears during PLANNING, over this leader's OWN face-down order-token art", () => {
    act(() => useGameStore.setState({ phase: 'PLANNING' }))
    const card = render(KERRIGAN)
    expect(card.querySelector('.player-card__orders-value')?.textContent).toBe('4')
    expect(card.querySelector('.player-card__orders img')?.getAttribute('src')).toBe(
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

  it('and no second numbers at all, three unbuilt building slots, and every module field empty', () => {
    const card = render(bare)
    // Both kinds: no `+N` force-mine badge (the view carried no `resources`), and no leading
    // worker total either (it carried none of the worker counts) — absent is absent.
    expect(card.querySelector('.player-card__chip-sub')).toBeNull()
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
    expect(render({ ...KERRIGAN, isActive: true }).classList.contains('player-card--active')).toBe(
      true,
    )
  })

  // Maintainer's ask: "the player card whose turn it currently is should be marked somehow... maybe
  // also a small label 'Their turn' in the border".
  it('says whose turn it is', () => {
    const status = (card: Element) => card.querySelector('.player-card__status')?.textContent
    expect(status(render(KERRIGAN))).not.toMatch(/turn/)
    expect(status(render({ ...KERRIGAN, isActive: true }))).toBe('Their turn')
    expect(status(render({ ...ARCTURUS, isActive: true }, 'local'))).toBe('Your turn')
  })

  it('and, while planning, how many orders are left to place', () => {
    act(() => useGameStore.setState({ phase: 'PLANNING' }))
    const status = (card: Element) => card.querySelector('.player-card__status')?.textContent
    expect(status(render(KERRIGAN))).toBe('4 orders left')
    expect(status(render({ ...ARCTURUS, isActive: true }, 'local'))).toBe('Your turn, 2 orders')
  })

  // Maintainer's ask: "remove the inventory button — instead pressing the own player card should
  // open the inventory. Make it so the inventory closes when pressing the player card again."
  it('the LOCAL card is the Inventory toggle — press opens, press again closes', () => {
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

  // The two asks partition by whose card it is: the viewer's own opens the Inventory (an
  // earlier, explicit instruction), an opponent's opens the large view (this one). One gesture
  // cannot do both, and an opponent has no inventory to open.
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

  it('the large view’s only control is the discard pile', () => {
    const card = render(KERRIGAN, 'large')
    const controls = [...card.querySelectorAll('button, [role="button"], [tabindex]')]
    expect(controls.map((c) => c.className)).toEqual([
      'player-piles__pile player-piles__pile--open',
    ])
  })
})

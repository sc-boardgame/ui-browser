// @vitest-environment jsdom
/**
 * The resolution editors on the Leadership picker, driven through the real `<FactionPicker>`:
 * Storage Facilities' mandatory token split is composed for the selected card, Emperor Arcturus I's
 * planets and first player on screens of their own, and both are committed straight to the session — nothing is left for the console.
 * The token editor lives in the actions row beside Commit, never inside the card row: that row is sized
 * to the viewport and clips, which hid the token split on a phone (ui-browser #133).
 */
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import type { Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { Command, PlayerView as WirePlayerView, SubmitResult } from 'sc-console/core'
import { useConsoleStore } from '../../console/consoleStore'
import { useGameStore } from '../../state/gameStore'
import { useLiveStore } from '../../live/liveStore'
import { setLiveSession } from '../../live/sessionRegistry'
import { PLANET_ID_MAPPING } from '../../live/projection/planetIdMap'
import type { ProjectionIndex } from '../../live/projection/projectView'
import { mockCatalog } from '../../engine/fixtures/catalog'
import { mockPlayerView } from '../../engine/fixtures/playerView'
import type { Catalog, LeadershipCardInfo } from '../../engine/types'
import { cardId } from '../../engine/types'
import { PopLayerProvider } from '../common/PopLayer'
import { FactionPicker } from './FactionPicker'

const cmd = (o: Record<string, unknown>): Command => o as unknown as Command

function idx(): ProjectionIndex {
  return {
    unitsByGroup: new Map(),
    uiRouteByRouteId: new Map(),
    routeIdByUiRoute: new Map(),
    planetIdMap: PLANET_ID_MAPPING,
    layout: {} as ProjectionIndex['layout'],
    resourceCardIdByUiId: new Map(),
    baseIdByUiBase: new Map(),
    transportIdByUiMarker: new Map(),
  }
}

const VIEW = {
  player: 'p1',
  state: {
    ruleset: { broodWar: true, variants: [] },
    flow: {
      turnOrder: ['p1', 'p2'],
      firstPlayer: 'p1',
      stack: [
        {
          '@kind': 'SetupFrame',
          step: 'CHOOSE_STAGE_I_LEADERSHIP_CARDS',
          pendingBaseDecision: null,
          pendingZAxisRoutePlacement: [],
          pendingInstallationDecision: null,
          pendingLeadershipChoice: {
            stage: 'I',
            committed: [],
            awaiting: ['p1', 'p2'],
            deferred: [],
            resolutions: [],
          },
        },
      ],
    },
    players: [{ key: 'p1', value: { id: 'p1', faction: 'RAYNOR' } }],
  },
} as unknown as WirePlayerView

function card(
  index: number,
  name: string,
  over: Partial<LeadershipCardInfo> = {},
): LeadershipCardInfo {
  return {
    faction: 'RAYNOR',
    stage: 'I',
    index,
    cardId: cardId(2_000_300 + index),
    name,
    text: '',
    startingUnits: [],
    startingWorkers: 8,
    startingTransports: 1,
    specialVictoryTrait: false,
    heroTrait: false,
    keepInPlayArea: false,
    extraChoice: 'none',
    ...over,
  }
}

const DECK = [
  card(0, 'Emperor Arcturus I', { extraChoice: 'optional' }),
  card(1, 'Storage Facilities', { extraChoice: 'mandatory', gameStartTokens: 3 }),
  card(2, 'Terran Dominion'),
]

const CATALOG: Catalog = {
  ...mockCatalog,
  cards: {
    ...mockCatalog.cards,
    ...Object.fromEntries(DECK.map((c) => [c.cardId, { id: c.cardId, name: c.name, art: '' }])),
  },
  leadershipCards: {
    RAYNOR: DECK,
    MENGSK: [],
    KERRIGAN: [],
    OVERMIND: [],
    ALDARIS: [],
    TASSADAR: [],
  },
}

const BARE_ARCTURUS = cmd({
  '@type': 'ChooseLeadershipCard',
  player: 'p1',
  card: { faction: 'RAYNOR', stage: 'I', index: 0 },
  resolution: null,
})
const BARE_DOMINION = cmd({
  '@type': 'ChooseLeadershipCard',
  player: 'p1',
  card: { faction: 'RAYNOR', stage: 'I', index: 2 },
  resolution: null,
})

const PLANETS = [
  { id: 'char', printedName: 'Char', availability: 'BOTH' },
  { id: 'aiur', printedName: 'Aiur', availability: 'BOTH' },
  { id: 'vyctor_v', printedName: 'Vyctor V', availability: 'BOTH' },
  { id: 'braxis', printedName: 'Braxis', availability: 'BASE_ONLY' },
]

let container: HTMLDivElement
let root: Root | null = null
let submit: ReturnType<typeof vi.fn>

beforeEach(() => {
  container = document.createElement('div')
  document.body.appendChild(container)
  useLiveStore.getState().clear()
  useGameStore.getState().seed({ ...mockPlayerView, players: [] }, CATALOG)
  useConsoleStore.setState({ activeSeat: 'p1', mapLive: true, pendingConfirm: null })
  submit = vi.fn(async (_cmd: Command) => ({ ok: true, events: [] }) as unknown as SubmitResult)
  setLiveSession({ submit, catalog: { raw: { planets: PLANETS } } } as never)
  useLiveStore.getState().setProjection(VIEW, idx())
  useLiveStore.getState().setLegal([BARE_ARCTURUS, BARE_DOMINION], 1, 'p1')
  act(() => {
    root = createRoot(container)
    root.render(
      <PopLayerProvider>
        <FactionPicker />
      </PopLayerProvider>,
    )
  })
})

afterEach(() => {
  const r = root
  if (r) act(() => r.unmount())
  root = null
  container.remove()
  setLiveSession(null)
  useLiveStore.getState().clear()
})

const leadCard = (key: string) => document.querySelector<HTMLElement>(`[data-card-key="${key}"]`)!
const commit = () => document.querySelector<HTMLButtonElement>('.faction-picker__action')!
/** The selected card's editor — wherever it is, there is exactly one. */
const composer = () => {
  const all = document.querySelectorAll<HTMLElement>('.lead-card__composer')
  expect(all).toHaveLength(1)
  return all[0]!
}
const click = (el: HTMLElement) => act(() => el.click())
function choose(select: HTMLSelectElement, value: string) {
  act(() => {
    select.value = value
    select.dispatchEvent(new Event('change', { bubbles: true }))
  })
}

describe('Storage Facilities — the mandatory token split', () => {
  it('opens on the selected card, starts all mineral, and commits the composed split', async () => {
    click(leadCard('RAYNOR|I|1'))
    const editor = composer()!
    expect(editor.textContent).toContain('Take 3 resource tokens')
    expect(editor.querySelector('[aria-label="Minerals"]')?.textContent).toBe('3')
    expect(editor.querySelector('[aria-label="Gas"]')?.textContent).toBe('0')

    const less = editor.querySelector<HTMLButtonElement>('[aria-label="One less mineral"]')!
    click(less)
    click(less)
    expect(editor.querySelector('[aria-label="Gas"]')?.textContent).toBe('2')
    // The click on the editor never deselected the card.
    expect(leadCard('RAYNOR|I|1').classList.contains('lead-card--selected')).toBe(true)

    await act(async () => commit().click())
    expect(submit).toHaveBeenCalledTimes(1)
    expect(submit.mock.calls[0]![0]).toEqual({
      '@type': 'ChooseLeadershipCard',
      player: 'p1',
      card: { faction: 'RAYNOR', stage: 'I', index: 1 },
      resolution: {
        '@kind': 'GrantsResourceTokensChoice',
        tokens: [
          { key: 'MINERAL', value: 1 },
          { key: 'GAS', value: 2 },
        ],
      },
    })
    expect(useConsoleStore.getState().pendingConfirm).toBeNull()
  })
})

describe('the editor is always on screen (ui-browser #133)', () => {
  // A phone in landscape: the card row is as tall as the room allows and clips its overflow, so
  // anything under a card's face sat below the fold — the reporter could not change the split and
  // committed the default all-mineral one. jsdom has no layout, so the contract is structural: the
  // editor renders in the non-scrolling actions row beside Commit, never inside the card row.
  it('Storage Facilities: the editor sits beside Commit, outside the clipped card row', () => {
    click(leadCard('RAYNOR|I|1'))
    const editor = composer()
    expect(editor.closest('.leadership-select__cards')).toBeNull()
    expect(editor.closest('.leadership-select__composer')).not.toBeNull()
  })

  it('no editor shows before a card is selected, and a card without a choice opens none', () => {
    expect(document.querySelector('.lead-card__composer')).toBeNull()
    click(leadCard('RAYNOR|I|2'))
    expect(document.querySelector('.lead-card__composer')).toBeNull()
  })
})

describe('Emperor Arcturus I: its own screens for planets, then first player', () => {
  const planets = () => [...document.querySelectorAll<HTMLElement>('.planet-select__planet')]
  const planet = (name: string) => planets().find((p) => p.textContent === name)!
  const seats = () => [...document.querySelectorAll<HTMLElement>('.first-player-select__seat')]
  const barTitle = () => document.querySelector('.picker-bar__title')!.textContent
  const openPlanets = () => {
    click(leadCard('RAYNOR|I|0'))
    expect(commit().textContent).toBe('Next')
    click(commit())
  }

  it('the card alone is never committed: its button leads to the planets', () => {
    openPlanets()
    expect(submit).not.toHaveBeenCalled()
    expect(document.querySelector('.leadership-select__cards')).toBeNull()
    // Only this ruleset's planets, with their token art.
    expect(planets().map((p) => p.textContent)).toEqual(['Aiur', 'Char', 'Vyctor V'])
    expect(planet('Vyctor V').querySelector('img')!.getAttribute('src')).toBe(
      '/assets/planets/vyctorv.jpg',
    )
  })

  it('sends the two picked planets and the new first player', async () => {
    openPlanets()
    click(planet('Vyctor V'))
    expect(commit().disabled).toBe(true)
    click(planet('Char'))
    expect(planet('Char').getAttribute('aria-pressed')).toBe('true')
    expect(seats()).toHaveLength(0)
    expect(commit().textContent).toBe('Next')
    click(commit())
    expect(submit).not.toHaveBeenCalled()
    expect(planets()).toEqual(seats())
    expect(document.querySelector('.faction-picker__title')!.textContent).toBe(
      'Who gets the first player token?',
    )
    expect(barTitle()).toBe('p1 keeps the first player token')
    expect(seats().map((s) => s.getAttribute('aria-pressed'))).toEqual(['true', 'false'])
    click(seats()[1]!)
    expect(barTitle()).toBe('p2 gets the first player token')
    expect(seats()[1]!.querySelector('.first-player-select__token')).not.toBeNull()
    expect(seats()[0]!.querySelector('.first-player-select__token')).toBeNull()
    expect(commit().textContent).toBe('Confirm')
    await act(async () => commit().click())
    expect(submit.mock.calls[0]![0]).toEqual({
      ...BARE_ARCTURUS,
      resolution: {
        '@kind': 'SelectsStartingPlanetsAndReassignsFirstPlayer',
        chosenPlanets: ['vyctor_v', 'char'],
        newFirstPlayer: 'p2',
      },
    })
  })

  it('drawing the planets at random still asks about the first player', async () => {
    openPlanets()
    expect(commit().textContent).toBe('Draw at random')
    click(commit())
    click(seats()[1]!)
    await act(async () => commit().click())
    expect(submit).toHaveBeenCalledWith({
      ...BARE_ARCTURUS,
      resolution: {
        '@kind': 'SelectsStartingPlanetsAndReassignsFirstPlayer',
        chosenPlanets: null,
        newFirstPlayer: 'p2',
      },
    })
  })

  it('with nothing picked it declines both powers', async () => {
    openPlanets()
    click(commit())
    await act(async () => commit().click())
    expect(submit).toHaveBeenCalledWith(BARE_ARCTURUS)
  })

  it('giving the token to whoever holds it changes nothing', async () => {
    openPlanets()
    click(commit())
    click(seats()[1]!)
    click(seats()[0]!)
    await act(async () => commit().click())
    expect(submit).toHaveBeenCalledWith(BARE_ARCTURUS)
  })

  it('Back returns step by step and keeps the picks', () => {
    const back = () => click(document.querySelector<HTMLElement>('.picker-bar__secondary')!)
    openPlanets()
    click(planet('Vyctor V'))
    click(planet('Char'))
    click(commit())
    click(seats()[1]!)
    back()
    expect(planet('Char').getAttribute('aria-pressed')).toBe('true')
    click(commit())
    expect(seats().map((s) => s.getAttribute('aria-pressed'))).toEqual(['false', 'true'])
    back()
    back()
    expect(leadCard('RAYNOR|I|0').classList.contains('lead-card--selected')).toBe(true)
    click(commit())
    expect(planet('Char').getAttribute('aria-pressed')).toBe('true')
  })
})

it('no line on the Leadership picker mentions the console', () => {
  click(leadCard('RAYNOR|I|0'))
  expect(document.querySelector('.faction-picker')!.textContent).not.toMatch(/console/i)
  click(leadCard('RAYNOR|I|1'))
  expect(document.querySelector('.faction-picker')!.textContent).not.toMatch(/console/i)
})

describe('a card whose commit targets an offered planet (Teeming Spawn, ui-browser #121)', () => {
  const onPlanet = (planet: string) =>
    cmd({
      '@type': 'ChooseLeadershipCard',
      player: 'p1',
      card: { faction: 'RAYNOR', stage: 'I', index: 2 },
      resolution: { '@kind': 'ChoosesPlanet', planet },
    })

  beforeEach(() => {
    act(() => useLiveStore.getState().setLegal([onPlanet('aiur'), onPlanet('char')], 2, 'p1'))
  })

  it('never picks the first planet for the player: Commit waits for a pick', () => {
    click(leadCard('RAYNOR|I|2'))
    const editor = composer()!
    const target = editor.querySelector<HTMLSelectElement>('[aria-label="Target"]')!
    expect([...target.options].map((o) => o.textContent)).toEqual(['Choose…', 'Aiur', 'Char'])
    expect(commit().disabled).toBe(true)
  })

  it('commits the offered candidate for the planet the player picked', async () => {
    click(leadCard('RAYNOR|I|2'))
    const editor = composer()!
    const target = editor.querySelector<HTMLSelectElement>('[aria-label="Target"]')!
    choose(target, [...target.options].find((o) => o.textContent === 'Char')!.value)
    expect(commit().disabled).toBe(false)
    await act(async () => commit().click())
    expect(submit).toHaveBeenCalledWith(onPlanet('char'))
  })
})

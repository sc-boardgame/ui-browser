// @vitest-environment jsdom
/**
 * <OpponentPlayAreaPicker> — the render-layer half of R-A (iteration 12, M5, doc
 * `.../iteration12/03-new-surfaces.md` §1; `05-testing.md` §2 M5 row). `useOpponentEventCardTargets
 * .test.tsx` already proves the hook's own shape and gating; this file proves the DOM the component
 * builds from it: a heading per player, a card per entry, and the dimmed/`aria-disabled` treatment
 * for a card that is not currently a legal target. The real pointerdown+click GESTURE (hazard H1)
 * has its own dedicated file, `OpponentPlayAreaPicker.execute.test.tsx` — 05-testing.md's own rule
 * that a gesture is tested as a gesture, not folded into a render-shape file like this one.
 */
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import type { Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import type { Command, EventCardDefJson, EventCardResolution, PlayerView as WirePlayerView } from 'sc-console/core'
import { cardId, playerId } from '../../engine/types'
import type { CardId, PlayerSummary } from '../../engine/types'
import { useConsoleStore } from '../../console/consoleStore'
import { useGameStore } from '../../state/gameStore'
import { useLiveStore } from '../../live/liveStore'
import { setLiveSession } from '../../live/sessionRegistry'
import { uiEventCardId } from '../../live/projection/projectCatalog'
import { useEventCardPlayStore } from '../../live/hud/eventCardPlayStore'
import { WIRED_TARGET_KINDS } from '../../live/eventCardTargets'
import { OpponentPlayAreaPicker } from './OpponentPlayAreaPicker'

const cmd = (o: Record<string, unknown>): Command => o as unknown as Command
const res = (o: Record<string, unknown>): EventCardResolution => o as unknown as EventCardResolution

const SABOTEUR = 22
const DEF: EventCardDefJson = {
  id: SABOTEUR,
  printedName: 'Saboteur',
  effects: [{ kind: 'DiscardsOpponentsEventCard' }],
} as unknown as EventCardDefJson

const KERRIGAN_TARGETABLE = 21
const KERRIGAN_OTHER = 40
const ZERATUL_CARD = 41

function catalogWithCards(ids: number[]) {
  const cards = Object.fromEntries(ids.map((n) => [cardId(uiEventCardId(n)), { id: cardId(uiEventCardId(n)), name: `Card ${n}` }]))
  return {
    units: {},
    cards,
    cardBackArt: '',
    planetsMeta: {},
    resourceHeaders: { crystal: '', gas: '' },
    buildTracks: { terran: [], protoss: [], zerg: [] },
    raceBuildCosts: {},
    buildings: {},
    modules: {},
  } as unknown as ReturnType<typeof useGameStore.getState>['catalog']
}

function regroupingWireView(): WirePlayerView {
  return {
    player: 'raynor',
    state: {
      flow: {
        stack: [{ '@kind': 'RegroupingFrame', step: 'PLAY_EVENT_CARDS', owesDiscard: [], pendingStrategyChoices: [] }],
      },
      players: [],
      routes: [],
      eventCards: [],
    },
  } as unknown as WirePlayerView
}

const opponentsCard = (card: number): EventCardResolution => res({ '@kind': 'ChooseOpponentsEventCardChoice', card })

function play(resolution: EventCardResolution): Command {
  return cmd({
    '@type': 'PlayEventCard',
    player: 'raynor',
    cards: [SABOTEUR],
    resolutions: [{ key: SABOTEUR, value: resolution }],
  })
}

function playerRow(id: string, eventCardsInPlay: number[]): PlayerSummary {
  return {
    id: playerId(id),
    name: id,
    leader: id,
    race: 'terran',
    colorIndex: 0,
    conquestPoints: 0,
    isActive: false,
    heroArt: '',
    eventCardsInPlay: eventCardsInPlay.map((n) => cardId(uiEventCardId(n))),
  }
}

let container: HTMLDivElement
let root: Root | null = null

beforeEach(() => {
  container = document.createElement('div')
  document.body.appendChild(container)
  useConsoleStore.setState({ activeSeat: 'raynor', mapLive: true, pendingConfirm: null, open: false, notices: [] })
  useLiveStore.getState().clear()
  useEventCardPlayStore.setState({ selectedCardId: null, trayHidden: false })
  useGameStore.setState({
    catalog: catalogWithCards([SABOTEUR, KERRIGAN_TARGETABLE, KERRIGAN_OTHER, ZERATUL_CARD]),
    localPlayerId: playerId('raynor'),
    players: [playerRow('raynor', []), playerRow('kerrigan', [KERRIGAN_TARGETABLE, KERRIGAN_OTHER]), playerRow('zeratul', [ZERATUL_CARD])],
  })
  setLiveSession({
    submit: async () => ({ ok: true, events: [] }),
    catalog: {
      eventCardDef: (id: number) => (id === SABOTEUR ? DEF : undefined),
      eventCardName: () => 'Saboteur',
      planetName: (id: string) => id,
      resourceDef: () => undefined,
      buildingDef: () => undefined,
    },
  } as never)
})

afterEach(() => {
  if (root) {
    const r = root
    act(() => r.unmount())
    root = null
  }
  container.remove()
  ;(WIRED_TARGET_KINDS as Set<string>).delete('inPlayCard')
  useLiveStore.getState().clear()
  setLiveSession(null)
  useEventCardPlayStore.setState({ selectedCardId: null, trayHidden: false })
})

function selectSaboteur(legal: Command[]): void {
  useLiveStore.getState().setProjection(regroupingWireView(), {} as never)
  useLiveStore.getState().setLegal(legal, 1, 'raynor')
  useGameStore.setState((s) => ({
    localPlayer: { ...s.localPlayer, eventCardsInHand: [cardId(uiEventCardId(SABOTEUR))] },
  }))
  useEventCardPlayStore.setState({ selectedCardId: cardId(uiEventCardId(SABOTEUR)) })
}

function mount(): void {
  act(() => {
    root = createRoot(container)
    root.render(<OpponentPlayAreaPicker />)
  })
}

function picker(): Element | null {
  return container.querySelector('.opponent-play-area-picker')
}

function cardEl(id: number): Element | null {
  return container.querySelector(`[aria-label="Card ${id}"]`)?.closest('.opponent-play-area-picker__card') ?? null
}

describe('<OpponentPlayAreaPicker> — the empty gate', () => {
  it('renders null with nothing selected, even though opponents have cards in play', () => {
    mount()
    expect(picker()).toBeNull()
  })

  it("renders null while 'inPlayCard' is not wired", () => {
    selectSaboteur([play(opponentsCard(KERRIGAN_TARGETABLE))])
    mount()
    expect(picker()).toBeNull()
  })
})

describe('<OpponentPlayAreaPicker> — grouped by player name (R-A)', () => {
  beforeEach(() => {
    ;(WIRED_TARGET_KINDS as Set<string>).add('inPlayCard')
  })

  it('carries data-event-card-surface on its root (hazard H1)', () => {
    selectSaboteur([play(opponentsCard(KERRIGAN_TARGETABLE))])
    mount()
    expect(picker()!.getAttribute('data-event-card-surface')).toBe('')
  })

  it("shows every opponent who has an in-play card, each under a heading with that player's name", () => {
    selectSaboteur([play(opponentsCard(KERRIGAN_TARGETABLE))])
    mount()
    const headings = [...picker()!.querySelectorAll('.opponent-play-area-picker__name')].map((h) => h.textContent)
    expect(headings).toEqual(['kerrigan', 'zeratul'])
  })

  it('excludes the local player entirely, even one with cards in play', () => {
    // raynor (the viewer) is seeded with an empty eventCardsInPlay above; re-seed with one to prove
    // the exclusion is by identity, not by "the local player happens to have nothing."
    useGameStore.setState((s) => ({
      players: s.players.map((p) => (p.id === playerId('raynor') ? { ...p, eventCardsInPlay: [KERRIGAN_OTHER] as unknown as CardId[] } : p)),
    }))
    selectSaboteur([play(opponentsCard(KERRIGAN_TARGETABLE))])
    mount()
    const headings = [...picker()!.querySelectorAll('.opponent-play-area-picker__name')].map((h) => h.textContent)
    expect(headings).not.toContain('raynor')
  })

  it('every one of the shown player\'s cards renders, not just the legal targets', () => {
    selectSaboteur([play(opponentsCard(KERRIGAN_TARGETABLE))])
    mount()
    expect(cardEl(KERRIGAN_TARGETABLE)).not.toBeNull()
    expect(cardEl(KERRIGAN_OTHER)).not.toBeNull() // NOT a legal target, but still shown
  })

  it('a legal target renders enabled; a non-target renders dimmed and aria-disabled', () => {
    selectSaboteur([play(opponentsCard(KERRIGAN_TARGETABLE))])
    mount()

    const targetable = cardEl(KERRIGAN_TARGETABLE)!
    expect(targetable.className).not.toContain('--disabled')
    expect(targetable.hasAttribute('aria-disabled')).toBe(false)

    const other = cardEl(KERRIGAN_OTHER)!
    expect(other.className).toContain('opponent-play-area-picker__card--disabled')
    expect(other.getAttribute('aria-disabled')).toBe('true')
  })
})

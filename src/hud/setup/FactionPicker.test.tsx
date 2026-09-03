// @vitest-environment jsdom
/**
 * FactionPicker — the render-level test for the unconditionally-mounted Setup picker (`HudOverlay`
 * mounts this and `SetupStaging` the same way, for the same "must observe the step transition"
 * reason).
 *
 * Every DECISION lives in the pure modules beside the component and is tested there
 * (`factionPickerModel`, `factionPickerFlow`, `leadershipDeckModel`, `leadershipChoiceModel`).
 * This file only pins the class of fact a pure test structurally cannot see:
 *
 *  - the component MOUNTS without an unstable-snapshot render loop, in mock mode and in live mode
 *    before any projection has landed (the two paths every page load takes);
 *  - the mock-mode gate actually gates (`useFactionPickerActive`) — nothing renders in mock;
 *  - no `<img>` is ever pointed at a guessed path (hookup guide §1.4);
 *  - the two surfaces mount on the right frames, with the right things clickable.
 */
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import type { Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import type { Command, PlayerView as WirePlayerView } from 'sc-console/core'
import { useConsoleStore } from '../../console/consoleStore'
import { useGameStore } from '../../state/gameStore'
import { useLiveStore } from '../../live/liveStore'
import { PLANET_ID_MAPPING } from '../../live/projection/planetIdMap'
import type { ProjectionIndex } from '../../live/projection/projectView'
import { mockCatalog } from '../../engine/fixtures/catalog'
import { mockPlayerView } from '../../engine/fixtures/playerView'
import type { Catalog, LeadershipCardInfo } from '../../engine/types'
import { cardId } from '../../engine/types'
import { PopLayerProvider } from '../common/PopLayer'
import { FactionPicker } from './FactionPicker'
import { HINT_CONSOLE_ONLY } from './leadershipChoiceModel'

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

function setupView(
  step: string,
  extra: Record<string, unknown> = {},
  broodWar = false,
): WirePlayerView {
  return {
    player: 'p1',
    state: {
      ruleset: { broodWar, variants: [] },
      flow: {
        turnOrder: ['p1', 'p2'],
        stack: [
          {
            '@kind': 'SetupFrame',
            step,
            pendingBaseDecision: null,
            pendingZAxisRoutePlacement: [],
            pendingLeadershipChoice: null,
            pendingInstallationDecision: null,
            ...extra,
          },
        ],
      },
      players: [{ key: 'p1', value: { id: 'p1', faction: 'RAYNOR' } }],
    },
  } as unknown as WirePlayerView
}

const chooseFactionsView = () => setupView('CHOOSE_FACTIONS')

/** The FIRST frame of every new game: the zero-player-agency `DETERMINE_FIRST_PLAYER` step, whose
 *  automatic fold has not run yet because no command has been decided yet — while `legalCommands`
 *  already offers this seat its `ChooseFaction`s. */
const determineFirstPlayerView = () => setupView('DETERMINE_FIRST_PLAYER')

/** A Brood War game at the Stage I choice, the roster awaiting both seats. */
function leadershipView(awaiting: string[] = ['p1', 'p2']): WirePlayerView {
  return setupView(
    'CHOOSE_STAGE_I_LEADERSHIP_CARDS',
    {
      pendingLeadershipChoice: {
        stage: 'I',
        committed: [],
        awaiting,
        deferred: [],
        resolutions: [],
      },
    },
    true,
  )
}

function raynorCard(
  index: number,
  name: string,
  over: Partial<LeadershipCardInfo> = {},
): LeadershipCardInfo {
  return {
    faction: 'RAYNOR',
    stage: 'I',
    index,
    cardId: cardId(2_000_100 + index),
    name,
    text: `${name} text.`,
    startingUnits: ['marine'],
    startingWorkers: 8,
    startingTransports: 1,
    specialVictoryTrait: false,
    heroTrait: false,
    keepInPlayArea: true,
    extraChoice: 'none',
    ...over,
  }
}

const RAYNOR_DECK = [
  raynorCard(0, 'Covert Operations'),
  raynorCard(1, 'Storage Facilities', { extraChoice: 'mandatory' }),
  raynorCard(2, "Raynor's Raiders", { specialVictoryTrait: true }),
]

const CATALOG_WITH_LEADERSHIP: Catalog = {
  ...mockCatalog,
  // The faces `<Card>` renders — real public paths, exactly as `projectCatalog` registers them.
  cards: {
    ...mockCatalog.cards,
    ...Object.fromEntries(
      RAYNOR_DECK.map((c) => [
        c.cardId,
        { id: c.cardId, name: c.name, art: `/assets/cards/leadership/jimraynor/1-${c.index}.jpg` },
      ]),
    ),
  },
  leadershipCardBacks: {
    RAYNOR: { I: '/assets/cards/leadership/jimraynor/back-1.jpg' },
    MENGSK: {},
    KERRIGAN: { I: '/assets/cards/leadership/queenofblades/back-1.jpg' },
    OVERMIND: {},
    ALDARIS: {},
    TASSADAR: {},
  },
  leadershipCards: {
    RAYNOR: RAYNOR_DECK,
    MENGSK: [],
    KERRIGAN: [],
    OVERMIND: [],
    ALDARIS: [],
    TASSADAR: [],
  },
}

const CHOOSE_COVERT = cmd({
  '@type': 'ChooseLeadershipCard',
  player: 'p1',
  card: { faction: 'RAYNOR', stage: 'I', index: 0 },
  resolution: null,
})
const CHOOSE_RAIDERS = cmd({
  '@type': 'ChooseLeadershipCard',
  player: 'p1',
  card: { faction: 'RAYNOR', stage: 'I', index: 2 },
  resolution: null,
})

let container: HTMLDivElement
let root: Root | null = null

function mount(): void {
  act(() => {
    root = createRoot(container)
    root.render(
      <PopLayerProvider>
        <FactionPicker />
      </PopLayerProvider>,
    )
  })
}

function seed(view: WirePlayerView, legal: Command[]): void {
  useLiveStore.getState().setProjection(view, idx())
  useLiveStore.getState().setLegal(legal, 1, 'p1')
}

/** `mockPlayerView` with NO seated players: the mock fixture's players carry real `heroArt`, which
 *  `factionPickerModel` would honestly read as "taken" — a fact these tests set explicitly instead. */
const NOBODY_SEATED = { ...mockPlayerView, players: [] }

beforeEach(() => {
  container = document.createElement('div')
  document.body.appendChild(container)
  useLiveStore.getState().clear()
  useGameStore.getState().seed(NOBODY_SEATED, mockCatalog)
  useConsoleStore.setState({ activeSeat: 'p1', mapLive: true })
})

afterEach(() => {
  if (root) {
    const r = root
    act(() => r.unmount())
    root = null
  }
  container.remove()
  useLiveStore.getState().clear()
})

describe('<FactionPicker> — mount safety and the mock-mode gate', () => {
  it('mounts and renders nothing in mock mode on a real CHOOSE_FACTIONS view', () => {
    seed(chooseFactionsView(), [])
    useConsoleStore.setState({ mapLive: false })
    expect(() => mount()).not.toThrow()
    expect(document.querySelector('.faction-picker')).toBeNull()
  })

  it('mounts in live mode before any projection has landed', () => {
    expect(() => mount()).not.toThrow()
    expect(document.querySelector('.faction-picker')).toBeNull()
  })
})

describe('<FactionPicker> — the faction surface', () => {
  it('renders all six factions as a radiogroup, with exactly the one legal faction marked choosable', () => {
    seed(chooseFactionsView(), [cmd({ '@type': 'ChooseFaction', player: 'p1', faction: 'RAYNOR' })])
    mount()

    expect(document.querySelectorAll('.faction-tile')).toHaveLength(6)
    expect(document.querySelectorAll('.faction-tile--choosable')).toHaveLength(1)
    expect(document.querySelector('.faction-picker__status')?.textContent).toBe('Your pick')
  })

  it('the detail pane defaults to the choosable faction and its button names the leader', () => {
    seed(chooseFactionsView(), [
      cmd({ '@type': 'ChooseFaction', player: 'p1', faction: 'TASSADAR' }),
    ])
    mount()

    expect(document.querySelector('.faction-detail__leader')?.textContent).toBe('Tassadar')
    const button = document.querySelector<HTMLButtonElement>('.faction-picker__action')!
    expect(button.textContent).toBe('Play as Tassadar')
    expect(button.disabled).toBe(false)
  })

  it('pointing at another tile only changes the detail pane — it never submits', () => {
    seed(chooseFactionsView(), [
      cmd({ '@type': 'ChooseFaction', player: 'p1', faction: 'TASSADAR' }),
    ])
    mount()

    act(() => {
      document.querySelector<HTMLButtonElement>('.faction-tile[data-faction="OVERMIND"]')!.click()
    })
    expect(document.querySelector('.faction-detail__leader')?.textContent).toBe('The Overmind')
    expect(document.querySelector('.faction-tile--focused')?.getAttribute('data-faction')).toBe(
      'OVERMIND',
    )
    // Not offered to me right now ⇒ the button is inert, and says why.
    const button = document.querySelector<HTMLButtonElement>('.faction-picker__action')!
    expect(button.disabled).toBe(true)
    expect(button.textContent).toBe('Not available right now')
  })

  it('never renders a guessed portrait path — every <img> resolves through the shared slug table', () => {
    seed(chooseFactionsView(), [])
    mount()

    const imgs = [...document.querySelectorAll('.faction-picker img')] as HTMLImageElement[]
    expect(imgs.length).toBeGreaterThan(0)
    for (const img of imgs) {
      expect(img.getAttribute('src')).toMatch(/^\/assets\/portraits\/[a-z]+\.jpg$/)
    }
  })

  it('not my turn: nothing is choosable and the status names no player (decision D1)', () => {
    seed(chooseFactionsView(), [])
    mount()

    expect(document.querySelectorAll('.faction-tile--choosable')).toHaveLength(0)
    expect(document.querySelector('.faction-picker__status')?.textContent).toBe('Waiting')
    expect(document.querySelector('.faction-picker__detail')?.textContent).toMatch(
      /another player/i,
    )
    expect(document.querySelector<HTMLButtonElement>('.faction-picker__action')!.disabled).toBe(
      true,
    )
  })

  it('base game: the detail pane shows the faction sheet forces, not a Leadership deck', () => {
    useGameStore.getState().seed(NOBODY_SEATED, CATALOG_WITH_LEADERSHIP)
    seed(chooseFactionsView(), [cmd({ '@type': 'ChooseFaction', player: 'p1', faction: 'RAYNOR' })])
    mount()

    expect(document.querySelector('.faction-detail__section-title')?.textContent).toBe(
      'Starting forces',
    )
    expect(document.querySelectorAll('.lead-card')).toHaveLength(0)
  })

  it('Brood War: the detail pane previews the pointed-at faction’s three Stage I cards as REAL faces, read-only', () => {
    useGameStore.getState().seed(NOBODY_SEATED, CATALOG_WITH_LEADERSHIP)
    seed(setupView('CHOOSE_FACTIONS', {}, true), [
      cmd({ '@type': 'ChooseFaction', player: 'p1', faction: 'RAYNOR' }),
    ])
    mount()

    expect(document.querySelector('.faction-detail__section-title')?.textContent).toBe(
      'Stage I Leadership cards',
    )
    const cards = document.querySelectorAll('.faction-detail__deck .lead-card')
    expect(cards).toHaveLength(3)
    expect([...cards].map((c) => c.querySelector('.lead-card__name')?.textContent)).toEqual([
      'Covert Operations',
      'Storage Facilities',
      "Raynor's Raiders",
    ])
    // Each is the shared <Card> over the card's own Catalog.cards entry — never a drawn stand-in.
    const faces = [...document.querySelectorAll('.faction-detail__deck .lead-card .hud-card')]
    expect(faces).toHaveLength(3)
    expect(faces.map((f) => f.getAttribute('aria-label'))).toEqual([
      'Covert Operations',
      'Storage Facilities',
      "Raynor's Raiders",
    ])
    expect(document.querySelectorAll('.faction-detail__deck [role="radio"]')).toHaveLength(0)
  })

  it('stays up through ASSEMBLE_EVENT_DECK (which flashes past) and disappears at DRAW_PLANETS', () => {
    seed(chooseFactionsView(), [])
    mount()
    expect(document.querySelector('.faction-picker')).not.toBeNull()

    act(() => seed(setupView('ASSEMBLE_EVENT_DECK'), []))
    expect(document.querySelector('.faction-picker')).not.toBeNull()

    act(() => seed(setupView('DRAW_PLANETS'), []))
    expect(document.querySelector('.faction-picker')).toBeNull()
  })
})

describe('<FactionPicker> — a brand-new game, before the first command is decided', () => {
  it('renders the roster while the frame still reads DETERMINE_FIRST_PLAYER, with the offered faction choosable', () => {
    seed(determineFirstPlayerView(), [
      cmd({ '@type': 'ChooseFaction', player: 'p1', faction: 'RAYNOR' }),
    ])
    mount()

    expect(document.querySelectorAll('.faction-tile')).toHaveLength(6)
    expect(document.querySelectorAll('.faction-tile--choosable')).toHaveLength(1)
  })

  it('is ACTIVE at DETERMINE_FIRST_PLAYER even with nothing on offer, but nothing is choosable', () => {
    seed(determineFirstPlayerView(), [])
    mount()

    expect(document.querySelector('.faction-picker')).not.toBeNull()
    expect(document.querySelectorAll('.faction-tile--choosable')).toHaveLength(0)
    expect(document.querySelector('.faction-picker__status')?.textContent).toBe('Waiting')
  })

  it('stays inactive in mock mode at DETERMINE_FIRST_PLAYER too (the widening is still live-only)', () => {
    seed(determineFirstPlayerView(), [])
    useConsoleStore.setState({ mapLive: false })
    expect(() => mount()).not.toThrow()
    expect(document.querySelector('.faction-picker')).toBeNull()
  })
})

describe('<FactionPicker> — the leadership surface (Brood War, SET-BW-075)', () => {
  beforeEach(() => {
    useGameStore.getState().seed(NOBODY_SEATED, CATALOG_WITH_LEADERSHIP)
  })

  it("an opponent's committed card is face-DOWN in their own faction's Stage I back — the server redacts it, so nothing else would be honest", () => {
    // p2 has taken KERRIGAN (a seated player with real heroArt) and committed; I am still choosing.
    useGameStore.getState().seed(
      {
        ...NOBODY_SEATED,
        players: [
          {
            ...mockPlayerView.players[0]!,
            id: 'p2' as never,
            heroArt: '/assets/heroes/queenofblades.png',
          },
        ],
      },
      CATALOG_WITH_LEADERSHIP,
    )
    seed(leadershipView(['p1']), [CHOOSE_COVERT])
    mount()

    const committedSeat = document.querySelector('.leadership-select__seat--committed')!
    expect(committedSeat.textContent).toContain('p2')
    const back = committedSeat.querySelector<HTMLImageElement>('.hud-cardback img')
    expect(back?.getAttribute('src')).toBe('/assets/cards/leadership/queenofblades/back-1.jpg')
    expect(committedSeat.querySelector('.hud-card')).toBeNull()
  })

  it('switches to my own Stage I deck at full size once the roster opens, marking the offered cards choosable and the mandatory-resolution card console-only', () => {
    seed(leadershipView(), [CHOOSE_COVERT, CHOOSE_RAIDERS])
    mount()

    expect(document.querySelector('.faction-picker--leadership')).not.toBeNull()
    expect(document.querySelectorAll('.faction-tile')).toHaveLength(0)
    const cards = document.querySelectorAll('.leadership-select__cards .lead-card')
    expect(cards).toHaveLength(3)
    expect(
      document.querySelectorAll('.leadership-select__cards .lead-card .hud-card'),
    ).toHaveLength(3)
    expect(document.querySelectorAll('.lead-card--choosable')).toHaveLength(2)
    expect(document.querySelector('.lead-card--consoleOnly .lead-card__hint')?.textContent).toBe(
      HINT_CONSOLE_ONLY,
    )
    expect(document.querySelector('.faction-picker__title')?.textContent).toBe(
      'Choose your Stage I Leadership card',
    )
  })

  it('Commit stays disabled until a choosable card is selected, then names the card', () => {
    seed(leadershipView(), [CHOOSE_COVERT, CHOOSE_RAIDERS])
    mount()

    const button = document.querySelector<HTMLButtonElement>('.faction-picker__action')!
    expect(button.disabled).toBe(true)
    act(() => {
      ;[
        ...document.querySelectorAll<HTMLElement>('.leadership-select__cards .lead-card'),
      ][2]!.click()
    })
    expect(button.disabled).toBe(false)
    expect(button.textContent).toBe("Commit “Raynor's Raiders”")
    expect(document.querySelector('.lead-card--selected .lead-card__name')?.textContent).toBe(
      "Raynor's Raiders",
    )
    expect(document.querySelector('.lead-card--selected')?.getAttribute('aria-checked')).toBe(
      'true',
    )
  })

  it('a console-only card does not become selected when clicked', () => {
    seed(leadershipView(), [CHOOSE_COVERT, CHOOSE_RAIDERS])
    mount()

    act(() => {
      ;[
        ...document.querySelectorAll<HTMLElement>('.leadership-select__cards .lead-card'),
      ][1]!.click()
    })
    expect(document.querySelector('.lead-card--selected')).toBeNull()
    expect(document.querySelector<HTMLButtonElement>('.faction-picker__action')!.disabled).toBe(
      true,
    )
  })

  it('after my commit: my card is marked, no Commit button, and the seat roster shows who is still choosing', () => {
    seed(
      setupView(
        'CHOOSE_STAGE_I_LEADERSHIP_CARDS',
        {
          pendingLeadershipChoice: {
            stage: 'I',
            committed: [{ key: 'p1', value: { faction: 'RAYNOR', stage: 'I', index: 0 } }],
            awaiting: ['p2'],
            deferred: [],
            resolutions: [],
          },
        },
        true,
      ),
      [],
    )
    mount()

    expect(document.querySelector('.lead-card--committed .lead-card__name')?.textContent).toBe(
      'Covert Operations',
    )
    expect(document.querySelector('.faction-picker__action')).toBeNull()
    expect(document.querySelector('.faction-picker__status')?.textContent).toBe('Committed')
    expect(document.querySelectorAll('.leadership-select__seat--committed')).toHaveLength(1)
    // My own committed card shows face-up in my seat chip; the other seat, still choosing, an empty slot.
    expect(
      document
        .querySelector('.leadership-select__seat--committed .hud-card')
        ?.getAttribute('aria-label'),
    ).toBe('Covert Operations')
    expect(document.querySelectorAll('.leadership-select__seat-slot')).toHaveLength(1)
    expect(document.querySelector('.faction-picker__detail')?.textContent).toBe(
      'Committed. Waiting for 1 more player to choose…',
    )
  })
})

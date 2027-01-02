// @vitest-environment jsdom
/**
 * FactionPicker — the render-level test for the unconditionally-mounted Setup picker
 * (`HudOverlay` mounts this and `SetupStaging` the same way, for the same "must observe the step
 * transition" reason).
 *
 * This file only pins the class of fact a pure test structurally cannot see.
 */
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import type { Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { Command, PlayerView as WirePlayerView } from 'sc-console/core'
import { useConsoleStore } from '../../console/consoleStore'
import { useGameStore } from '../../state/gameStore'
import { useUiStore } from '../../state/uiStore'
import { CLICK_TRAVEL_THRESHOLD_PX } from '../../scene/sceneConstants'
import { SELECT_PRESS_MS } from '../common/useLongPressHover'
import { useLiveStore } from '../../live/liveStore'
import { useActionSlotStore } from '../../live/hud/actionSlotStore'
import { PLANET_ID_MAPPING } from '../../live/projection/planetIdMap'
import type { ProjectionIndex } from '../../live/projection/projectView'
import { mockCatalog } from '../../engine/fixtures/catalog'
import { mockPlayerView } from '../../engine/fixtures/playerView'
import type { Catalog, LeadershipCardInfo } from '../../engine/types'
import { cardId } from '../../engine/types'
import { PopLayerProvider } from '../common/PopLayer'
import { FactionPicker } from './FactionPicker'
import { HINT_TOKEN_SPLIT } from './leadershipChoiceModel'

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
  raynorCard(1, 'Storage Facilities', { extraChoice: 'mandatory', gameStartTokens: 3 }),
  raynorCard(2, "Raynor's Raiders", { specialVictoryTrait: true }),
  // Stage II carries no starting roster (`LEAD-BW-060` is Stage I only) — the same shape the real
  // catalog publishes, so the surface is exercised against a truthful Stage II card.
  raynorCard(0, 'The Hyperion', {
    stage: 'II',
    cardId: cardId(2_000_200),
    startingUnits: [],
    startingWorkers: 0,
    startingTransports: 0,
  }),
]

const CATALOG_WITH_LEADERSHIP: Catalog = {
  ...mockCatalog,
  // The faces `<Card>` renders — real public paths, exactly as `projectCatalog` registers them.
  cards: {
    ...mockCatalog.cards,
    ...Object.fromEntries(
      RAYNOR_DECK.map((c) => [
        c.cardId,
        {
          id: c.cardId,
          name: c.name,
          art: `/assets/cards/leadership/jimraynor/${c.stage === 'I' ? 1 : 2}-${c.index}.jpg`,
        },
      ]),
    ),
  },
  leadershipCardBacks: {
    RAYNOR: { I: '/assets/cards/leadership/jimraynor/back-1.jpg' },
    MENGSK: {},
    KERRIGAN: {
      I: '/assets/cards/leadership/queenofblades/back-1.jpg',
      II: '/assets/cards/leadership/queenofblades/back-2.jpg',
    },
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

/** The SAME Brood War game, rounds later: the Stage II/III choice at Regrouping's own
 *  `CHOOSE_LEADERSHIP_CARDS` step (`REGR-BW-107`). There is no `SetupFrame` and no `SetupStep`
 *  anywhere in this view — the roster on the `RegroupingFrame` is the whole signal. */
function regroupingLeadershipView(
  stage: 'II' | 'III',
  awaiting: string[] = ['p1', 'p2'],
  committed: { key: string; value: { faction: string; stage: string; index: number } }[] = [],
): WirePlayerView {
  return {
    player: 'p1',
    state: {
      ruleset: { broodWar: true, variants: [] },
      flow: {
        turnOrder: ['p1', 'p2'],
        stack: [
          {
            '@kind': 'RegroupingFrame',
            step: 'CHOOSE_LEADERSHIP_CARDS',
            owesDiscard: [],
            pendingStrategyChoices: [],
            pendingLeadershipChoice: { stage, committed, awaiting, deferred: [], resolutions: [] },
          },
        ],
      },
      players: [{ key: 'p1', value: { id: 'p1', faction: 'RAYNOR' } }],
    },
  } as unknown as WirePlayerView
}

const CHOOSE_HYPERION = cmd({
  '@type': 'ChooseLeadershipCard',
  player: 'p1',
  card: { faction: 'RAYNOR', stage: 'II', index: 0 },
  resolution: null,
})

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

const barTitle = () => document.querySelector('.picker-bar__title')?.textContent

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
    expect(document.querySelector('.faction-picker__detail')?.textContent).toMatch(/^Your pick/)
  })

  it('the detail pane defaults to the choosable faction and the bar asks to confirm it', () => {
    seed(chooseFactionsView(), [
      cmd({ '@type': 'ChooseFaction', player: 'p1', faction: 'TASSADAR' }),
    ])
    mount()

    expect(document.querySelector('.faction-detail__leader')?.textContent).toBe('Tassadar')
    const button = document.querySelector<HTMLButtonElement>('.faction-picker__action')!
    expect(barTitle()).toBe('Play as Tassadar?')
    expect(button.textContent).toBe('Confirm')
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
    expect(barTitle()).toBe("The Overmind isn't available")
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
    expect(barTitle()).toBe('Wait for your turn')
    expect(document.querySelector('.faction-picker__detail')?.textContent).toMatch(
      /another player/i,
    )
    expect(document.querySelector<HTMLButtonElement>('.faction-picker__action')!.disabled).toBe(
      true,
    )
  })

  it('in a team game: says who my ally is, and which faction they took', () => {
    const [me, mate] = mockPlayerView.players
    const team = { mate: 'Anna', withViewer: true, points: 0, goal: 30 }
    useGameStore.getState().seed(
      {
        ...mockPlayerView,
        players: [
          { ...me!, heroArt: '', team },
          { ...mate!, name: 'Anna', team },
        ],
      },
      mockCatalog,
    )
    seed(chooseFactionsView(), [])
    mount()

    expect(document.querySelector('.faction-picker__detail')?.textContent).toContain(
      'Your ally is Anna.',
    )
    const taken = [...document.querySelectorAll('.faction-tile--taken')]
    expect(taken).toHaveLength(1)
    expect(taken[0]!.textContent).toContain('Your ally')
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
    expect(barTitle()).toBe('Wait for your turn')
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

  it('switches to my own Stage I deck at full size once the roster opens, marking the offered cards choosable and the mandatory-resolution card composable', () => {
    seed(leadershipView(), [CHOOSE_COVERT, CHOOSE_RAIDERS])
    mount()

    expect(document.querySelector('.faction-picker--leadership')).not.toBeNull()
    expect(document.querySelectorAll('.faction-tile')).toHaveLength(0)
    const cards = document.querySelectorAll('.leadership-select__cards .lead-card')
    expect(cards).toHaveLength(3)
    expect(
      document.querySelectorAll('.leadership-select__cards .lead-card .hud-card'),
    ).toHaveLength(3)
    expect(document.querySelectorAll('.lead-card--choosable')).toHaveLength(3)
    expect(document.querySelector('.faction-picker__title')?.textContent).toBe(
      'Choose your Stage I Leadership card',
    )
  })

  it('shows only the OPEN stage\u2019s cards \u2014 the Stage II card in the same deck is not on the Stage I surface', () => {
    seed(leadershipView(), [CHOOSE_COVERT, CHOOSE_RAIDERS])
    mount()

    const names = [...document.querySelectorAll('.leadership-select__cards .lead-card__name')].map(
      (n) => n.textContent,
    )
    expect(names).toEqual(['Covert Operations', 'Storage Facilities', "Raynor's Raiders"])
  })

  it('the button stays disabled until a card is picked, and the bar names the card', () => {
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
    expect(barTitle()).toBe("Choose Raynor's Raiders?")
    expect(document.querySelector('.lead-card--selected .lead-card__name')?.textContent).toBe(
      "Raynor's Raiders",
    )
    expect(document.querySelector('.lead-card--selected')?.getAttribute('aria-checked')).toBe(
      'true',
    )
  })

  it('the mandatory-resolution card becomes selected when clicked and opens its token editor', () => {
    seed(leadershipView(), [CHOOSE_COVERT, CHOOSE_RAIDERS])
    mount()

    act(() => {
      ;[
        ...document.querySelectorAll<HTMLElement>('.leadership-select__cards .lead-card'),
      ][1]!.click()
    })
    expect(document.querySelector('.lead-card--selected .lead-card__name')?.textContent).toBe(
      'Storage Facilities',
    )
    // Beside Commit, not under the card: the card row clips (ui-browser #133).
    expect(document.querySelector('.leadership-select__composer .token-split')).not.toBeNull()
    expect(document.querySelector('.leadership-select__cards .token-split')).toBeNull()
    expect(document.querySelector('.picker-bar__detail')?.textContent).toBe(HINT_TOKEN_SPLIT)
    expect(document.querySelector<HTMLButtonElement>('.faction-picker__action')!.disabled).toBe(
      false,
    )
  })

  it('a Larger Galaxy: the Special Victory card names the rule instead of "Not offered"', () => {
    const view = leadershipView()
    seed(
      {
        ...view,
        state: { ...view.state, ruleset: { broodWar: true, variants: ['LARGER_GALAXY'] } },
      } as unknown as WirePlayerView,
      [CHOOSE_COVERT],
    )
    mount()

    const unavailable = document.querySelector('.lead-card--unavailable')!
    expect(unavailable.querySelector('.lead-card__name')?.textContent).toBe("Raynor's Raiders")
    expect(unavailable.querySelector('.lead-card__badge')?.textContent).toBe(
      'No Special Victory in a Larger Galaxy',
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
    expect(barTitle()).toBe('You chose Covert Operations')
    expect(document.querySelectorAll('.leadership-select__seat--committed')).toHaveLength(1)
    // My own committed card shows face-up in my seat chip; the other seat, still choosing, an empty slot.
    expect(
      document
        .querySelector('.leadership-select__seat--committed .hud-card')
        ?.getAttribute('aria-label'),
    ).toBe('Covert Operations')
    expect(document.querySelectorAll('.leadership-select__seat-slot')).toHaveLength(1)
    expect(document.querySelector('.picker-bar__detail')?.textContent).toBe('Waiting for 1 player.')
  })
})

/**
 * *"the area where the Leadership cards are placed for preview is not scrollable … Additionally,
 * on mobile the hold for prominent preview of a leadership card 1. is not in a fixed place for
 * ALL leadership cards 2. you have to hold for the leadership card to stay in the prominent
 * preview — instead it should stay after hold and release but clicking anywhere again should
 * close it"*.
 */
describe('<FactionPicker> — the Stage I preview row on a touchscreen', () => {
  const previewCards = () => [
    ...document.querySelectorAll<HTMLElement>('.faction-detail__deck .lead-card'),
  ]
  const enlarged = () => document.querySelector<HTMLElement>('.hud-card-enlarged')

  function dispatchPointer(
    el: Element,
    name: string,
    opts: { type?: string; id?: number; x?: number; y?: number } = {},
  ): void {
    const { type = 'touch', id = 1, x = 10, y = 10 } = opts
    act(() => {
      el.dispatchEvent(
        new PointerEvent(name, {
          bubbles: true,
          cancelable: true,
          pointerId: id,
          pointerType: type,
          clientX: x,
          clientY: y,
        }),
      )
    })
  }

  const advance = (ms: number) => act(() => void vi.advanceTimersByTime(ms))

  /** Hold `el` past the open threshold and lift the finger — the whole reported gesture. */
  function holdAndRelease(el: Element): void {
    dispatchPointer(el, 'pointerdown')
    advance(SELECT_PRESS_MS)
    dispatchPointer(el, 'pointerup')
  }

  beforeEach(() => {
    vi.useFakeTimers()
    useUiStore.getState().setSelectedCardId(null)
    useGameStore.getState().seed(NOBODY_SEATED, CATALOG_WITH_LEADERSHIP)
    seed(setupView('CHOOSE_FACTIONS', {}, true), [
      cmd({ '@type': 'ChooseFaction', player: 'p1', faction: 'RAYNOR' }),
    ])
    mount()
  })

  afterEach(() => {
    useUiStore.getState().setSelectedCardId(null)
    vi.useRealTimers()
  })

  it('the preview row sits inside the detail pane — the ancestor its `touch-action: pan-y` delegates to', () => {
    const row = document.querySelector('.faction-detail__deck')!
    expect(row.closest('.faction-detail')).not.toBeNull()
  })

  it('a hold opens the prominent display, and it survives the release', () => {
    const card = previewCards()[0]!
    expect(enlarged()).toBeNull()

    dispatchPointer(card, 'pointerdown')
    advance(SELECT_PRESS_MS)
    expect(enlarged()).not.toBeNull()

    // The whole point of the report: lifting the finger must not take the card away with it. The
    // built-in hover substitute's own 100ms collapse is advanced past deliberately.
    dispatchPointer(card, 'pointerup')
    advance(1000)
    expect(enlarged()).not.toBeNull()
  })

  it('a tap anywhere closes it — including a tap back on the very card that opened it', () => {
    const card = previewCards()[0]!
    holdAndRelease(card)
    expect(enlarged()).not.toBeNull()

    dispatchPointer(document.body, 'pointerdown')
    expect(enlarged()).toBeNull()

    holdAndRelease(card)
    expect(enlarged()).not.toBeNull()
    dispatchPointer(card, 'pointerdown')
    expect(enlarged()).toBeNull()
  })

  it('every card in the row opens into the SAME fixed rect (`enlargeAnchor="prompt"`)', () => {
    const rects = previewCards().map((card) => {
      holdAndRelease(card)
      const box = enlarged()!
      expect(box.className).toContain('hud-card-enlarged--prompt')
      const rect = { left: box.style.left, top: box.style.top, width: box.style.width }
      dispatchPointer(document.body, 'pointerdown')
      return rect
    })

    expect(rects).toHaveLength(3)
    expect(rects[1]).toEqual(rects[0])
    expect(rects[2]).toEqual(rects[0])
    // A rect that came out empty would make the equality above vacuous.
    expect(rects[0]!.width).toMatch(/^\d/)
  })

  it('a swipe is not a hold — travel past the click/drag threshold opens nothing, so the row still scrolls', () => {
    const card = previewCards()[0]!
    dispatchPointer(card, 'pointerdown', { x: 10, y: 10 })
    dispatchPointer(card, 'pointermove', { x: 10, y: 10 + CLICK_TRAVEL_THRESHOLD_PX + 1 })
    advance(SELECT_PRESS_MS * 2)
    expect(enlarged()).toBeNull()
  })

  it('a mouse press opens nothing — the hold is the touch substitute, and desktop hover is untouched', () => {
    const card = previewCards()[0]!
    dispatchPointer(card, 'pointerdown', { type: 'mouse' })
    advance(SELECT_PRESS_MS * 2)
    expect(useUiStore.getState().selectedCardId).toBeNull()
  })
})

/** Issues #67/#68 — the Stage II/III choice. */
describe('<FactionPicker> \u2014 the Stage II/III choice at Regrouping (REGR-BW-107)', () => {
  beforeEach(() => {
    useGameStore.getState().seed(NOBODY_SEATED, CATALOG_WITH_LEADERSHIP)
  })

  it('opens the LEADERSHIP surface, not the faction one, off a RegroupingFrame roster', () => {
    seed(regroupingLeadershipView('II'), [CHOOSE_HYPERION])
    mount()

    expect(document.querySelector('.faction-picker--leadership')).not.toBeNull()
    expect(document.querySelectorAll('.faction-tile')).toHaveLength(0)
    expect(document.querySelector('.faction-picker')?.getAttribute('aria-label')).toBe(
      'Choose your Stage II Leadership card',
    )
  })

  it("shows the open stage's OWN cards and names the stage \u2014 never Stage I's", () => {
    seed(regroupingLeadershipView('II'), [CHOOSE_HYPERION])
    mount()

    const names = [...document.querySelectorAll('.leadership-select__cards .lead-card__name')].map(
      (n) => n.textContent,
    )
    expect(names).toEqual(['The Hyperion'])
    expect(document.querySelector('.faction-picker__title')?.textContent).toBe(
      'Choose your Stage II Leadership card',
    )
    expect(document.querySelector('.leadership-select__cards')?.getAttribute('aria-label')).toBe(
      'Stage II Leadership cards',
    )
  })

  it('the eyebrow says Regrouping, not Setup \u2014 this choice happens rounds into the game', () => {
    seed(regroupingLeadershipView('II'), [CHOOSE_HYPERION])
    mount()

    expect(document.querySelector('.faction-picker__eyebrow')?.textContent).toContain('Regrouping')
    expect(document.querySelector('.faction-picker__eyebrow')?.textContent).not.toContain('Setup')
  })

  it('the offered card is choosable and the bar names it \u2014 the way out of the stuck game', () => {
    seed(regroupingLeadershipView('II'), [CHOOSE_HYPERION])
    mount()

    const button = document.querySelector<HTMLButtonElement>('.faction-picker__action')!
    expect(button.disabled).toBe(true)
    act(() => {
      document.querySelector<HTMLElement>('.leadership-select__cards .lead-card')!.click()
    })
    expect(barTitle()).toBe('Choose The Hyperion?')
  })

  it("an opponent's committed Stage II card shows their faction's STAGE II back", () => {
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
    seed(regroupingLeadershipView('II', ['p1']), [CHOOSE_HYPERION])
    mount()

    const back = document.querySelector<HTMLImageElement>(
      '.leadership-select__seat--committed .hud-cardback img',
    )
    expect(back?.getAttribute('src')).toBe('/assets/cards/leadership/queenofblades/back-2.jpg')
  })
})

/** There is no button for it: the second click on a card, or a hold, opens it. */
describe('<FactionPicker> reading a card on the choice screen', () => {
  const cards = () => [
    ...document.querySelectorAll<HTMLElement>('.leadership-select__cards .lead-card'),
  ]
  const enlarged = () => document.querySelector<HTMLElement>('.hud-card-enlarged')
  const click = (el: Element) =>
    act(() => void el.dispatchEvent(new MouseEvent('click', { bubbles: true })))
  const pointer = (el: Element, name: string) =>
    act(
      () =>
        void el.dispatchEvent(
          new PointerEvent(name, { bubbles: true, pointerId: 1, pointerType: 'touch' }),
        ),
    )
  const selectedName = () =>
    document.querySelector('.lead-card--selected .lead-card__name')?.textContent

  beforeEach(() => {
    vi.useFakeTimers()
    useGameStore.getState().seed(NOBODY_SEATED, CATALOG_WITH_LEADERSHIP)
    seed(leadershipView(), [CHOOSE_COVERT, CHOOSE_RAIDERS])
    mount()
  })
  afterEach(() => void vi.useRealTimers())

  it('has no button on the cards', () => {
    expect(document.querySelectorAll('.lead-card button')).toHaveLength(0)
  })

  it('selects on the first click, opens on the second and closes on the third', () => {
    click(cards()[0]!)
    expect(selectedName()).toBe('Covert Operations')
    expect(enlarged()).toBeNull()
    click(cards()[0]!)
    expect(enlarged()).not.toBeNull()
    click(cards()[0]!)
    expect(enlarged()).toBeNull()
    expect(selectedName()).toBe('Covert Operations')
  })

  it.each([
    ['the open card', () => enlarged()!],
    ['anywhere else', () => document.body],
  ])('closes on a click on %s', (_, target) => {
    click(cards()[0]!)
    click(cards()[0]!)
    click(target())
    expect(enlarged()).toBeNull()
  })

  it('closes and selects when another card is clicked', () => {
    click(cards()[0]!)
    click(cards()[0]!)
    click(cards()[2]!)
    expect(enlarged()).toBeNull()
    expect(selectedName()).toBe("Raynor's Raiders")
  })

  it('opens on a hold without selecting, and stays open when the finger lifts', () => {
    pointer(cards()[0]!, 'pointerdown')
    act(() => void vi.advanceTimersByTime(SELECT_PRESS_MS))
    pointer(cards()[0]!, 'pointerup')
    click(cards()[0]!)
    expect(enlarged()).not.toBeNull()
    expect(selectedName()).toBeUndefined()

    pointer(cards()[0]!, 'pointerdown')
    pointer(cards()[0]!, 'pointerup')
    click(enlarged()!)
    expect(enlarged()).toBeNull()
  })

  it('selects and opens with the keyboard', () => {
    const press = () =>
      act(
        () =>
          void cards()[0]!
            .querySelector('.hud-card')!
            .dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true })),
      )
    press()
    expect(selectedName()).toBe('Covert Operations')
    press()
    expect(enlarged()).not.toBeNull()
    act(() => void document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' })))
    expect(enlarged()).toBeNull()
  })
})

describe('<FactionPicker> \u2014 looking at the map before choosing a Leadership card', () => {
  let strip: HTMLDivElement
  const picker = () => document.querySelector<HTMLElement>('.faction-picker')!
  const mapButton = () => document.querySelector<HTMLButtonElement>('.picker-bar__secondary')
  const cardsButton = () => strip.querySelector('button')
  const press = (el: HTMLElement | null) => act(() => el!.click())

  beforeEach(() => {
    strip = document.body.appendChild(document.createElement('div'))
    useActionSlotStore.setState({ slot: strip })
    useGameStore.getState().seed(NOBODY_SEATED, CATALOG_WITH_LEADERSHIP)
  })

  afterEach(() => {
    act(() => useActionSlotStore.setState({ slot: null }))
    strip.remove()
  })

  it('puts the cards aside, and brings them back with the same card picked', () => {
    seed(regroupingLeadershipView('II'), [CHOOSE_HYPERION])
    mount()
    press(document.querySelector<HTMLElement>('.leadership-select__cards .lead-card'))

    press(mapButton())
    expect(picker().hidden).toBe(true)
    expect(strip.textContent).toBe('Choose a Leadership cardCards')

    press(cardsButton())
    expect(picker().hidden).toBe(false)
    expect(cardsButton()).toBeNull()
    expect(barTitle()).toBe('Choose The Hyperion?')
  })

  it('also works while waiting for the others', () => {
    seed(
      regroupingLeadershipView(
        'II',
        ['p2'],
        [{ key: 'p1', value: { faction: 'RAYNOR', stage: 'II', index: 0 } }],
      ),
      [],
    )
    mount()

    press(mapButton())
    expect(picker().hidden).toBe(true)
    expect(strip.textContent).toBe('Waiting for 1 player.Cards')
  })

  it('starts the next choice at its cards', () => {
    seed(regroupingLeadershipView('II'), [CHOOSE_HYPERION])
    mount()
    press(mapButton())

    act(() => seed(setupView('SPLIT_DECKS', {}, true), []))
    expect(cardsButton()).toBeNull()
    act(() => seed(regroupingLeadershipView('III'), []))
    expect(picker().hidden).toBe(false)
  })

  it('never hides the cards without a way back', () => {
    seed(regroupingLeadershipView('II'), [CHOOSE_HYPERION])
    mount()
    press(mapButton())

    act(() => useActionSlotStore.setState({ slot: null }))
    expect(picker().hidden).toBe(false)
  })

  it('works the same for the Event cards of Desperate Alliance', () => {
    const view = setupView('CHOOSE_SCENARIO_EVENT_CARDS', {}, true)
    Object.assign(view.state, { eventCards: [] })
    seed(view, [
      cmd({ '@type': 'ChooseScenarioEventCards', player: 'p1', cards: [1] }),
      cmd({ '@type': 'ChooseScenarioEventCards', player: 'p1', cards: [2] }),
    ])
    mount()
    // Focus from the press would open the large card over this one, and the tap would miss it.
    const down = new MouseEvent('mousedown', { bubbles: true, cancelable: true })
    document.querySelector('.event-select__card')!.dispatchEvent(down)
    expect(down.defaultPrevented).toBe(true)
    press(document.querySelector<HTMLElement>('.event-select__card'))
    expect(barTitle()).toBe('Take these cards?')

    press(mapButton())
    expect(picker().hidden).toBe(true)
    expect(strip.textContent).toBe('Choose Event cardsCards')

    press(cardsButton())
    expect(picker().hidden).toBe(false)
    expect(barTitle()).toBe('Take these cards?')
  })

  it('has no map to offer before the planets are drawn', () => {
    useGameStore.getState().seed({ ...NOBODY_SEATED, planets: [] }, CATALOG_WITH_LEADERSHIP)
    seed(leadershipView(), [CHOOSE_COVERT])
    mount()

    expect(document.querySelector('.faction-picker__action')).not.toBeNull()
    expect(mapButton()).toBeNull()
  })
})

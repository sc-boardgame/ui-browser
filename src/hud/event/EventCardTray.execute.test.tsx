// @vitest-environment jsdom
/** The event-card GESTURE regression suite. */
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import type { Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type {
  Command,
  EventCardDefJson,
  PlayerView as WirePlayerView,
  SubmitResult,
} from 'sc-console/core'
import { useConsoleStore } from '../../console/consoleStore'
import { useGameStore } from '../../state/gameStore'
import { cardId } from '../../engine/types'
import { useLiveStore } from '../../live/liveStore'
import { setLiveSession } from '../../live/sessionRegistry'
import { uiEventCardId } from '../../live/projection/projectCatalog'
import { useEventCardPlayStore } from '../../live/hud/eventCardPlayStore'
import { CommandsArea } from '../../live/hud/CommandsArea'
import { PopLayerProvider } from '../common/PopLayer'
import { EventCardTray } from './EventCardTray'

const cmd = (o: Record<string, unknown>): Command => o as unknown as Command

/** Stalling Tactic — bucket A, the simplest possible "one button, submit it verbatim" case. */
const STALLING_TACTIC = 30
const UI_ID = cardId(uiEventCardId(STALLING_TACTIC))

const DEF = {
  id: STALLING_TACTIC,
  printedName: 'Stalling Tactic',
  kind: 'NORMAL',
  stage: 'I',
  keepInPlayArea: false,
  cardText: '',
  abilities: [],
  strategy: false,
  effects: [{ kind: 'GrantsConquestPointAndReshufflesIntoDeck', amount: 1 }],
} as unknown as EventCardDefJson

function regroupingWireView(): WirePlayerView {
  return {
    player: 'p1',
    state: {
      flow: {
        stack: [
          {
            '@kind': 'RegroupingFrame',
            step: 'PLAY_EVENT_CARDS',
            owesDiscard: [],
            pendingStrategyChoices: [],
          },
        ],
      },
      players: [],
      routes: [],
      eventCards: [],
    },
  } as unknown as WirePlayerView
}

function catalogWithEventCard() {
  return {
    units: {},
    cards: { [UI_ID]: { id: UI_ID, name: 'Stalling Tactic' } },
    cardBackArt: '',
    planetsMeta: {},
    resourceHeaders: { crystal: '', gas: '' },
    buildTracks: { terran: [], protoss: [], zerg: [] },
    raceBuildCosts: {},
    buildings: {},
    modules: {},
  } as unknown as ReturnType<typeof useGameStore.getState>['catalog']
}

let container: HTMLDivElement
let root: Root
let submit: ReturnType<typeof vi.fn>

beforeEach(() => {
  useConsoleStore.setState({
    activeSeat: 'p1',
    mapLive: true,
    pendingConfirm: null,
    open: false,
    notices: [],
  })
  useLiveStore.getState().clear()
  useEventCardPlayStore.setState({ selectedCardId: null, trayHidden: false })
  useGameStore.setState({ catalog: catalogWithEventCard() })
  submit = vi.fn(async (_c: unknown) => ({ ok: true, events: [] }) as unknown as SubmitResult)
  setLiveSession({
    submit,
    catalog: {
      eventCardDef: (id: number) => (id === STALLING_TACTIC ? DEF : undefined),
      eventCardName: () => 'Stalling Tactic',
      planetName: (id: string) => id,
      resourceDef: () => undefined,
      buildingDef: () => undefined,
    },
  } as never)
  container = document.createElement('div')
  document.body.appendChild(container)
})

afterEach(() => {
  act(() => root.unmount())
  container.remove()
  useLiveStore.getState().clear()
  setLiveSession(null)
})

/** Live at Regrouping Step 8, one card in hand, one `PlayEventCard` offered, the card selected. */
function seedSelected(): Command {
  const offered = cmd({
    '@type': 'PlayEventCard',
    player: 'p1',
    cards: [STALLING_TACTIC],
    resolutions: [],
  })
  useLiveStore.getState().setProjection(regroupingWireView(), {} as never)
  useLiveStore.getState().setLegal([offered], 1, 'p1')
  useGameStore.setState((s) => ({ localPlayer: { ...s.localPlayer, eventCardsInHand: [UI_ID] } }))
  useEventCardPlayStore.setState({ selectedCardId: UI_ID })
  return offered
}

function mount() {
  act(() => {
    root = createRoot(container)
    root.render(
      <PopLayerProvider>
        <EventCardTray />
        <CommandsArea />
      </PopLayerProvider>,
    )
  })
}

/** A real press: `pointerdown` (what the tray's click-away listens for) and then `click`. */
function playButton() {
  return container.querySelector<HTMLButtonElement>('.live-commands__row--primary')
}

function press(el: HTMLElement) {
  act(() => {
    el.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true }))
  })
  act(() => {
    el.click()
  })
}

describe('executing an event card is a real pointer gesture, not just a click handler', () => {
  it('a pointerdown+click on the option button SUBMITS the offered command', () => {
    const offered = seedSelected()
    mount()

    const button = playButton()
    expect(button).not.toBeNull()
    press(button!)

    expect(submit).toHaveBeenCalledTimes(1)
    // `toBe`, not `toEqual` — the element the server offered, carried by reference.
    expect(submit.mock.calls[0]![0]).toBe(offered)
  })

  it('the press does NOT clear the tray selection, so the button survives its own pointerdown', () => {
    seedSelected()
    mount()

    const button = playButton()!
    act(() => {
      button.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true }))
    })

    // Both halves of the defect, asserted separately so a regression names itself:
    expect(useEventCardPlayStore.getState().selectedCardId).toBe(UI_ID)
    expect(container.contains(button)).toBe(true)
  })

  it('a pointerdown outside every event-card surface does NOT clear the selection any more', () => {
    // This row asserted the opposite, and its own comment — *"the click-away is narrowed, not
    // removed: pressing the bare map/background still deselects"* — names exactly the behaviour
    // that turned out to be the defect.
    seedSelected()
    mount()

    const outside = document.createElement('div')
    document.body.appendChild(outside)
    act(() => {
      outside.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true }))
    })
    expect(useEventCardPlayStore.getState().selectedCardId).not.toBeNull()
    outside.remove()
  })

  it('a whole press-and-release out on the map leaves the selection intact', () => {
    // The gesture the report is actually about, end to end rather than one synthetic `pointerdown`:
    // press, move, release somewhere that is not an event-card surface. This is also the shape of
    // dragging a granted transport from the staging area onto a route.
    seedSelected()
    mount()

    const outside = document.createElement('div')
    document.body.appendChild(outside)
    act(() => {
      outside.dispatchEvent(
        new PointerEvent('pointerdown', { bubbles: true, clientX: 400, clientY: 300 }),
      )
      window.dispatchEvent(
        new PointerEvent('pointermove', { bubbles: true, clientX: 420, clientY: 320 }),
      )
      outside.dispatchEvent(
        new PointerEvent('pointerup', { bubbles: true, clientX: 420, clientY: 320 }),
      )
      outside.dispatchEvent(new MouseEvent('click', { bubbles: true }))
    })
    expect(useEventCardPlayStore.getState().selectedCardId).not.toBeNull()
    outside.remove()
  })
})

describe('the button that moves the cards out of the way of the map', () => {
  function mapToggle() {
    return container.querySelector<HTMLButtonElement>('.live-commands__map-toggle')
  }

  beforeEach(() => {
    useLiveStore.getState().setProjection(regroupingWireView(), {} as never)
    useLiveStore.getState().setLegal([], 1, 'p1')
    useGameStore.setState((s) => ({ localPlayer: { ...s.localPlayer, eventCardsInHand: [UI_ID] } }))
  })

  it('hides the cards, stays where it was, and brings them back', () => {
    mount()
    expect(mapToggle()!.textContent).toBe('Look at the map')
    press(mapToggle()!)
    expect(container.querySelector('.event-card-tray__card')).toBeNull()
    expect(mapToggle()!.textContent).toBe('Show cards')
    expect(mapToggle()!.getAttribute('aria-expanded')).toBe('false')
    press(mapToggle()!)
    expect(container.querySelector('.event-card-tray__card')).not.toBeNull()
  })

  it('makes room for the card’s own buttons once a card is chosen', () => {
    mount()
    act(() => useEventCardPlayStore.getState().select(UI_ID))
    expect(mapToggle()).toBeNull()
    expect(container.querySelector('.event-card-tray__card--selected')).not.toBeNull()
  })
})

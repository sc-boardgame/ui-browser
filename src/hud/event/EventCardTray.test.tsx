// @vitest-environment jsdom
/**
 * <EventCardTray> — the M2 tray shell (iteration 11, doc `.../iteration11/04-milestones.md` §2
 * M2). The R5/R6 lifetime decision is pinned as PURE logic in `../../live/hud/eventCardTrayVisibility.test.ts`;
 * this file only checks that the component wires that logic (and `eventCardPlayStore`) to the DOM
 * correctly, plus the mount-safety regression class this repo has shipped before
 * (`hud/setup/SetupStaging.test.tsx`'s own header: a `?? []`-style selector minting a fresh array
 * every `getSnapshot` while a field is absent causes "Maximum update depth exceeded" the moment a
 * component reading it is mounted unconditionally — which `<EventCardTray>` now is, by
 * `HudOverlay.tsx`).
 *
 * Uses `react-dom/client` + `react`'s own `act` directly (no testing-library — not a repo
 * dependency), mirroring `RetreatPicker.test.tsx`/`CommandsArea.test.tsx`/`SetupStaging.test.tsx`.
 */
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import type { Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import type { PlayerView as WirePlayerView } from 'sc-console/core'
import { useConsoleStore } from '../../console/consoleStore'
import { useGameStore } from '../../state/gameStore'
import { useUiStore } from '../../state/uiStore'
import { useLiveStore } from '../../live/liveStore'
import { useEventCardPlayStore } from '../../live/hud/eventCardPlayStore'
import { PopLayerProvider } from '../common/PopLayer'
import { EventCardTray } from './EventCardTray'
import type { CardId } from '../../engine/types'
import { cardId } from '../../engine/types'

const CARD_IDS = [501, 502, 503, 504].map(cardId)

function catalogWithEventCards() {
  return {
    units: {},
    cards: Object.fromEntries(
      CARD_IDS.map((id) => [id, { id, name: `Event Card ${id}` }]),
    ),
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

function regroupingWireView(): WirePlayerView {
  return {
    player: 'p1',
    state: {
      flow: {
        stack: [{ '@kind': 'RegroupingFrame', step: 'PLAY_EVENT_CARDS', owesDiscard: [], pendingStrategyChoices: [] }],
      },
      players: [],
      routes: [],
    },
  } as unknown as WirePlayerView
}

function otherStepWireView(): WirePlayerView {
  return {
    player: 'p1',
    state: {
      flow: {
        stack: [{ '@kind': 'RegroupingFrame', step: 'RETRIEVE_WORKERS', owesDiscard: [], pendingStrategyChoices: [] }],
      },
      players: [],
      routes: [],
    },
  } as unknown as WirePlayerView
}

function setLocalEventCards(cards: CardId[]) {
  useGameStore.setState((s) => ({ localPlayer: { ...s.localPlayer, eventCardsInHand: cards } }))
}

function goLive() {
  useConsoleStore.setState({ activeSeat: 'p1', mapLive: true })
}

let container: HTMLDivElement
let root: Root

beforeEach(() => {
  useConsoleStore.setState({ activeSeat: null, mapLive: true })
  useLiveStore.getState().clear()
  useGameStore.setState({ catalog: catalogWithEventCards() })
  useEventCardPlayStore.setState({ selectedCardId: null, trayHidden: false })
  useUiStore.getState().setSelectedCardId(null)
  container = document.createElement('div')
  document.body.appendChild(container)
})

afterEach(() => {
  act(() => {
    root.unmount()
  })
  container.remove()
  useLiveStore.getState().clear()
})

function mount() {
  act(() => {
    root = createRoot(container)
    root.render(
      <PopLayerProvider>
        <EventCardTray />
      </PopLayerProvider>,
    )
  })
}

function row() {
  return container.querySelector('.event-card-tray')
}
function toggle() {
  return container.querySelector<HTMLButtonElement>('.event-card-tray__toggle')
}
function cardEls() {
  return container.querySelectorAll('.event-card-tray__card')
}

describe('<EventCardTray> — mount safety (mock mode / pre-projection, the shipped render-loop regression class)', () => {
  it('mock mode: mounts and renders nothing, without an unstable store snapshot', () => {
    useConsoleStore.setState({ mapLive: false })
    expect(() => mount()).not.toThrow()
    expect(row()).toBeNull()
  })

  it('live mode before any projection has landed: mounts and renders nothing (gameStore.localPlayer has no eventCardsInHand field yet)', () => {
    goLive()
    expect(() => mount()).not.toThrow()
    expect(row()).toBeNull()
  })
})

describe('<EventCardTray> — R1/R2/R3/R5/R6: absent outside PLAY_EVENT_CARDS', () => {
  it('is absent — verified explicitly, not assumed — when live but no RegroupingFrame is open at all', () => {
    goLive()
    setLocalEventCards(CARD_IDS)
    mount()
    expect(row()).toBeNull()
  })

  it('is absent at a DIFFERENT RegroupingFrame step (RETRIEVE_WORKERS)', () => {
    goLive()
    useLiveStore.getState().setProjection(otherStepWireView(), {} as never)
    setLocalEventCards(CARD_IDS)
    mount()
    expect(row()).toBeNull()
  })

  it('renders at RegroupingFrame/PLAY_EVENT_CARDS: a row (>= 4 cards) with the toggle', () => {
    goLive()
    useLiveStore.getState().setProjection(regroupingWireView(), {} as never)
    setLocalEventCards(CARD_IDS)
    mount()
    expect(row()).not.toBeNull()
    expect(toggle()).not.toBeNull()
    expect(cardEls().length).toBe(CARD_IDS.length)
    expect(CARD_IDS.length).toBeGreaterThanOrEqual(4)
  })
})

describe('<EventCardTray> — R3: click selects and enlarges; click again deselects; click away deselects', () => {
  beforeEach(() => {
    goLive()
    useLiveStore.getState().setProjection(regroupingWireView(), {} as never)
    setLocalEventCards(CARD_IDS)
  })

  it('clicking a card selects it (enlarges via forceEnlarged) — the portal overlay appears', () => {
    mount()
    act(() => {
      cardEls()[0]?.dispatchEvent(new MouseEvent('click', { bubbles: true }))
    })
    expect(useEventCardPlayStore.getState().selectedCardId).toBe(CARD_IDS[0])
    expect(document.querySelector('.hud-card-enlarged')).not.toBeNull()
  })

  it('clicking the SAME card again deselects it', () => {
    mount()
    act(() => {
      cardEls()[0]?.dispatchEvent(new MouseEvent('click', { bubbles: true }))
    })
    expect(useEventCardPlayStore.getState().selectedCardId).toBe(CARD_IDS[0])
    act(() => {
      cardEls()[0]?.dispatchEvent(new MouseEvent('click', { bubbles: true }))
    })
    expect(useEventCardPlayStore.getState().selectedCardId).toBeNull()
  })

  it('clicking a DIFFERENT card switches the selection', () => {
    mount()
    act(() => {
      cardEls()[0]?.dispatchEvent(new MouseEvent('click', { bubbles: true }))
    })
    act(() => {
      cardEls()[1]?.dispatchEvent(new MouseEvent('click', { bubbles: true }))
    })
    expect(useEventCardPlayStore.getState().selectedCardId).toBe(CARD_IDS[1])
  })

  it('clicking away (outside the tray and outside the enlarged portal) deselects', () => {
    mount()
    act(() => {
      cardEls()[0]?.dispatchEvent(new MouseEvent('click', { bubbles: true }))
    })
    expect(useEventCardPlayStore.getState().selectedCardId).not.toBeNull()
    act(() => {
      document.body.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true }))
    })
    expect(useEventCardPlayStore.getState().selectedCardId).toBeNull()
  })
})

describe('<EventCardTray> — the tray\'s selection is independent of uiStore.selectedCardId (its own named test)', () => {
  beforeEach(() => {
    goLive()
    useLiveStore.getState().setProjection(regroupingWireView(), {} as never)
    setLocalEventCards(CARD_IDS)
  })

  it('selecting a tray card does NOT write uiStore.selectedCardId', () => {
    useUiStore.getState().setSelectedCardId(null)
    mount()
    act(() => {
      cardEls()[0]?.dispatchEvent(new MouseEvent('click', { bubbles: true }))
    })
    expect(useEventCardPlayStore.getState().selectedCardId).toBe(CARD_IDS[0])
    expect(useUiStore.getState().selectedCardId).toBeNull()
  })

  it('a pre-existing uiStore.selectedCardId (e.g. from the combat hand) is left untouched by the tray, and does not itself select a tray card', () => {
    useUiStore.getState().setSelectedCardId(cardId(9))
    mount()
    expect(useEventCardPlayStore.getState().selectedCardId).toBeNull()
    act(() => {
      cardEls()[0]?.dispatchEvent(new MouseEvent('click', { bubbles: true }))
    })
    expect(useUiStore.getState().selectedCardId).toBe(cardId(9))
    expect(useEventCardPlayStore.getState().selectedCardId).toBe(CARD_IDS[0])
  })
})

describe('<EventCardTray> — R5/R6: the toggle', () => {
  beforeEach(() => {
    goLive()
    useLiveStore.getState().setProjection(regroupingWireView(), {} as never)
    setLocalEventCards(CARD_IDS)
  })

  it('clicking the toggle hides the row but the toggle itself remains ("the toggle alone")', () => {
    mount()
    expect(cardEls().length).toBe(CARD_IDS.length)
    act(() => {
      toggle()?.click()
    })
    expect(useEventCardPlayStore.getState().trayHidden).toBe(true)
    expect(toggle()).not.toBeNull()
    expect(cardEls().length).toBe(0)
  })

  it('clicking the toggle again shows the row', () => {
    mount()
    act(() => {
      toggle()?.click()
    })
    act(() => {
      toggle()?.click()
    })
    expect(useEventCardPlayStore.getState().trayHidden).toBe(false)
    expect(cardEls().length).toBe(CARD_IDS.length)
  })

  it('R6: the toggle disappears once a card is selected, but the row (with the selected card) stays', () => {
    mount()
    act(() => {
      cardEls()[0]?.dispatchEvent(new MouseEvent('click', { bubbles: true }))
    })
    expect(toggle()).toBeNull()
    expect(row()).not.toBeNull()
    expect(cardEls().length).toBe(CARD_IDS.length)
  })

  it('trayHidden resets to false on a closed->open phase transition (a hide never leaks into the next round)', () => {
    mount()
    act(() => {
      toggle()?.click()
    })
    expect(useEventCardPlayStore.getState().trayHidden).toBe(true)

    // Phase closes (a different step)...
    act(() => {
      useLiveStore.getState().setProjection(otherStepWireView(), {} as never)
    })
    expect(row()).toBeNull()

    // ...then reopens: the hide must not have survived.
    act(() => {
      useLiveStore.getState().setProjection(regroupingWireView(), {} as never)
    })
    expect(useEventCardPlayStore.getState().trayHidden).toBe(false)
    expect(cardEls().length).toBe(CARD_IDS.length)
  })
})

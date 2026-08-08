// @vitest-environment jsdom
/**
 * The event-card GESTURE regression suite (defect fix found in live play, on top of iteration 11).
 *
 * ── Why this file exists beside `EventCardOptionsRow.test.tsx`, which already covers the row ─────
 * That file drives every button with `HTMLElement.click()`, which dispatches a `click` and nothing
 * else. The shipped defect lived entirely in the events it does NOT dispatch: the tray's click-away
 * listener fires on `pointerdown`, clears the selection, and unmounts the options row — so by the
 * time the browser would deliver `click`, the button is no longer in the document and the handler
 * never runs. Result in the real app: **pressing "Play &lt;card&gt;" did nothing at all**, with a
 * fully green suite.
 *
 * So the property under test here is a GESTURE, not a handler, and every test below dispatches a
 * real `pointerdown` before the click. That is the whole point of the file; a future edit that
 * "simplifies" these to `.click()` re-opens the defect and silences its own alarm.
 *
 * Mounts `<EventCardTray>` and `<CommandsArea>` TOGETHER, deliberately — neither component is wrong
 * on its own, and no test of either in isolation can see this. Uses `react-dom/client` + `react`'s
 * `act` directly, mirroring `EventCardTray.test.tsx`/`EventCardOptionsRow.test.tsx`.
 */
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import type { Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { Command, EventCardDefJson, PlayerView as WirePlayerView, SubmitResult } from 'sc-console/core'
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
          { '@kind': 'RegroupingFrame', step: 'PLAY_EVENT_CARDS', owesDiscard: [], pendingStrategyChoices: [] },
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
  useConsoleStore.setState({ activeSeat: 'p1', mapLive: true, pendingConfirm: null, open: false, notices: [] })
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
  const offered = cmd({ '@type': 'PlayEventCard', player: 'p1', cards: [STALLING_TACTIC], resolutions: [] })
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

    const button = container.querySelector<HTMLButtonElement>('.live-commands__row')
    expect(button).not.toBeNull()
    press(button!)

    expect(submit).toHaveBeenCalledTimes(1)
    // `toBe`, not `toEqual` — the element the server offered, carried by reference.
    expect(submit.mock.calls[0]![0]).toBe(offered)
  })

  it('the press does NOT clear the tray selection, so the button survives its own pointerdown', () => {
    seedSelected()
    mount()

    const button = container.querySelector<HTMLButtonElement>('.live-commands__row')!
    act(() => {
      button.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true }))
    })

    // Both halves of the defect, asserted separately so a regression names itself:
    expect(useEventCardPlayStore.getState().selectedCardId).toBe(UI_ID)
    expect(container.contains(button)).toBe(true)
  })

  it('a pointerdown genuinely outside every event-card surface still clears the selection', () => {
    seedSelected()
    mount()

    // The click-away is narrowed, not removed: pressing the bare map/background still deselects.
    const outside = document.createElement('div')
    document.body.appendChild(outside)
    act(() => {
      outside.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true }))
    })
    expect(useEventCardPlayStore.getState().selectedCardId).toBeNull()
    outside.remove()
  })
})

describe("the show/hide toggle's position does not depend on the card row", () => {
  it('the toggle is a direct child of the tray frame, not of the card stack', () => {
    // The defect was pure layout: toggle and row were siblings in one centred flex COLUMN, so the
    // toggle slid whenever the row's height changed and re-centred when the row was hidden. They
    // are now independently positioned, which this pins structurally — the toggle must never be
    // inside `.event-card-tray__stack`, whose own transform is what moves with the cards.
    useLiveStore.getState().setProjection(regroupingWireView(), {} as never)
    useLiveStore.getState().setLegal([], 1, 'p1')
    useGameStore.setState((s) => ({ localPlayer: { ...s.localPlayer, eventCardsInHand: [UI_ID] } }))
    mount()

    const frame = container.querySelector('.event-card-tray')!
    const toggle = container.querySelector('.event-card-tray__toggle')!
    const stack = container.querySelector('.event-card-tray__stack')!
    expect(toggle.parentElement).toBe(frame)
    expect(stack.contains(toggle)).toBe(false)
    expect(stack.querySelector('.event-card-tray__row')).not.toBeNull()
  })

  it('hiding the row leaves the toggle mounted in the same place in the tree', () => {
    useLiveStore.getState().setProjection(regroupingWireView(), {} as never)
    useLiveStore.getState().setLegal([], 1, 'p1')
    useGameStore.setState((s) => ({ localPlayer: { ...s.localPlayer, eventCardsInHand: [UI_ID] } }))
    mount()

    act(() => {
      useEventCardPlayStore.getState().setHidden(true)
    })

    expect(container.querySelector('.event-card-tray__stack')).toBeNull()
    const toggle = container.querySelector('.event-card-tray__toggle')!
    expect(toggle.parentElement).toBe(container.querySelector('.event-card-tray'))
  })
})

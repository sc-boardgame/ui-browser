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

  it('a pointerdown outside every event-card surface does NOT clear the selection any more', () => {
    // > **CORRECTION — the click-away is now REMOVED, not narrowed** (maintainer, live play:
    // > *"clicking anywhere outside of the button area reverts it and I have to click the event
    // > card again — this should not be. Only 'Cancel' in the button area should actually cancel
    // > it."*).
    // >
    // > This row asserted the opposite, and its own comment — *"the click-away is narrowed, not
    // > removed: pressing the bare map/background still deselects"* — names exactly the behaviour
    // > that turned out to be the defect. **The bare map IS the target surface**: a card whose plan
    // > is "point at something on the board" requires pressing the map, and pressing it cancelled
    // > the selection doing the pointing. Narrowing could never have fixed that, because the map
    // > cannot be enrolled as an event-card *selection* surface — it is the thing being selected.
    // >
    // > Cancel is the one way out, and `EventCardOptionsRow`'s header already required it to
    // > exist for an unrelated reason (the tray auto-hides once a card is selected, so there is no
    // > other route back to the card row). See the row below.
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
      outside.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, clientX: 400, clientY: 300 }))
      window.dispatchEvent(new PointerEvent('pointermove', { bubbles: true, clientX: 420, clientY: 320 }))
      outside.dispatchEvent(new PointerEvent('pointerup', { bubbles: true, clientX: 420, clientY: 320 }))
      outside.dispatchEvent(new MouseEvent('click', { bubbles: true }))
    })
    expect(useEventCardPlayStore.getState().selectedCardId).not.toBeNull()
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

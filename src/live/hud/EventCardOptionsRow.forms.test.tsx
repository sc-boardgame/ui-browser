// @vitest-environment jsdom
/**
 * `<EventCardOptionsRow>`'s button-area forms, driven through `<CommandsArea>` like the other row
 * tests: Surprise Assault and Inspiring Leadership compose in the bar and submit the matching
 * `legal` element directly — never through the console.
 */
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import type { Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type {
  Command,
  EventCardDefJson,
  EventCardResolution,
  PlayerView as WirePlayerView,
  SubmitResult,
  UnitId,
} from 'sc-console/core'
import { useConsoleStore } from '../../console/consoleStore'
import { useGameStore } from '../../state/gameStore'
import { cardId } from '../../engine/types'
import { useLiveStore } from '../liveStore'
import { setLiveSession } from '../sessionRegistry'
import { uiEventCardId } from '../projection/projectCatalog'
import {
  HINT_EXECUTE_LEADERSHIP_CARD,
  LABEL_CONFIRM_COMPOSE,
  hintRelocateUnits,
} from '../eventCardPlay'
import { useEventCardPlayStore } from './eventCardPlayStore'
import { useLiveToastStore } from './liveToasts'
import { CommandsArea } from './CommandsArea'

const SURPRISE_ASSAULT = 40
const INSPIRING_LEADERSHIP = 41

function def(
  id: number,
  printedName: string,
  effects: EventCardDefJson['effects'],
): EventCardDefJson {
  return {
    id,
    printedName,
    kind: 'NORMAL',
    stage: 'III',
    keepInPlayArea: false,
    cardText: '',
    abilities: [],
    strategy: false,
    effects,
  } as unknown as EventCardDefJson
}

const DEFS: Record<number, EventCardDefJson> = {
  [SURPRISE_ASSAULT]: def(SURPRISE_ASSAULT, 'Surprise Assault', [
    { kind: 'RelocatesUpToNUnitsToAnyPlanet', maxUnits: 2 },
  ]),
  [INSPIRING_LEADERSHIP]: def(INSPIRING_LEADERSHIP, 'Inspiring Leadership', [
    { kind: 'ExecutesUnusedStageIILeadershipCard' },
  ]),
}

function recordingSession() {
  const submit = vi.fn(
    async (_cmd: Command) => ({ ok: true, events: [] }) as unknown as SubmitResult,
  )
  const catalog = {
    eventCardDef: (id: number) => DEFS[id],
    eventCardName: (id: number) => DEFS[id]?.printedName ?? `event card #${id}`,
    planetName: (id: string) => id,
    resourceDef: () => undefined,
    buildingDef: () => undefined,
  }
  return { session: { submit, catalog } as never, submit }
}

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

function play(card: number, value: EventCardResolution): Command {
  return {
    '@type': 'PlayEventCard',
    player: 'p1',
    cards: [card],
    resolutions: [{ key: card, value }],
  } as unknown as Command
}

const unit = (type: string, index: number): UnitId => ({ owner: 'p1', type, index })

let container: HTMLDivElement
let root: Root

beforeEach(() => {
  useConsoleStore.setState({
    activeSeat: 'p1',
    mapLive: true,
    pendingConfirm: null,
    open: false,
    notices: [],
  })
  useLiveStore.getState().clear()
  useLiveToastStore.setState({ toasts: [] })
  useEventCardPlayStore.setState({ selectedCardId: null, trayHidden: false })
  setLiveSession(null)
  container = document.createElement('div')
  document.body.appendChild(container)
})

afterEach(() => {
  act(() => root.unmount())
  container.remove()
  useLiveStore.getState().clear()
})

function seedAndRender(card: number, legal: Command[]) {
  useLiveStore.getState().setProjection(regroupingWireView(), {} as never)
  useLiveStore.getState().setLegal(legal, 1, 'p1')
  const ui = cardId(uiEventCardId(card))
  useGameStore.setState((s) => ({ localPlayer: { ...s.localPlayer, eventCardsInHand: [ui] } }))
  useEventCardPlayStore.setState({ selectedCardId: ui })
  act(() => {
    root = createRoot(container)
    root.render(<CommandsArea />)
  })
}

const chips = () => [...container.querySelectorAll<HTMLButtonElement>('.event-card-form__chip')]
const chip = (text: string) => chips().find((b) => b.textContent === text)!
const confirmRow = () => container.querySelector<HTMLButtonElement>('.event-card-options__confirm')!
const click = (b: HTMLButtonElement) => act(() => b.click())

describe('Surprise Assault in the Commands bar', () => {
  const M1 = unit('Marine', 1)
  const M2 = unit('Marine', 2)
  const Z1 = unit('Zealot', 1)
  const relocate = (units: UnitId[], planet: string, areaIndex: number) =>
    ({ '@kind': 'RelocateUnitsChoice', units, planet, areaIndex }) as unknown as EventCardResolution
  const legal = [
    play(SURPRISE_ASSAULT, relocate([], 'char', 0)),
    play(SURPRISE_ASSAULT, relocate([M1], 'char', 0)),
    play(SURPRISE_ASSAULT, relocate([M1], 'torus', 1)),
    play(SURPRISE_ASSAULT, relocate([M2], 'torus', 1)),
    play(SURPRISE_ASSAULT, relocate([M1, M2], 'torus', 1)),
    play(SURPRISE_ASSAULT, relocate([Z1], 'char', 0)),
  ]

  it('composes units + destination and submits the matching legal element directly', () => {
    const { session, submit } = recordingSession()
    setLiveSession(session)
    seedAndRender(SURPRISE_ASSAULT, legal)

    expect(container.textContent).toContain(hintRelocateUnits(2))
    expect(container.textContent).not.toMatch(/console/i)
    expect(confirmRow().disabled).toBe(true)

    click(chip('Marine #1'))
    expect(chip('Zealot #1').disabled).toBe(true) // another area
    click(chip('Marine #2'))
    // Only the destination offered for {M1, M2} is listed.
    expect(chips().map((c) => c.textContent)).toContain('torus area 1')
    expect(chips().map((c) => c.textContent)).not.toContain('char area 0')
    click(chip('torus area 1'))
    expect(confirmRow().textContent).toBe(LABEL_CONFIRM_COMPOSE)
    expect(confirmRow().disabled).toBe(false)
    click(confirmRow())

    expect(submit).toHaveBeenCalledTimes(1)
    expect(submit.mock.calls[0]![0]).toBe(legal[4])
    expect(useConsoleStore.getState().open).toBe(false)
    expect(useConsoleStore.getState().pendingConfirm).toBeNull()
  })

  it('"move no units" submits the offered empty move', () => {
    const { session, submit } = recordingSession()
    setLiveSession(session)
    seedAndRender(SURPRISE_ASSAULT, legal)
    const none = [...container.querySelectorAll<HTMLButtonElement>('.live-commands__row')].find(
      (b) => b.textContent === 'move no units',
    )!
    click(none)
    expect(submit.mock.calls[0]![0]).toBe(legal[0])
  })
})

describe('Inspiring Leadership in the Commands bar', () => {
  const TACTICAL = { faction: 'TERRAN', stage: 'II', index: 1 }
  const PLAIN = { faction: 'TERRAN', stage: 'II', index: 2 }
  const execute = (card: object, areas: { planet: string; areaIndex: number }[]) =>
    ({
      '@kind': 'ExecuteLeadershipCardChoice',
      card,
      placements: areas.map((a) => ({ ...a, destroyedForFigure: null })),
    }) as unknown as EventCardResolution
  const A0 = { planet: 'char', areaIndex: 0 }
  const A1 = { planet: 'char', areaIndex: 1 }
  const A2 = { planet: 'torus', areaIndex: 0 }
  const legal = [
    play(INSPIRING_LEADERSHIP, execute(TACTICAL, [A0, A1])),
    play(INSPIRING_LEADERSHIP, execute(TACTICAL, [A0, A2])),
    play(INSPIRING_LEADERSHIP, execute(TACTICAL, [A1, A2])),
    play(INSPIRING_LEADERSHIP, execute(PLAIN, [])),
  ]

  it('card, then its placement areas, then Confirm submits the matching legal element', () => {
    const { session, submit } = recordingSession()
    setLiveSession(session)
    seedAndRender(INSPIRING_LEADERSHIP, legal)

    expect(container.textContent).toContain(HINT_EXECUTE_LEADERSHIP_CARD)
    expect(container.textContent).not.toMatch(/console/i)
    expect(confirmRow().disabled).toBe(true)

    click(chip('Leadership card TERRAN II/1'))
    click(chip('torus area 0'))
    expect(confirmRow().disabled).toBe(true) // 1 of 2 tokens placed
    click(chip('char area 0'))
    click(confirmRow())
    expect(submit.mock.calls[0]![0]).toBe(legal[1])
  })

  it('a card with no placements is confirmable as soon as it is chosen', () => {
    const { session, submit } = recordingSession()
    setLiveSession(session)
    seedAndRender(INSPIRING_LEADERSHIP, legal)
    click(chip('Leadership card TERRAN II/2'))
    click(confirmRow())
    expect(submit.mock.calls[0]![0]).toBe(legal[3])
  })
})

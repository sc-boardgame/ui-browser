// @vitest-environment jsdom
/**
 * <OpponentPlayAreaPicker> — the GESTURE regression test (hazard H1, doc
 * `.../iteration12/04-milestones.md` §5 H1; `05-testing.md` §1's rule stated for this exact class
 * of defect). Template: `src/hud/event/EventCardTray.execute.test.tsx`.
 *
 * The defect this pins against: `EventCardTray.tsx`'s click-away listener fires on `pointerdown`
 * and clears the tray selection for anything outside a marked `data-event-card-surface`. Without
 * that marker on THIS panel's root, a `pointerdown` on a card here would clear the selection and
 * unmount the picker before the following `click` could land — the exact "fully green suite,
 * completely dead button" shape iteration 11 shipped once already. So every press below dispatches
 * a REAL `pointerdown` before `click`, mounts `<OpponentPlayAreaPicker>` and `<EventCardTray>`
 * TOGETHER (the tray owns the click-away listener under test), and asserts BOTH halves separately:
 * the submit, and the panel's survival of its own `pointerdown`.
 */
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import type { Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { Command, EventCardDefJson, EventCardResolution, PlayerView as WirePlayerView } from 'sc-console/core'
import { cardId, playerId } from '../../engine/types'
import type { PlayerSummary } from '../../engine/types'
import { useConsoleStore } from '../../console/consoleStore'
import { useGameStore } from '../../state/gameStore'
import { useLiveStore } from '../../live/liveStore'
import { setLiveSession } from '../../live/sessionRegistry'
import { uiEventCardId } from '../../live/projection/projectCatalog'
import { useEventCardPlayStore } from '../../live/hud/eventCardPlayStore'
import { WIRED_TARGET_KINDS } from '../../live/eventCardTargets'
import { PopLayerProvider } from '../common/PopLayer'
import { EventCardTray } from './EventCardTray'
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

function catalogWithCards(ids: number[]) {
  const cards = Object.fromEntries(
    ids.map((n) => [cardId(uiEventCardId(n)), { id: cardId(uiEventCardId(n)), name: `Card ${n}` }]),
  )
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

function playSaboteur(resolution: EventCardResolution): Command {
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
let root: Root
let submit: ReturnType<typeof vi.fn>

beforeEach(() => {
  useConsoleStore.setState({ activeSeat: 'raynor', mapLive: true, pendingConfirm: null, open: false, notices: [] })
  useLiveStore.getState().clear()
  useEventCardPlayStore.setState({ selectedCardId: null, trayHidden: false })
  ;(WIRED_TARGET_KINDS as Set<string>).add('inPlayCard')
  useGameStore.setState({
    catalog: catalogWithCards([SABOTEUR, KERRIGAN_TARGETABLE]),
    localPlayerId: playerId('raynor'),
    players: [playerRow('raynor', []), playerRow('kerrigan', [KERRIGAN_TARGETABLE])],
  })
  submit = vi.fn(async (_c: unknown) => ({ ok: true, events: [] }) as unknown as { ok: true; events: never[] })
  setLiveSession({
    submit,
    catalog: {
      eventCardDef: (id: number) => (id === SABOTEUR ? DEF : undefined),
      eventCardName: () => 'Saboteur',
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
  ;(WIRED_TARGET_KINDS as Set<string>).delete('inPlayCard')
  useLiveStore.getState().clear()
  setLiveSession(null)
  useEventCardPlayStore.setState({ selectedCardId: null, trayHidden: false })
})

/** Live at Regrouping Step 8, Saboteur selected, `legal` offering kerrigan's one card. */
function seedSelected(): Command {
  const offered = playSaboteur(opponentsCard(KERRIGAN_TARGETABLE))
  useLiveStore.getState().setProjection(regroupingWireView(), {} as never)
  useLiveStore.getState().setLegal([offered], 1, 'raynor')
  useGameStore.setState((s) => ({
    localPlayer: { ...s.localPlayer, eventCardsInHand: [cardId(uiEventCardId(SABOTEUR))] },
  }))
  useEventCardPlayStore.setState({ selectedCardId: cardId(uiEventCardId(SABOTEUR)) })
  return offered
}

function mount(): void {
  act(() => {
    root = createRoot(container)
    root.render(
      <PopLayerProvider>
        <EventCardTray />
        <OpponentPlayAreaPicker />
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

function cardEl(id: number): HTMLElement {
  const found = container
    .querySelector(`[aria-label="Card ${id}"]`)
    ?.closest('.opponent-play-area-picker__card')
  if (!found) throw new Error(`no card element for ${id}`)
  return found as HTMLElement
}

describe('choosing an opponent\'s in-play card is a real pointer gesture, not just a click handler', () => {
  it('a pointerdown+click on the target card SUBMITS the offered command', () => {
    const offered = seedSelected()
    mount()

    const el = cardEl(KERRIGAN_TARGETABLE)
    press(el)

    expect(submit).toHaveBeenCalledTimes(1)
    // `toBe`, not `toEqual` — the exact element `legal` offered, carried by reference.
    expect(submit.mock.calls[0]![0]).toBe(offered)
  })

  it('the press does NOT clear the tray selection, so the picker survives its own pointerdown (hazard H1)', () => {
    seedSelected()
    mount()

    const el = cardEl(KERRIGAN_TARGETABLE)
    act(() => {
      el.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true }))
    })

    // Both halves of the defect, asserted separately so a regression names itself:
    expect(useEventCardPlayStore.getState().selectedCardId).toBe(cardId(uiEventCardId(SABOTEUR)))
    expect(container.contains(el)).toBe(true)
    expect(container.querySelector('.opponent-play-area-picker')).not.toBeNull()
  })

  it('a pointerdown outside every event-card surface no longer clears the selection', () => {
    // > **CORRECTION.** This row's own title called the click-away *"the narrowing, not a removal"*.
    // > It is a removal now (maintainer: *"Only 'Cancel' in the button area should actually cancel
    // > it"*) — `EventCardTray.tsx`'s effect is deleted, and this file mounts the tray precisely
    // > because the tray owned the listener under test.
    // >
    // > **What this suite is really for is untouched and still passes**: a press on a card in THIS
    // > panel must not unmount the panel between `pointerdown` and `click`, which is the
    // > "fully green suite, completely dead button" shape iteration 11 shipped once. That property
    // > is now guaranteed more simply than by an exclusion marker — there is no listener left to
    // > exclude anything from — but the rows asserting it are unchanged, so the guarantee is still
    // > proved rather than assumed.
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
})

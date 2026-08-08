// @vitest-environment jsdom
/**
 * <EventCardTray> — R2's contextual hide and the composition clear-down (iteration 12, M1;
 * 05-testing.md §2 M1's last row).
 *
 * The ask, verbatim: *"When clicking that event card I want the event cards to be hidden and then
 * have a free view on the map where I can click the transport route. **This has to be contextual
 * per event card!!**"* — so the property under test is the CONTEXTUALITY, not the hiding: a card
 * whose plan puts the board in play hides the row, and a bucket-A card, whose whole answer is one
 * button, does not. A test that only asserted "selecting hides" would stay green through a tray
 * that hid for every card, which is the change the maintainer did NOT ask for.
 *
 * `WIRED_TARGET_KINDS` is empty in M1, so the targeting cases flip the real set for their duration
 * and put it back — the same device `eventCardPlay.test.ts`'s gate test uses, and for the same
 * reason: it proves the production path reads that exact object.
 *
 * Uses `react-dom/client` + `react`'s own `act` directly, mirroring `EventCardTray.test.tsx`.
 */
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import type { Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import type { Command, EventCardDefJson, EventCardResolution, PlayerView as WirePlayerView } from 'sc-console/core'
import { useConsoleStore } from '../../console/consoleStore'
import { useGameStore } from '../../state/gameStore'
import { useLiveStore } from '../../live/liveStore'
import { setLiveSession } from '../../live/sessionRegistry'
import { uiEventCardId } from '../../live/projection/projectCatalog'
import { useEventCardPlayStore } from '../../live/hud/eventCardPlayStore'
import { useEventCardComposeStore } from '../../live/hud/eventCardComposeStore'
import { WIRED_TARGET_KINDS } from '../../live/eventCardTargets'
import { cardId } from '../../engine/types'
import { PopLayerProvider } from '../common/PopLayer'
import { EventCardTray } from './EventCardTray'

const cmd = (o: Record<string, unknown>): Command => o as unknown as Command
const res = (o: Record<string, unknown>): EventCardResolution => o as unknown as EventCardResolution

/** Stellar Maelstrom — `DestroysTransportsOnChosenRoute`, the card the maintainer reported. */
const MAELSTROM = 14
/** Stalling Tactic — bucket A: one confirm button, nothing behind the tray worth looking at. */
const STALLING = 30
/** [Iteration 12, M2] Refinery Bombardement — `DepleteAreas(1, false)`, the `'area'` target kind
 *  this milestone permanently wires. */
const BOMBARDEMENT = 9

const DEFS: Record<number, EventCardDefJson> = {
  [MAELSTROM]: {
    id: MAELSTROM,
    printedName: 'Stellar Maelstrom',
    effects: [{ kind: 'DestroysTransportsOnChosenRoute' }],
  } as unknown as EventCardDefJson,
  [STALLING]: {
    id: STALLING,
    printedName: 'Stalling Tactic',
    effects: [{ kind: 'GrantsConquestPointAndReshufflesIntoDeck', amount: 1 }],
  } as unknown as EventCardDefJson,
  [BOMBARDEMENT]: {
    id: BOMBARDEMENT,
    printedName: 'Refinery Bombardement',
    effects: [{ kind: 'DepleteAreas', maxAreas: 1, optional: false }],
  } as unknown as EventCardDefJson,
}

const UI = (wire: number) => cardId(uiEventCardId(wire))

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

function catalog() {
  return {
    units: {},
    cards: Object.fromEntries(
      [MAELSTROM, STALLING, BOMBARDEMENT].map((w) => [UI(w), { id: UI(w), name: `card#${w}` }]),
    ),
    cardBackArt: '',
    planetsMeta: {},
    resourceHeaders: { crystal: '', gas: '' },
    buildTracks: { terran: [], protoss: [], zerg: [] },
    raceBuildCosts: {},
    buildings: {},
    modules: {},
  } as unknown as ReturnType<typeof useGameStore.getState>['catalog']
}

function play(card: number, resolutions: EventCardResolution[] = []): Command {
  return cmd({
    '@type': 'PlayEventCard',
    player: 'p1',
    cards: [card],
    resolutions: resolutions.map((value) => ({ key: card, value })),
  })
}

const chooseRoute = (route: number) => res({ '@kind': 'ChooseRouteChoice', route })
const depleteArea = (planet: string, areaIndex: number) =>
  res({ '@kind': 'DepleteAreasChoice', areas: [{ planet, areaIndex }] })

const wired = WIRED_TARGET_KINDS as Set<'route'>

let container: HTMLDivElement
let root: Root

function seed(legal: Command[]) {
  useLiveStore.getState().setProjection(regroupingWireView(), {} as never)
  useLiveStore.getState().setLegal(legal, 1, 'p1')
  useGameStore.setState((s) => ({
    localPlayer: { ...s.localPlayer, eventCardsInHand: [UI(MAELSTROM), UI(STALLING), UI(BOMBARDEMENT)] },
  }))
}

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

/** Selecting a card the way the player does — through the store the tray's own click writes. */
function selectCard(wire: number) {
  act(() => {
    useEventCardPlayStore.getState().select(UI(wire))
  })
}

beforeEach(() => {
  useConsoleStore.setState({ activeSeat: 'p1', mapLive: true, pendingConfirm: null, open: false, notices: [] })
  useLiveStore.getState().clear()
  useEventCardPlayStore.setState({ selectedCardId: null, trayHidden: false })
  useEventCardComposeStore.getState().clear()
  useGameStore.setState({ catalog: catalog() })
  setLiveSession({
    submit: async () => ({ ok: true, events: [] }),
    catalog: {
      eventCardDef: (id: number) => DEFS[id],
      eventCardName: (id: number) => `card#${id}`,
      planetName: (id: string) => id,
      resourceDef: () => undefined,
      buildingDef: () => undefined,
    },
  } as never)
  container = document.createElement('div')
  document.body.appendChild(container)
})

afterEach(() => {
  wired.delete('route')
  act(() => root.unmount())
  container.remove()
  useLiveStore.getState().clear()
  setLiveSession(null)
  useEventCardPlayStore.setState({ selectedCardId: null, trayHidden: false })
  useEventCardComposeStore.getState().clear()
})

describe('R2 — the contextual hide is CONTEXTUAL', () => {
  it('selecting a board-target card hides the card row and sets `trayHidden`', () => {
    wired.add('route')
    seed([play(MAELSTROM, [chooseRoute(4)]), play(STALLING)])
    mount()
    expect(container.querySelector('.event-card-tray__stack')).not.toBeNull()

    selectCard(MAELSTROM)

    // The row is gone (a free view of the map) …
    expect(container.querySelector('.event-card-tray__stack')).toBeNull()
    // … and the existing bit says so, which is what `02-architecture.md` §4 asks for.
    expect(useEventCardPlayStore.getState().trayHidden).toBe(true)
  })

  it('[Iteration 12, M2] selecting Refinery Bombardement hides the row too — area ships wired by default', () => {
    // Unlike the Maelstrom case above, no `wired.add` is needed: `'area'` is permanently in
    // `WIRED_TARGET_KINDS` as of M2's own commit. This is the M2 acceptance criterion's own
    // wording (`04-milestones.md` §2.6), rendered through the real tray.
    seed([play(BOMBARDEMENT, [depleteArea('char', 0)]), play(STALLING)])
    mount()
    expect(container.querySelector('.event-card-tray__stack')).not.toBeNull()

    selectCard(BOMBARDEMENT)

    expect(container.querySelector('.event-card-tray__stack')).toBeNull()
    expect(useEventCardPlayStore.getState().trayHidden).toBe(true)
  })

  it('selecting a BUCKET-A card hides nothing — there is nothing behind the tray to look at', () => {
    wired.add('route')
    seed([play(MAELSTROM, [chooseRoute(4)]), play(STALLING)])
    mount()

    selectCard(STALLING)

    expect(container.querySelector('.event-card-tray__stack')).not.toBeNull()
    expect(useEventCardPlayStore.getState().trayHidden).toBe(false)
  })

  it('hides nothing at all while the target kind is UNWIRED — a no-op for a kind M2 has not reached', () => {
    // The acceptance criterion, rendered: with `'route'` (Stellar Maelstrom's own kind) still
    // unwired, it is still a button list and the tray behaves exactly as iteration 11 shipped it.
    // [Iteration 12, M2] `WIRED_TARGET_KINDS` is no longer empty overall — it permanently carries
    // `'area'` as of this milestone's own commit — so this now checks the ONE membership fact this
    // case actually depends on, rather than the whole set's (now stale) emptiness.
    expect(WIRED_TARGET_KINDS.has('route')).toBe(false)
    seed([play(MAELSTROM, [chooseRoute(4)]), play(STALLING)])
    mount()

    selectCard(MAELSTROM)

    expect(container.querySelector('.event-card-tray__stack')).not.toBeNull()
    expect(useEventCardPlayStore.getState().trayHidden).toBe(false)
  })

  it('the row comes BACK when the selection clears — the hide never strands the player', () => {
    // `eventCardTrayToggleVisible` renders no toggle while a card is selected, so a hide that
    // survived its own targeting session would leave no affordance to undo it. Cancel clears the
    // selection; this is what the player then sees.
    wired.add('route')
    seed([play(MAELSTROM, [chooseRoute(4)]), play(STALLING)])
    mount()
    selectCard(MAELSTROM)
    expect(container.querySelector('.event-card-tray__stack')).toBeNull()

    act(() => {
      useEventCardPlayStore.getState().clearSelection()
    })

    expect(container.querySelector('.event-card-tray__stack')).not.toBeNull()
    expect(useEventCardPlayStore.getState().trayHidden).toBe(false)
  })

  it('the row comes back when the OFFER is withdrawn under the player, not just on Cancel', () => {
    // A re-seed that stops offering the card ends the targeting session; the tray must follow, or
    // the player is left staring at a map that no longer accepts anything (hazard H7).
    wired.add('route')
    seed([play(MAELSTROM, [chooseRoute(4)]), play(STALLING)])
    mount()
    selectCard(MAELSTROM)
    expect(container.querySelector('.event-card-tray__stack')).toBeNull()

    act(() => {
      useLiveStore.getState().setLegal([play(STALLING)], 2, 'p1')
    })

    expect(container.querySelector('.event-card-tray__stack')).not.toBeNull()
    expect(useEventCardPlayStore.getState().trayHidden).toBe(false)
  })

  it('a manual hide of a bucket-A selection is NOT clobbered by the auto-hide effect', () => {
    // The effect is edge-triggered on `wantsBoard`, so it must not write `trayHidden` on every
    // render — otherwise it would fight the R5 toggle the player is allowed to press.
    seed([play(MAELSTROM, [chooseRoute(4)]), play(STALLING)])
    mount()
    act(() => {
      useEventCardPlayStore.getState().setHidden(true)
    })
    expect(useEventCardPlayStore.getState().trayHidden).toBe(true)
    selectCard(STALLING)
    expect(useEventCardPlayStore.getState().trayHidden).toBe(true)
  })
})

describe('the composition clear-down (hazard H7)', () => {
  it('a selection change empties `picked`, `branch` and `model`', () => {
    wired.add('route')
    seed([play(MAELSTROM, [chooseRoute(4)]), play(STALLING)])
    mount()
    selectCard(MAELSTROM)

    act(() => {
      useEventCardComposeStore.getState().toggle({ kind: 'route', route: 4 })
      useEventCardComposeStore
        .getState()
        .setBranch('route', { kind: 'chooseRoute', routes: { items: [], total: 0, noun: 'routes' } })
    })
    expect(useEventCardComposeStore.getState().picked).toHaveLength(0) // setBranch drops the pick
    expect(useEventCardComposeStore.getState().branch).toBe('route')

    selectCard(STALLING)

    const s = useEventCardComposeStore.getState()
    expect([s.branch, s.model, s.picked]).toEqual([null, null, []])
  })

  it('the phase closing empties it too — a partial pick never survives into the next round', () => {
    wired.add('route')
    seed([play(MAELSTROM, [chooseRoute(4)])])
    mount()
    selectCard(MAELSTROM)
    act(() => {
      useEventCardComposeStore.getState().toggle({ kind: 'route', route: 4 })
    })
    expect(useEventCardComposeStore.getState().picked).toHaveLength(1)

    act(() => {
      useLiveStore
        .getState()
        .setProjection(
          { player: 'p1', state: { flow: { stack: [] }, players: [], routes: [] } } as never,
          {} as never,
        )
    })

    expect(useEventCardComposeStore.getState().picked).toEqual([])
    expect(useEventCardPlayStore.getState().selectedCardId).toBeNull()
  })
})

// @vitest-environment jsdom
/**
 * useOpponentEventCardTargets — colocated test for the M5 hook in `liveReact.ts` (iteration 12,
 * R-A, doc `.../iteration12/03-new-surfaces.md` §1; `07-implementation-seams.md` §6).
 *
 * `eventCardTargeting.test.tsx` (M1) already proves the one-function property this hook is built
 * on: `eventCardAcceptsInPlayCard` IS the presence check `eventCardCommandForInPlayCard` wraps, so
 * an `enabled` bit here and a submit through `OpponentPlayAreaPicker.tsx` can never disagree. This
 * file proves the hook's OWN two responsibilities instead:
 *
 *  1. gating on `targetKind === 'inPlayCard'`, never on "does anyone have a card in play" — an
 *     opponent's `InPlayArea` cards sit on the table for the rest of the game, unrelated to
 *     whatever the tray currently has selected (see the hook's own header, hazard H2);
 *  2. the shape `OpponentPlayAreaPicker.tsx` renders: grouped by player, the local player excluded,
 *     an empty-handed opponent dropped entirely, and a non-legal card still present but
 *     `enabled: false` (R-A: "show all of the opponents in play area event cards").
 */
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import type { Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import type { Command, EventCardDefJson, EventCardResolution, PlayerView as WirePlayerView } from 'sc-console/core'
import { cardId, playerId } from '../engine/types'
import type { PlayerSummary } from '../engine/types'
import { useConsoleStore } from '../console/consoleStore'
import { useGameStore } from '../state/gameStore'
import { useLiveStore } from './liveStore'
import { setLiveSession } from './sessionRegistry'
import { uiEventCardId } from './projection/projectCatalog'
import { useEventCardPlayStore } from './hud/eventCardPlayStore'
import { WIRED_TARGET_KINDS } from './eventCardTargets'
import { useOpponentEventCardTargets } from './liveReact'

const cmd = (o: Record<string, unknown>): Command => o as unknown as Command
const res = (o: Record<string, unknown>): EventCardResolution => o as unknown as EventCardResolution

/** Saboteur — `DiscardsOpponentsEventCard`, bucket B, the `'inPlayCard'` target kind. */
const SABOTEUR = 22
const DEF: EventCardDefJson = {
  id: SABOTEUR,
  printedName: 'Saboteur',
  effects: [{ kind: 'DiscardsOpponentsEventCard' }],
} as unknown as EventCardDefJson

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

/** The one candidate `legal` actually offers. */
const KERRIGAN_TARGETABLE = 21
/** In kerrigan's play area, but NOT among `legal`'s candidates — must render, dimmed. */
const KERRIGAN_OTHER = 40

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

// [Same device `liveReact.test.tsx` documents at its own top] Needed because the last test below
// mutates a store AFTER the initial mount and expects the resulting re-render to have run
// synchronously by the time `act()` returns — without this, React defers the zustand-subscription
// re-render past the callback. See https://react.dev/warnings/react-dom-test-utils.
declare global {
  // eslint-disable-next-line no-var
  var IS_REACT_ACT_ENVIRONMENT: boolean | undefined
}
globalThis.IS_REACT_ACT_ENVIRONMENT = true

let container: HTMLDivElement
let root: Root | null = null

/** Render `hook` inside a null-rendering component and expose its latest return value — the same
 *  minimal harness `liveReact.test.tsx` already uses for this file's siblings. */
function renderHook<T>(hook: () => T): { readonly current: T } {
  const box = { current: undefined as T }
  function Probe(): null {
    box.current = hook()
    return null
  }
  act(() => {
    root = createRoot(container)
    root.render(<Probe />)
  })
  return box
}

beforeEach(() => {
  container = document.createElement('div')
  document.body.appendChild(container)
  useConsoleStore.setState({ activeSeat: 'raynor', mapLive: true, pendingConfirm: null, open: false, notices: [] })
  useLiveStore.getState().clear()
  useEventCardPlayStore.setState({ selectedCardId: null, trayHidden: false })
  useGameStore.setState({
    localPlayerId: playerId('raynor'),
    players: [
      playerRow('raynor', [KERRIGAN_OTHER]), // the LOCAL player's own cards — must be excluded
      playerRow('kerrigan', [KERRIGAN_TARGETABLE, KERRIGAN_OTHER]),
      playerRow('zeratul', []), // nothing in play — must be dropped entirely, not an empty block
    ],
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

describe('useOpponentEventCardTargets', () => {
  it('is empty with nothing selected, even though opponents have cards in play', () => {
    const box = renderHook(useOpponentEventCardTargets)
    expect(box.current).toEqual([])
  })

  it("is empty while 'inPlayCard' is not wired — the pre-M5 baseline", () => {
    selectSaboteur([play(opponentsCard(KERRIGAN_TARGETABLE))])
    const box = renderHook(useOpponentEventCardTargets)
    expect(box.current).toEqual([])
  })

  it("groups kerrigan's cards under her name; the legal target is enabled, the other dimmed; the local player and the empty-handed opponent are both excluded", () => {
    ;(WIRED_TARGET_KINDS as Set<string>).add('inPlayCard')
    selectSaboteur([play(opponentsCard(KERRIGAN_TARGETABLE))])
    const box = renderHook(useOpponentEventCardTargets)

    expect(box.current.map((b) => b.playerId)).toEqual(['kerrigan'])
    const kerrigan = box.current[0]!
    expect(kerrigan.name).toBe('kerrigan')
    expect(kerrigan.cards).toEqual([
      { id: cardId(uiEventCardId(KERRIGAN_TARGETABLE)), enabled: true },
      { id: cardId(uiEventCardId(KERRIGAN_OTHER)), enabled: false },
    ])
  })

  it('is empty in mock mode, even with a live-shaped selection left behind', () => {
    ;(WIRED_TARGET_KINDS as Set<string>).add('inPlayCard')
    selectSaboteur([play(opponentsCard(KERRIGAN_TARGETABLE))])
    useConsoleStore.setState({ mapLive: false })
    const box = renderHook(useOpponentEventCardTargets)
    expect(box.current).toEqual([])
  })

  it('goes back to empty the instant `legal` withdraws the offer — never a cached list (H7)', () => {
    ;(WIRED_TARGET_KINDS as Set<string>).add('inPlayCard')
    selectSaboteur([play(opponentsCard(KERRIGAN_TARGETABLE))])
    const box = renderHook(useOpponentEventCardTargets)
    expect(box.current).not.toEqual([])

    act(() => {
      useLiveStore.getState().setLegal([], 2, 'raynor')
    })
    expect(box.current).toEqual([])
  })
})

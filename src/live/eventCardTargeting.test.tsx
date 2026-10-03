// @vitest-environment jsdom
/**
 * eventCardTargeting — colocated test (iteration 12, M1; 05-testing.md §2 M1/§3).
 *
 * Three properties, in order of how silently they fail:
 *
 *  1. **the highlight set IS the acceptance set** — compared to each other, never each against a
 *     fixture. This is `docs/ui-element-hookup-guide.md` §5.2's rule (*"one function, so the
 *     highlight can never promise a destination the drop then refuses"*) and everything else about
 *     targeting is cosmetic if these can disagree;
 *  2. **the synchronous read layer and the React hook answer the same question** — they are two
 *     derivations by necessity (a `<mesh>` pointer handler cannot call a hook), so that they agree
 *     is a property to assert, exactly as `liveMode.test.ts` asserts `isLiveMode` against
 *     `sessionWiring`'s re-expression of it;
 *  3. **`toBe`, not `toEqual`, on every command** — the assertion that distinguishes "selected from
 *     `legal`" from "constructed and coincidentally right" (hookup guide §3.1).
 *
 * `WIRED_TARGET_KINDS` is empty in M1, so the wiring-dependent cases flip the real set for their
 * duration and put it back — the same device `eventCardPlay.test.ts`'s gate test uses, and for the
 * same reason: it proves the production code reads that exact object.
 */
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import type { Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import type { Command, EventCardDefJson, EventCardResolution, PlayerView as WirePlayerView } from 'sc-console/core'
import { cardId } from '../engine/types'
import { useConsoleStore } from '../console/consoleStore'
import { useGameStore } from '../state/gameStore'
import { useLiveStore } from './liveStore'
import { setLiveSession } from './sessionRegistry'
import { uiEventCardId } from './projection/projectCatalog'
import { useEventCardPlayStore } from './hud/eventCardPlayStore'
import { useEventCardPlayOptions } from './liveReact'
import { WIRED_TARGET_KINDS } from './eventCardTargets'
import {
  activeEventCardTargets,
  eventCardAcceptsAreaClick,
  eventCardAcceptsInPlayCard,
  eventCardAcceptsRouteClick,
  eventCardCommandForAreaClick,
  eventCardCommandForInPlayCard,
  eventCardCommandForRouteClick,
  selectedEventCardPlan,
} from './eventCardTargeting'
import type { EventCardPlayPlan } from './eventCardPlay'

const cmd = (o: Record<string, unknown>): Command => o as unknown as Command
const res = (o: Record<string, unknown>): EventCardResolution => o as unknown as EventCardResolution

/** Refinery Bombardement — `DepleteAreas(1, false)`, bucket B, the `'area'` target kind. */
const BOMBARDEMENT = 9
/** Stellar Maelstrom — `DestroysTransportsOnChosenRoute`, bucket B, the `'route'` target kind. */
const MAELSTROM = 14
/** Saboteur — `DiscardsOpponentsEventCard`, bucket B, the `'inPlayCard'` target kind. */
const SABOTEUR = 22

const DEFS: Record<number, EventCardDefJson> = {
  [BOMBARDEMENT]: {
    id: BOMBARDEMENT,
    printedName: 'Refinery Bombardement',
    effects: [{ kind: 'DepleteAreas', maxAreas: 1, optional: false }],
  } as unknown as EventCardDefJson,
  [MAELSTROM]: {
    id: MAELSTROM,
    printedName: 'Stellar Maelstrom',
    effects: [{ kind: 'DestroysTransportsOnChosenRoute' }],
  } as unknown as EventCardDefJson,
  [SABOTEUR]: {
    id: SABOTEUR,
    printedName: 'Saboteur',
    effects: [{ kind: 'DiscardsOpponentsEventCard' }],
  } as unknown as EventCardDefJson,
}

/** engine planet id → ui planet id, and one wire route → one ui route. Deliberately NOT the
 *  identity: a test where the two id spaces coincide cannot catch a missing translation. */
const ENGINE_TO_UI: Record<string, string> = { 'engine-char': 'char', 'engine-torus': 'torus' }
const UI_ROUTE_BY_ROUTE_ID = new Map<number, string>([
  [4, 'route-char-torus'],
  [9, 'zaxis-char-up'],
])

function projectionIndex() {
  return {
    planetIdMap: {
      toUi: (engineId: string) => ENGINE_TO_UI[engineId],
      toEngine: (uiId: string) => Object.keys(ENGINE_TO_UI).find((k) => ENGINE_TO_UI[k] === uiId),
      engineIds: Object.keys(ENGINE_TO_UI),
      uiIds: Object.values(ENGINE_TO_UI),
    },
    uiRouteByRouteId: UI_ROUTE_BY_ROUTE_ID,
    // Both ends of z-axis route 9 resolve to it; only the major end is named back (galaxyLayout.ts).
    routeIdByUiRoute: new Map([...[...UI_ROUTE_BY_ROUTE_ID].map(([id, ui]) => [ui, id] as const), ['zaxis-torus-down', 9]]),
  } as never
}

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

/** A `PlayEventCard` for `card`, carrying exactly one resolution. */
function play(card: number, resolution: EventCardResolution): Command {
  return cmd({ '@type': 'PlayEventCard', player: 'p1', cards: [card], resolutions: [{ key: card, value: resolution }] })
}

const depleteArea = (planet: string, areaIndex: number) =>
  res({ '@kind': 'DepleteAreasChoice', areas: [{ planet, areaIndex }] })
const chooseRoute = (route: number) => res({ '@kind': 'ChooseRouteChoice', route })
const opponentsCard = (card: number) => res({ '@kind': 'ChooseOpponentsEventCardChoice', card })

/** Live at Regrouping Step 8, `card` in hand and selected, `legal` seeded. */
function seed(card: number, legal: Command[]): void {
  useLiveStore.getState().setProjection(regroupingWireView(), projectionIndex())
  useLiveStore.getState().setLegal(legal, 1, 'p1')
  useGameStore.setState((s) => ({
    localPlayer: { ...s.localPlayer, eventCardsInHand: [cardId(uiEventCardId(card))] },
  }))
  useEventCardPlayStore.setState({ selectedCardId: cardId(uiEventCardId(card)) })
}

const wired = WIRED_TARGET_KINDS as Set<'area' | 'route' | 'inPlayCard'>

beforeEach(() => {
  useConsoleStore.setState({ activeSeat: 'p1', mapLive: true, pendingConfirm: null, open: false, notices: [] })
  useLiveStore.getState().clear()
  useEventCardPlayStore.setState({ selectedCardId: null, trayHidden: false })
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
})

afterEach(() => {
  wired.delete('area')
  wired.delete('route')
  wired.delete('inPlayCard')
  useLiveStore.getState().clear()
  setLiveSession(null)
  useEventCardPlayStore.setState({ selectedCardId: null, trayHidden: false })
})

// ── the null cases: no targeting session at all ───────────────────────────────────────────────

describe('activeEventCardTargets — when the board is NOT the input surface', () => {
  it('is null with nothing selected', () => {
    seed(BOMBARDEMENT, [play(BOMBARDEMENT, depleteArea('engine-char', 0))])
    useEventCardPlayStore.setState({ selectedCardId: null })
    expect(activeEventCardTargets()).toBeNull()
  })

  it('is null outside live mode, so the map is byte-identical in mock mode', () => {
    wired.add('area')
    seed(BOMBARDEMENT, [play(BOMBARDEMENT, depleteArea('engine-char', 0))])
    useConsoleStore.setState({ mapLive: false })
    expect(activeEventCardTargets()).toBeNull()
    expect(eventCardAcceptsAreaClick('char', 0)).toBe(false)
  })

  it('is null when the phase is not open — a stale selection cannot arm the board', () => {
    wired.add('area')
    seed(BOMBARDEMENT, [play(BOMBARDEMENT, depleteArea('engine-char', 0))])
    useLiveStore
      .getState()
      .setProjection({ player: 'p1', state: { flow: { stack: [] }, players: [], routes: [] } } as never, projectionIndex())
    expect(activeEventCardTargets()).toBeNull()
  })

  it('is null while WIRED_TARGET_KINDS is empty — M1 arms nothing at all', () => {
    // [Iteration 12, M7] `'unitsToArea'` now ships wired permanently (this milestone's own
    // commit), same as `'area'`/`'route'` before it — so, like the gate tests below, it is
    // temporarily cleared for the duration of this one check and restored afterward (the same
    // save/restore device `eventCardPlay.test.ts`'s own M1 test uses).
    const kinds = WIRED_TARGET_KINDS as Set<string>
    const saved = [...kinds]
    for (const k of saved) kinds.delete(k)
    try {
      expect([...WIRED_TARGET_KINDS]).toEqual([])
      seed(BOMBARDEMENT, [play(BOMBARDEMENT, depleteArea('engine-char', 0))])
      expect(activeEventCardTargets()).toBeNull()
      expect(eventCardAcceptsAreaClick('char', 0)).toBe(false)
      expect(eventCardAcceptsRouteClick('route-char-torus')).toBe(false)
      expect(eventCardAcceptsInPlayCard(cardId(uiEventCardId(21)))).toBe(false)
    } finally {
      for (const k of saved) kinds.add(k)
    }
  })

  it('goes null again the instant `legal` withdraws the offer — never a cached list (H7)', () => {
    wired.add('area')
    seed(BOMBARDEMENT, [play(BOMBARDEMENT, depleteArea('engine-char', 0))])
    expect(eventCardAcceptsAreaClick('char', 0)).toBe(true)
    // A re-seed that no longer offers the card: same selection, same phase, no offer.
    useLiveStore.getState().setLegal([], 2, 'p1')
    expect(activeEventCardTargets()).toBeNull()
    expect(eventCardAcceptsAreaClick('char', 0)).toBe(false)
  })
})

// ── property 1: the highlight set IS the acceptance set ───────────────────────────────────────

describe('the one-function property: highlight ≡ acceptance (05-testing.md §3, assertion 1)', () => {
  it('AREAS — every projected target is accepted, and nothing else is', () => {
    wired.add('area')
    const offers = [
      play(BOMBARDEMENT, depleteArea('engine-char', 0)),
      play(BOMBARDEMENT, depleteArea('engine-char', 1)),
      play(BOMBARDEMENT, depleteArea('engine-torus', 0)),
    ]
    seed(BOMBARDEMENT, offers)

    // The set the highlight would light up, taken from the ONE source both read.
    const active = activeEventCardTargets()!
    const highlighted = new Set(
      active.targets.map((t) => (t.target.kind === 'area' ? `${ENGINE_TO_UI[t.target.planet]}#${t.target.areaIndex}` : '')),
    )
    expect(highlighted).toEqual(new Set(['char#0', 'char#1', 'torus#0']))

    // …and the set the click handler accepts, computed independently over a superset of the board.
    const accepted = new Set<string>()
    for (const uiPlanet of ['char', 'torus', 'mar-sara']) {
      for (const areaIndex of [0, 1, 2]) {
        if (eventCardAcceptsAreaClick(uiPlanet, areaIndex)) accepted.add(`${uiPlanet}#${areaIndex}`)
      }
    }
    // Compared to EACH OTHER, not each against a fixture — that is the property.
    expect(accepted).toEqual(highlighted)
  })

  it('ROUTES — same, one target kind over', () => {
    wired.add('route')
    const offers = [play(MAELSTROM, chooseRoute(4)), play(MAELSTROM, chooseRoute(9))]
    seed(MAELSTROM, offers)

    const active = activeEventCardTargets()!
    const highlighted = new Set(
      active.targets.map((t) => (t.target.kind === 'route' ? UI_ROUTE_BY_ROUTE_ID.get(t.target.route)! : '')),
    )
    const accepted = new Set<string>()
    for (const uiRoute of ['route-char-torus', 'zaxis-char-up', 'route-nowhere']) {
      if (eventCardAcceptsRouteClick(uiRoute)) accepted.add(uiRoute)
    }
    expect(accepted).toEqual(highlighted)
    expect(accepted).toEqual(new Set(['route-char-torus', 'zaxis-char-up']))
  })
})

// ── property 3: `toBe`, and the ids that must be MATCHED rather than constructed ──────────────

describe('a click names an offered command, carried by reference', () => {
  it('AREA — the submitted command is `toBe` the `legal` element that offered it', () => {
    wired.add('area')
    const first = play(BOMBARDEMENT, depleteArea('engine-char', 0))
    const second = play(BOMBARDEMENT, depleteArea('engine-torus', 0))
    seed(BOMBARDEMENT, [first, second])
    expect(eventCardCommandForAreaClick('char', 0)).toBe(first)
    expect(eventCardCommandForAreaClick('torus', 0)).toBe(second)
    expect(eventCardCommandForAreaClick('char', 1)).toBeNull()
  })

  it('ROUTE — same', () => {
    wired.add('route')
    const four = play(MAELSTROM, chooseRoute(4))
    const nine = play(MAELSTROM, chooseRoute(9))
    seed(MAELSTROM, [four, nine])
    expect(eventCardCommandForRouteClick('route-char-torus')).toBe(four)
    expect(eventCardCommandForRouteClick('zaxis-char-up')).toBe(nine)
    // #28: the minor end of a z-axis route is the same route.
    expect(eventCardCommandForRouteClick('zaxis-torus-down')).toBe(nine)
    expect(eventCardCommandForRouteClick('route-nowhere')).toBeNull()
  })

  it('IN-PLAY CARD — the ui `CardId` is converted once, through the projection\'s own inverse', () => {
    wired.add('inPlayCard')
    const offered = play(SABOTEUR, opponentsCard(21))
    seed(SABOTEUR, [offered])
    expect(eventCardCommandForInPlayCard(cardId(uiEventCardId(21)))).toBe(offered)
    expect(eventCardCommandForInPlayCard(cardId(uiEventCardId(22)))).toBeNull()
    // A ui `CardId` outside the event-card namespace (a combat card) is never mistaken for one.
    expect(eventCardCommandForInPlayCard(cardId(3))).toBeNull()
  })

  it('an engine planet the ui does not know NEVER matches — it is not guessed at', () => {
    // The `AreaResourceCardId`-is-matched-never-constructed seam: the candidate's own `planet` is
    // mapped FORWARD through the index, so an unmapped engine id simply has no ui counterpart.
    wired.add('area')
    seed(BOMBARDEMENT, [play(BOMBARDEMENT, depleteArea('engine-unknown', 0))])
    expect(activeEventCardTargets()!.targets).toHaveLength(1)
    for (const uiPlanet of ['char', 'torus', 'engine-unknown', 'unknown']) {
      expect(eventCardAcceptsAreaClick(uiPlanet, 0), uiPlanet).toBe(false)
    }
  })

  it('accepts nothing at all before the first projection lands (no `index`)', () => {
    wired.add('area')
    useLiveStore.getState().setLegal([play(BOMBARDEMENT, depleteArea('engine-char', 0))], 1, 'p1')
    expect(eventCardAcceptsAreaClick('char', 0)).toBe(false)
  })

  it('a target kind on offer is invisible to the OTHER kinds\' predicates', () => {
    wired.add('area')
    wired.add('route')
    seed(MAELSTROM, [play(MAELSTROM, chooseRoute(4))])
    expect(eventCardAcceptsRouteClick('route-char-torus')).toBe(true)
    expect(eventCardAcceptsAreaClick('char', 0)).toBe(false)
    expect(eventCardAcceptsInPlayCard(cardId(uiEventCardId(21)))).toBe(false)
  })
})

// ── property 2: the sync read layer and the React hook cannot disagree ────────────────────────

describe('selectedEventCardPlan agrees with `useEventCardPlayOptions` (the hook it twins)', () => {
  let container: HTMLDivElement
  let root: Root
  let observed: { visible: boolean; plan: EventCardPlayPlan | null } | null

  function Probe() {
    observed = useEventCardPlayOptions()
    return null
  }

  function mountProbe() {
    observed = null
    container = document.createElement('div')
    document.body.appendChild(container)
    act(() => {
      root = createRoot(container)
      root.render(<Probe />)
    })
  }

  afterEach(() => {
    if (root) act(() => root.unmount())
    container?.remove()
  })

  const CASES: { name: string; wire: ('area' | 'route')[]; card: number; legal: () => Command[] }[] = [
    {
      name: 'a bucket-B card with the kind UNWIRED (the M1 state)',
      wire: [],
      card: BOMBARDEMENT,
      legal: () => [play(BOMBARDEMENT, depleteArea('engine-char', 0))],
    },
    {
      name: 'a bucket-B card with the kind WIRED',
      wire: ['area'],
      card: BOMBARDEMENT,
      legal: () => [play(BOMBARDEMENT, depleteArea('engine-char', 0)), play(BOMBARDEMENT, depleteArea('engine-torus', 1))],
    },
    {
      name: 'Stellar Maelstrom, routes wired',
      wire: ['route'],
      card: MAELSTROM,
      legal: () => [play(MAELSTROM, chooseRoute(4))],
    },
    { name: 'a card `legal` is not offering', wire: ['area'], card: BOMBARDEMENT, legal: () => [] },
  ]

  for (const c of CASES) {
    it(`agrees for ${c.name}`, () => {
      for (const k of c.wire) wired.add(k)
      seed(c.card, c.legal())
      mountProbe()
      const fromHook = observed!
      const fromSync = selectedEventCardPlan()
      expect(fromSync).toEqual(fromHook.visible ? fromHook.plan : null)
    })
  }

  it('both go quiet together when the selection clears', () => {
    wired.add('area')
    seed(BOMBARDEMENT, [play(BOMBARDEMENT, depleteArea('engine-char', 0))])
    mountProbe()
    act(() => {
      useEventCardPlayStore.getState().clearSelection()
    })
    expect(observed!.visible).toBe(false)
    expect(selectedEventCardPlan()).toBeNull()
  })
})
